import { type Kysely } from "kysely";

type MigrationTables = {
  work_list_item: { list_id: string; work_id: string; time_added: Date; position: number | null };
};

async function up(db: Kysely<unknown>) {
  await db.schema.alterTable("work_list_item").addColumn("position", "integer").execute();

  await db
    .$extendTables<MigrationTables>()
    .updateTable("work_list_item")
    .from((eb) =>
      eb
        .selectFrom("work_list_item")
        .select((select) => [
          "list_id",
          "work_id",
          select.fn
            .agg<number>("row_number")
            .over((over) => over.partitionBy("list_id").orderBy("time_added", "asc"))
            .as("rn"),
        ])
        .as("ranked"),
    )
    .set((eb) => ({ position: eb.ref("ranked.rn") }))
    .whereRef("work_list_item.list_id", "=", "ranked.list_id")
    .whereRef("work_list_item.work_id", "=", "ranked.work_id")
    .execute();

  await db.schema
    .alterTable("work_list_item")
    .alterColumn("position", (col) => col.setNotNull())
    .execute();

  await db.schema
    .alterTable("work_list_item")
    .alterColumn("position", (col) => col.setDefault(0))
    .execute();
}

async function down(db: Kysely<unknown>) {
  await db.schema.alterTable("work_list_item").dropColumn("position").execute();
}

export default { name: "20260129_AddListItemPosition", up, down };
