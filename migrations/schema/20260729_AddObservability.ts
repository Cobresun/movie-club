import { type Kysely, sql } from "kysely";

type MigrationTables = {
  club: { id: string; created_at: Date | null };
  club_member: { club_id: string; created_at: Date | null };
  work_list: { id: string; club_id: string };
  work_list_item: { list_id: string; time_added: Date };
  review: { list_id: string; created_date: Date };
};

/**
 * Groundwork for the site-wide dashboard (/admin).
 *
 * `created_at` on `club` and `club_member` is nullable on purpose. Existing
 * rows take their club's earliest review or list item, a floor rather than the
 * true date, and a club with neither keeps NULL, meaning unknown. NULL never
 * satisfies `>= cutoff`, so those rows drop out of every window count; now()
 * would read as a spike of new clubs on the day this ran. For the same reason
 * the column gets its `now()` default only after the backfill.
 *
 * `metric_snapshot` is a daily roll-up written by
 * `scheduled-metrics-snapshot.ts`. Better Auth deletes expired `session` rows,
 * so past monthly-active counts survive nowhere else. `metrics` is one jsonb
 * value so that adding a metric needs no migration.
 */
async function up(db: Kysely<unknown>) {
  await db.schema.alterTable("club").addColumn("created_at", "timestamptz").execute();
  await db.schema.alterTable("club_member").addColumn("created_at", "timestamptz").execute();

  const typedDb = db.$extendTables<MigrationTables>();

  // Earliest activity per club, across both signals that carry a timestamp.
  // Clubs with no reviews and no list items match nothing here and stay NULL.
  const earliestActivity = typedDb
    .selectFrom((eb) =>
      eb
        .selectFrom("work_list_item")
        .select(["list_id", "time_added as ts"])
        .unionAll(eb.selectFrom("review").select(["list_id", "created_date as ts"]))
        .as("activity"),
    )
    .innerJoin("work_list", "work_list.id", "activity.list_id")
    .select((eb) => ["work_list.club_id", eb.fn.min("activity.ts").as("first_activity")])
    .groupBy("work_list.club_id");

  await typedDb
    .updateTable("club")
    .from(earliestActivity.as("earliest"))
    .set((eb) => ({ created_at: eb.ref("earliest.first_activity") }))
    .whereRef("club.id", "=", "earliest.club_id")
    .execute();

  // There is no per-membership signal to date a join from, so members inherit
  // their club's backfilled date (NULL included — an unknown club start means an
  // unknown join date). Only memberships created after this migration are exact.
  await typedDb
    .updateTable("club_member")
    .from("club")
    .set((eb) => ({ created_at: eb.ref("club.created_at") }))
    .whereRef("club_member.club_id", "=", "club.id")
    .execute();

  for (const table of ["club", "club_member"] as const) {
    await db.schema
      .alterTable(table)
      .alterColumn("created_at", (col) => col.setDefault(sql`now()`))
      .execute();
  }

  await db.schema
    .createTable("metric_snapshot")
    .addColumn("id", "serial", (col) => col.primaryKey())
    .addColumn("captured_on", "date", (col) => col.notNull().unique())
    .addColumn("metrics", "jsonb", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .execute();
}

async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("metric_snapshot").execute();
  await db.schema.alterTable("club_member").dropColumn("created_at").execute();
  await db.schema.alterTable("club").dropColumn("created_at").execute();
}

export default { name: "20260729_AddObservability", up, down };
