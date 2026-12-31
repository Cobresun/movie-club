#!/usr/bin/env tsx

import { Pool } from "pg";

import { hasValue } from "../lib/checks/checks.js";
import { listSnapshots, S3_BUCKET, snapshotBucketUri } from "./snapshots.js";

const MAX_SNAPSHOTS = 5;

async function createSnapshot(pool: Pool, dbName: string, s3Uri: string): Promise<string> {
  console.log(`Creating snapshot of database: ${dbName}...`);

  await pool.query(`
    BACKUP DATABASE ${dbName} 
    INTO '${s3Uri}' 
    AS OF SYSTEM TIME '-10s'
  `);

  const snapshots = await listSnapshots(pool, s3Uri);
  const latestSnapshot = snapshots.at(-1);

  if (!hasValue(latestSnapshot)) {
    throw new Error("Failed to create snapshot - no backup found after BACKUP");
  }

  console.log(`✓ Snapshot created: ${latestSnapshot}`);
  return latestSnapshot;
}

async function snapshotDatabase(dbName: string): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!hasValue(databaseUrl)) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const s3Uri = snapshotBucketUri();
  const pool = new Pool({ connectionString: databaseUrl });

  try {
    console.log(`\n📸 Snapshotting database: ${dbName}`);
    console.log(`S3 bucket: ${S3_BUCKET}\n`);

    await createSnapshot(pool, dbName, s3Uri);

    const snapshots = await listSnapshots(pool, s3Uri);
    console.log(`\nCurrent snapshots (${snapshots.length}):`);
    snapshots.forEach((s) => {
      console.log(`  - ${s}`);
    });

    if (snapshots.length > MAX_SNAPSHOTS) {
      console.log(
        `\n⚠️  Note: You have ${snapshots.length} snapshots (keeping last ${MAX_SNAPSHOTS} is recommended).`,
      );
      console.log(`   Manually delete old snapshots from S3 if needed to save storage costs.`);
    }

    console.log("\n✓ Snapshot complete!\n");
  } finally {
    await pool.end();
  }
}

async function main() {
  const dbName = process.argv[2] ?? "dev";

  console.log("Usage: npm run db:snapshot [database_name]");
  console.log('Example: npm run db:snapshot dev (or just "npm run db:snapshot")');
  console.log("");

  try {
    await snapshotDatabase(dbName);
  } catch (error) {
    console.error("\n✗ Error:", error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main();
}
