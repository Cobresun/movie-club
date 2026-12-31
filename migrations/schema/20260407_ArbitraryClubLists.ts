import { type Kysely, sql } from "kysely";

// Replaces the fixed list types (watchlist, backlog, reviews, award_nominations)
// with any number of titled lists per club. `system_type` marks the lists the
// app itself relies on (reviews); a watchlist or backlog becomes an ordinary list.
//
// down() is for local rollback only: the old enum has no room for a club's
// lists beyond the first, so they are deleted.
async function up(db: Kysely<unknown>) {
  await db.schema.createType("work_list_system_type").asEnum(["reviews"]).execute();

  await db.schema
    .alterTable("work_list")
    .addColumn("system_type", sql`work_list_system_type`)
    .execute();

  interface MigrationWorkListTable {
    id: string;
    club_id: string;
    system_type: "reviews" | null;
    type: string;
    title: string | null;
    position: number;
  }
  const typedDb = db.$extendTables<{ work_list: MigrationWorkListTable }>();
  await typedDb
    .updateTable("work_list")
    .set({ system_type: "reviews" })
    .where("type", "=", "reviews")
    .execute();

  // Lists without a title take the name the app showed for their type.
  await typedDb
    .updateTable("work_list")
    .set((eb) => ({
      title: eb
        .case("type")
        .when("watchlist")
        .then("Watch List")
        .when("backlog")
        .then("Backlog")
        .when("reviews")
        .then("Reviews")
        .when("award_nominations")
        .then("Award Nominations")
        .end(),
    }))
    .where("title", "is", null)
    .execute();

  await db.schema
    .alterTable("work_list")
    .alterColumn("title", (col) => col.setNotNull())
    .execute();

  // The watchlist takes position 0 and the backlog 1, the order the app
  // stacked them in; a club's other lists follow in id order.
  await db.schema
    .alterTable("work_list")
    .addColumn("position", "integer", (col) => col.notNull().defaultTo(0))
    .execute();

  await typedDb
    .updateTable("work_list")
    .set({ position: 0 })
    .where("type", "=", "watchlist")
    .execute();

  await typedDb
    .updateTable("work_list")
    .set({ position: 1 })
    .where("type", "=", "backlog")
    .execute();

  await typedDb
    .with("ranked", (qb) =>
      qb
        .selectFrom("work_list")
        .select((eb) => [
          "id",
          eb(
            eb.fn
              .agg<number>("row_number")
              .over((over) => over.partitionBy("club_id").orderBy("id")),
            "+",
            1,
          ).as("rn"),
        ])
        .where("type", "not in", ["watchlist", "backlog"]),
    )
    .updateTable("work_list")
    .from("ranked")
    .set((eb) => ({ position: eb.ref("ranked.rn") }))
    .whereRef("work_list.id", "=", "ranked.id")
    .execute();

  // CockroachDB can't drop a unique constraint with ALTER TABLE DROP CONSTRAINT
  // (crdb issue #42840), so its index is dropped with CASCADE.
  await db.schema.dropIndex("uq_work_list_club_id_type").cascade().execute();

  await db.schema.dropIndex("idx_work_list_type").ifExists().execute();

  await db.schema.alterTable("work_list").dropColumn("type").execute();

  await db.schema.dropType("work_list_type").execute();

  // A club has at most one of each system list and any number of its own.
  await db.schema
    .createIndex("uq_work_list_club_system_type")
    .unique()
    .on("work_list")
    .columns(["club_id", "system_type"])
    .where("system_type", "is not", null)
    .execute();

  await db.schema
    .createIndex("idx_work_list_club_id_position")
    .on("work_list")
    .columns(["club_id", "position"])
    .ifNotExists()
    .execute();
}

async function down(db: Kysely<unknown>) {
  await db.schema
    .createType("work_list_type")
    .asEnum(["backlog", "watchlist", "reviews", "award_nominations"])
    .execute();

  await db.schema
    .alterTable("work_list")
    .addColumn("type", sql`work_list_type`)
    .execute();

  interface RollbackWorkListTable {
    id: string;
    club_id: string;
    system_type: "reviews" | null;
    type: "backlog" | "watchlist" | "reviews" | "award_nominations" | null;
  }
  const typedDb = db.$extendTables<{ work_list: RollbackWorkListTable }>();

  await typedDb
    .updateTable("work_list")
    .set({ type: "reviews" })
    .where("system_type", "=", "reviews")
    .execute();

  // One ordinary list per club survives, as its watchlist.
  await typedDb
    .with("ranked", (qb) =>
      qb
        .selectFrom("work_list")
        .select((eb) => [
          "id",
          eb.fn
            .agg<number>("row_number")
            .over((over) => over.partitionBy("club_id").orderBy("id"))
            .as("rn"),
        ])
        .where("system_type", "is", null),
    )
    .deleteFrom("work_list")
    .where("id", "in", (qb) => qb.selectFrom("ranked").select("id").where("rn", ">", 1))
    .execute();

  await typedDb
    .updateTable("work_list")
    .set({ type: "watchlist" })
    .where("system_type", "is", null)
    .execute();

  await db.schema
    .alterTable("work_list")
    .alterColumn("type", (col) => col.setNotNull())
    .execute();

  await db.schema
    .alterTable("work_list")
    .addUniqueConstraint("uq_work_list_club_id_type", ["club_id", "type"])
    .execute();

  await db.schema.createIndex("idx_work_list_type").on("work_list").column("type").execute();

  await db.schema.dropIndex("uq_work_list_club_system_type").ifExists().execute();
  await db.schema.dropIndex("idx_work_list_club_id_position").ifExists().execute();
  await db.schema.alterTable("work_list").dropColumn("position").execute();
  await db.schema.alterTable("work_list").dropColumn("system_type").execute();
  await db.schema.dropType("work_list_system_type").execute();

  await db.schema
    .alterTable("work_list")
    .alterColumn("title", (col) => col.dropNotNull())
    .execute();
}

export default { name: "20260407_ArbitraryClubLists", up, down };
