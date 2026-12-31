#!/usr/bin/env tsx

import { Pool } from "pg";
import { z } from "zod";

import { hasValue, isDefined } from "../lib/checks/checks.js";
import { SYSTEM_DATABASES } from "../netlify/functions/utils/protectedDatabases.js";

interface DatabaseInfo {
  name: string;
  owner: string;
  metadata?: {
    created_at?: string;
    created_by?: string;
    pr_number?: number;
    branch?: string;
  };
}

/** The JSON a spawned database carries as its comment. */
const databaseMetadataSchema = z
  .object({
    created_at: z.string(),
    created_by: z.string(),
    pr_number: z.number(),
    branch: z.string(),
  })
  .partial();

function formatDate(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 14) return "1 week ago";
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
  return date.toLocaleDateString();
}

async function listDatabases(): Promise<DatabaseInfo[]> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!hasValue(databaseUrl)) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const pool = new Pool({ connectionString: databaseUrl });

  try {
    const result = await pool.query<{
      database_name: string;
      owner: string;
      comment: string | null;
    }>(
      `
      SHOW DATABASES WITH COMMENT
    `,
    );

    const filteredRows = result.rows.filter(
      (row) =>
        !SYSTEM_DATABASES.includes(row.database_name) && !row.database_name.startsWith("crdb_"),
    );

    filteredRows.sort((a, b) => a.database_name.localeCompare(b.database_name));

    return filteredRows.map((row) => {
      let metadata: DatabaseInfo["metadata"];

      const { comment } = row;
      if (hasValue(comment)) {
        try {
          metadata = databaseMetadataSchema.parse(JSON.parse(comment));
        } catch {
          // Not JSON, ignore
        }
      }

      return {
        name: row.database_name,
        owner: row.owner,
        metadata,
      };
    });
  } finally {
    await pool.end();
  }
}

function displayDatabases(databases: DatabaseInfo[]): void {
  if (databases.length === 0) {
    console.log("No databases found.");
    return;
  }

  console.log("\n📊 Database List\n");
  console.log("─".repeat(80));

  const prodDatabases = databases.filter((db) => db.name === "prod");
  const devDatabases = databases.filter((db) => db.name === "dev");
  const prDatabases = databases.filter((db) => db.name.startsWith("pr_"));
  const personalDatabases = databases.filter((db) => db.name.startsWith("dev_"));
  const otherDatabases = databases.filter(
    (db) =>
      !db.name.startsWith("pr_") &&
      !db.name.startsWith("dev_") &&
      db.name !== "dev" &&
      db.name !== "prod",
  );

  if (prodDatabases.length > 0) {
    console.log("\n🚀 Production Database:");
    prodDatabases.forEach((db) => {
      displayDatabase(db);
    });
  }

  if (devDatabases.length > 0) {
    console.log("\n🔧 Main Development Database:");
    devDatabases.forEach((db) => {
      displayDatabase(db);
    });
  }

  if (prDatabases.length > 0) {
    console.log("\n🔀 PR Preview Databases:");
    prDatabases.forEach((db) => {
      displayDatabase(db);
    });
  }

  if (personalDatabases.length > 0) {
    console.log("\n👤 Personal Development Databases:");
    personalDatabases.forEach((db) => {
      displayDatabase(db);
    });
  }

  if (otherDatabases.length > 0) {
    console.log("\n📦 Other Databases:");
    otherDatabases.forEach((db) => {
      displayDatabase(db);
    });
  }

  console.log(`\n${"─".repeat(80)}\n`);

  console.log(`Total: ${databases.length} ${databases.length === 1 ? "database" : "databases"}`);
  console.log();
}

function displayDatabase(db: DatabaseInfo): void {
  let info = `  ${db.name.padEnd(40)}`;

  const createdAt = db.metadata?.created_at;
  if (hasValue(createdAt)) {
    const age = formatDate(createdAt);
    info += `  (${age})`;
  }

  const createdBy = db.metadata?.created_by;
  if (hasValue(createdBy)) {
    info += `  by ${createdBy}`;
  }

  const prNumber = db.metadata?.pr_number;
  if (isDefined(prNumber) && prNumber !== 0) {
    info += `  PR #${prNumber}`;
  }

  const branch = db.metadata?.branch;
  if (hasValue(branch)) {
    info += `  [${branch}]`;
  }

  console.log(info);
}

async function main() {
  const args = process.argv.slice(2);

  try {
    const databases = await listDatabases();

    if (args.includes("--json")) {
      console.log(JSON.stringify(databases, null, 2));
    } else {
      displayDatabases(databases);
    }
  } catch (error) {
    console.error("✗ Error:", error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main();
}
