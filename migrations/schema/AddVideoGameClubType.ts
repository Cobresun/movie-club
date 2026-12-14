import { type Kysely, sql } from "kysely";

/**
 * Adds the `video_game` value to the existing `club_type` enum so a club can be a
 * video game club.
 *
 * This is intentionally the ONLY statement in the migration: CockroachDB does
 * not allow `ALTER TYPE ... ADD VALUE` to be combined with other schema
 * changes in the same transaction (and Kysely wraps each migration in one).
 * The matching `work_type` value lands in `AddVideoGameWorkType`, and the metadata
 * tables in `AddVideoGameDetails`.
 */
async function up(db: Kysely<unknown>) {
  await sql`ALTER TYPE "club_type" ADD VALUE IF NOT EXISTS 'video_game'`.execute(db);
}

async function down() {
  // No-op: PostgreSQL/CockroachDB cannot remove a value from an enum type.
  // `up()` is idempotent via `IF NOT EXISTS`, so re-running forward is safe.
}

export default { name: "AddVideoGameClubType", up, down };
