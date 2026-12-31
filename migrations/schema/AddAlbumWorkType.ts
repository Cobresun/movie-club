import { type Kysely } from "kysely";

/**
 * Adds the `album` value to the `work_type` enum so a `work` row can be a
 * music album. Alone in its migration for the same reason as
 * `AddAlbumClubType`.
 */
async function up(db: Kysely<unknown>) {
  await db.schema.alterType("work_type").addValue("album").ifNotExists().execute();
}

async function down() {
  // An enum value cannot be removed. `up()` is idempotent via `IF NOT EXISTS`.
}

export default { name: "AddAlbumWorkType", up, down };
