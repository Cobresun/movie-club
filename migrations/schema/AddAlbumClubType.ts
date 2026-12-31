import { type Kysely } from "kysely";

/**
 * Adds the `album` value to the `club_type` enum so a club can review music
 * albums.
 *
 * The only statement here: CockroachDB does not allow `ALTER TYPE ... ADD
 * VALUE` alongside other schema changes in one transaction. The `work_type`
 * value lands in `AddAlbumWorkType`, the metadata tables in `AddAlbumDetails`.
 */
async function up(db: Kysely<unknown>) {
  await db.schema.alterType("club_type").addValue("album").ifNotExists().execute();
}

async function down() {
  // An enum value cannot be removed. `up()` is idempotent via `IF NOT EXISTS`.
}

export default { name: "AddAlbumClubType", up, down };
