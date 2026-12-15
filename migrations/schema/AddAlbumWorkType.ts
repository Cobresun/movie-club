import { type Kysely, sql } from "kysely";

/**
 * Adds the `album` value to the `work_type` enum so a `work` row can be a
 * music album. Alone in its migration for the same reason as
 * `AddAlbumClubType`.
 */
async function up(db: Kysely<unknown>) {
  await sql`ALTER TYPE "work_type" ADD VALUE IF NOT EXISTS 'album'`.execute(db);
}

async function down() {
  // An enum value cannot be removed. `up()` is idempotent via `IF NOT EXISTS`.
}

export default { name: "AddAlbumWorkType", up, down };
