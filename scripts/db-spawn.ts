#!/usr/bin/env tsx

import { CockroachDialect } from "@cubos/kysely-cockroach";
import { execSync } from "child_process";
import { readFileSync, writeFileSync } from "fs";
import { Kysely } from "kysely";
import { join } from "path";
import { Pool } from "pg";
import * as readline from "readline/promises";
import { z } from "zod";

import { hasValue, isDefined } from "../lib/checks/checks.js";
import {
  buildConnectionString,
  parseConnectionString,
} from "../netlify/functions/utils/connectionString.js";
import { PROTECTED_DATABASES } from "../netlify/functions/utils/protectedDatabases.js";
import { listSnapshots, snapshotBucketUri } from "./snapshots.js";

interface SpawnOptions {
  sourceDb: string;
  targetDb: string;
  metadata?: string;
  replace?: boolean;
}

interface DbMetadata {
  created_at: string;
  created_by?: string;
  pr_number?: number;
  branch?: string;
}

const dbMetadataSchema = z.object({
  created_at: z.string(),
  created_by: z.string(),
  pr_number: z.number(),
  branch: z.string(),
});

function validateDatabaseName(name: string): void {
  if (PROTECTED_DATABASES.includes(name)) {
    throw new Error(
      `Cannot use protected database name: ${name}. Protected databases: ${PROTECTED_DATABASES.join(", ")}`,
    );
  }

  if (!/^[a-z0-9_]+$/u.test(name)) {
    throw new Error(
      `Invalid database name: ${name}. Must contain only lowercase letters, numbers, and underscores.`,
    );
  }

  if (name.length > 63) {
    throw new Error(`Database name too long: ${name}. Maximum length is 63 characters.`);
  }
}

async function databaseExists(pool: Pool, dbName: string): Promise<boolean> {
  const db = new Kysely<{ pg_database: { datname: string } }>({
    dialect: new CockroachDialect({ pool }),
  });
  const existing = await db
    .selectFrom("pg_database")
    .select("datname")
    .where("datname", "=", dbName)
    .executeTakeFirst();
  return isDefined(existing);
}

async function restoreFromSnapshot(
  pool: Pool,
  sourceDb: string,
  targetDb: string,
  s3Uri: string,
  latestSnapshot: string,
): Promise<void> {
  console.log(`Restoring ${sourceDb} from snapshot: ${latestSnapshot}...`);

  await pool.query(`
    RESTORE DATABASE ${sourceDb} 
    FROM '${latestSnapshot}' IN '${s3Uri}' 
    WITH new_db_name = '${targetDb}'
  `);

  console.log(`✓ Database restored: ${targetDb}`);
}

async function addDatabaseMetadata(
  pool: Pool,
  dbName: string,
  metadata: DbMetadata,
): Promise<void> {
  const comment = JSON.stringify(metadata);
  await pool.query(`COMMENT ON DATABASE ${dbName} IS '${comment}'`);
}

async function spawnDatabase(options: SpawnOptions): Promise<string> {
  const { sourceDb, targetDb, metadata: metadataArg, replace = false } = options;

  validateDatabaseName(targetDb);

  const databaseUrl = process.env.DATABASE_URL_ROOT ?? process.env.DATABASE_URL;
  if (!hasValue(databaseUrl)) {
    throw new Error("DATABASE_URL_ROOT or DATABASE_URL environment variable is not set");
  }

  const connParams = parseConnectionString(databaseUrl);

  const adminConnString = buildConnectionString(connParams, "defaultdb");
  const adminPool = new Pool({ connectionString: adminConnString });

  try {
    const exists = await databaseExists(adminPool, targetDb);

    if (exists) {
      if (replace) {
        console.log(`Database ${targetDb} exists. Replacing...`);
        await adminPool.query(`DROP DATABASE ${targetDb}`);
        console.log(`✓ Dropped existing database: ${targetDb}`);
      } else {
        throw new Error(
          `Database ${targetDb} already exists. Please choose a different name or clean it up first.`,
        );
      }
    }

    const s3Uri = snapshotBucketUri();

    const latestSnapshot = (await listSnapshots(adminPool, s3Uri)).at(-1);
    if (!hasValue(latestSnapshot)) {
      throw new Error(
        `No snapshots found for database '${sourceDb}' in S3.\n` +
          `Run 'npm run db:snapshot ${sourceDb}' first to create a snapshot.`,
      );
    }

    await restoreFromSnapshot(adminPool, sourceDb, targetDb, s3Uri, latestSnapshot);

    const metadata: DbMetadata = {
      created_at: new Date().toISOString(),
      created_by: getUsername(),
    };

    if (hasValue(metadataArg)) {
      try {
        const parsed = dbMetadataSchema.partial().loose().safeParse(JSON.parse(metadataArg));
        if (parsed.success) {
          Object.assign(metadata, parsed.data);
        }
      } catch {
        // If metadata is not JSON, ignore it
      }
    }

    await addDatabaseMetadata(adminPool, targetDb, metadata);

    const newConnString = buildConnectionString(connParams, targetDb);

    console.log("\n✓ Database spawn complete!");
    console.log(`\nNew DATABASE_URL:\n${newConnString}\n`);

    return newConnString;
  } finally {
    await adminPool.end();
  }
}

function getUsername(): string {
  try {
    const gitUser = execSync("git config user.name", { encoding: "utf8" })
      .trim()
      .toLowerCase()
      .replaceAll(/[^a-z0-9]/gu, "");
    if (gitUser) return gitUser;
  } catch {
    // Git config not available
  }

  const user = process.env.USER;
  const username = process.env.USERNAME;
  return hasValue(user) ? user : hasValue(username) ? username : "unknown";
}

async function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const answer = await rl.question(question);
  rl.close();
  return answer.trim();
}

function updateEnvFile(newDatabaseUrl: string): void {
  const envPath = join(process.cwd(), ".env");

  try {
    const envContent = readFileSync(envPath, "utf8");

    const lines = envContent.split("\n");
    const updatedLines = lines.map((line) => {
      if (line.startsWith("DATABASE_URL=")) {
        return `DATABASE_URL=${newDatabaseUrl}`;
      }
      return line;
    });

    writeFileSync(envPath, updatedLines.join("\n"));
    console.log(`✓ Updated .env file with new DATABASE_URL`);
  } catch {
    console.warn(`Warning: Could not update .env file. Please update DATABASE_URL manually.`);
  }
}

async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.log("Usage: npm run db:spawn <feature-name>");
    console.log("\nExamples:");
    console.log("  npm run db:spawn my_feature");
    console.log(
      "\nFor Netlify/CI use: tsx scripts/db-spawn.ts <source> <target> [--metadata='{json}'] [--replace]",
    );
    process.exit(1);
  }

  const metadataArg = args.find((arg) => arg.startsWith("--metadata="));
  const replaceFlag = args.includes("--replace");

  let sourceDb: string;
  let targetDb: string;
  let metadata: string | undefined;

  if (args.length >= 2 && !args[1].startsWith("--")) {
    // CI/Script mode: tsx scripts/db-spawn.ts <source> <target>
    const [sourceArg, targetArg] = args;
    sourceDb = sourceArg;
    targetDb = targetArg;
    metadata = metadataArg?.split("=")[1];
  } else {
    // Developer mode: npm run db:spawn <feature-name>
    const featureName = args[0].replace(/^--/u, "");
    const username = getUsername();

    sourceDb = "dev";
    targetDb = `dev_${username}_${featureName}`;

    console.log(`Creating personal development database: ${targetDb}`);
    console.log(`Source: ${sourceDb} (from latest snapshot)\n`);
  }

  try {
    const newConnString = await spawnDatabase({
      sourceDb,
      targetDb,
      metadata,
      replace: replaceFlag,
    });

    // Only update .env in developer mode (not CI)
    if (!hasValue(metadataArg) && process.env.CI !== "true") {
      const shouldUpdate = await prompt(
        "\nUpdate your local .env file with this DATABASE_URL? (y/n): ",
      );

      if (shouldUpdate.toLowerCase() === "y") {
        updateEnvFile(newConnString);
      }
    }

    // Output connection string for CI/scripts to capture
    if (process.env.CI === "true" || hasValue(metadataArg)) {
      console.log(`\nDATABASE_URL=${newConnString}`);
    }
  } catch (error) {
    console.error("\n✗ Error:", error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
