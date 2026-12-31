import { type Pool } from "pg";

import { ensure } from "../lib/checks/checks.js";

export const S3_BUCKET = ensure(
  process.env.COCKROACH_BACKUP_BUCKET_NAME,
  "COCKROACH_BACKUP_BUCKET_NAME is not set",
);

/** The snapshot bucket's URI, carrying the AWS credentials CockroachDB reads it with. */
export function snapshotBucketUri(): string {
  const accessKey = ensure(
    process.env.AWS_ACCESS_KEY_COCKROACH_BACKUP,
    "AWS_ACCESS_KEY_COCKROACH_BACKUP is not set",
  );
  const secretKey = ensure(
    process.env.AWS_SECRET_ACCESS_KEY_COCKROACH_BACKUP,
    "AWS_SECRET_ACCESS_KEY_COCKROACH_BACKUP is not set",
  );

  const encodedSecret = encodeURIComponent(secretKey);
  return `s3://${S3_BUCKET}?AWS_ACCESS_KEY_ID=${accessKey}&AWS_SECRET_ACCESS_KEY=${encodedSecret}`;
}

/** Every snapshot in the bucket, oldest first. */
export async function listSnapshots(pool: Pool, s3Uri: string): Promise<string[]> {
  try {
    const result = await pool.query<{ path: string }>(`SHOW BACKUPS IN '${s3Uri}'`);
    return result.rows.map((row) => row.path);
  } catch (error) {
    if (error instanceof Error && error.message.includes("no backup")) {
      return [];
    }
    throw error;
  }
}
