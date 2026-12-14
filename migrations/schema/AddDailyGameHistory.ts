import { type Kysely, sql } from "kysely";

/**
 * A signed-in player's own daily-game history: one row per account per game
 * per day they finished, on any device, at the best score they got for it.
 * Unlike `daily_game_result`, which counts each player's first finish of a
 * day for the site's stats, a day is kept here whenever it was played,
 * archive days included, and a better game replaces a worse one.
 *
 * Backfilled from the results recorded so far. A result recorded while
 * signed out belongs to the account that signed in on the same browser,
 * unless more than one account did. Where a day was finished twice, the
 * better game stands, as it does from now on.
 */

// Minimal shapes of the tables this migration touches, for db.$extendTables().
// Int8 columns come back as strings from pg.
type MigrationTables = {
  daily_game_result: {
    work_type: string;
    puzzle_date: string;
    player_id: string;
    user_id: string | null;
    solved: boolean;
    guesses: number;
    hints: number;
  };
  daily_game_history: {
    user_id: string;
    work_type: string;
    puzzle_date: string;
    solved: boolean;
    guesses: number;
    hints: number;
    solved_on_the_day: boolean;
  };
};

async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("daily_game_history")
    .ifNotExists()
    .addColumn("user_id", "int8", (col) => col.notNull().references("user.id").onDelete("cascade"))
    .addColumn("work_type", sql`work_type`, (col) => col.notNull())
    .addColumn("puzzle_date", "date", (col) => col.notNull())
    .addColumn("solved", "boolean", (col) => col.notNull())
    .addColumn("guesses", "integer", (col) => col.notNull())
    .addColumn("hints", "integer", (col) => col.notNull())
    .addColumn("solved_on_the_day", "boolean", (col) => col.notNull())
    .addPrimaryKeyConstraint("daily_game_history_pkey", ["user_id", "work_type", "puzzle_date"])
    .execute();

  const typedDb = db.$extendTables<MigrationTables>();

  const browserOwners = typedDb
    .selectFrom("daily_game_result")
    .select((eb) => ["player_id", eb.fn.min("user_id").as("user_id")])
    .where("user_id", "is not", null)
    .groupBy("player_id")
    .having((eb) => eb.fn.count("user_id").distinct(), "=", 1);

  // Results are only taken on a puzzle's own day, so every solve among them
  // was on the day. A best game is a solve, then fewer entries, then fewer hints.
  const best = typedDb
    .selectFrom("daily_game_result as result")
    .leftJoin(browserOwners.as("owner"), "owner.player_id", "result.player_id")
    .select((eb) => [
      eb.fn.coalesce("result.user_id", "owner.user_id").as("user_id"),
      "result.work_type",
      "result.puzzle_date",
      "result.solved",
      "result.guesses",
      "result.hints",
      "result.solved as solved_on_the_day",
    ])
    .where((eb) => eb(eb.fn.coalesce("result.user_id", "owner.user_id"), "is not", null))
    .distinctOn([
      (eb) => eb.fn.coalesce("result.user_id", "owner.user_id"),
      "result.work_type",
      "result.puzzle_date",
    ])
    .orderBy((eb) => eb.fn.coalesce("result.user_id", "owner.user_id"))
    .orderBy("result.work_type")
    .orderBy("result.puzzle_date")
    .orderBy("result.solved", "desc")
    .orderBy((eb) => eb("result.guesses", "+", eb.ref("result.hints")))
    .orderBy("result.hints");

  await typedDb
    .insertInto("daily_game_history")
    .columns([
      "user_id",
      "work_type",
      "puzzle_date",
      "solved",
      "guesses",
      "hints",
      "solved_on_the_day",
    ])
    .expression(best)
    .onConflict((oc) => oc.doNothing())
    .execute();
}

async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("daily_game_history").ifExists().execute();
}

export default { name: "AddDailyGameHistory", up, down };
