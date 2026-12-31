import { type Kysely } from "kysely";

// Nothing reads `club.legacy_id`, the club's id before CockroachDB.
async function up(db: Kysely<unknown>) {
  await db.schema.alterTable("club").dropColumn("legacy_id").execute();
}

async function down(db: Kysely<unknown>) {
  await db.schema.alterTable("club").addColumn("legacy_id", "integer").execute();
}

export default { name: "20260720_DropClubLegacyId", up, down };
