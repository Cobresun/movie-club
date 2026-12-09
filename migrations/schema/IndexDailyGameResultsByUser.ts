import { type Kysely, sql } from "kysely";

/**
 * A signed-in player's history reads every result of one game for one
 * account. Both existing indexes put `puzzle_date` before `user_id`, so that
 * read scanned every player's results for the game. Only signed-in results
 * are ever looked up this way, and `solved` is stored so the read is the index
 * alone.
 *
 * Raw SQL because Kysely's index builder has no `STORING`.
 */
async function up(db: Kysely<unknown>) {
  await sql`
    CREATE INDEX IF NOT EXISTS daily_game_result_work_type_user_id_puzzle_date_idx
    ON daily_game_result (work_type, user_id, puzzle_date)
    STORING (solved)
    WHERE user_id IS NOT NULL
  `.execute(db);
}

async function down(db: Kysely<unknown>) {
  await db.schema
    .dropIndex("daily_game_result_work_type_user_id_puzzle_date_idx")
    .ifExists()
    .execute();
}

export default { name: "IndexDailyGameResultsByUser", up, down };
