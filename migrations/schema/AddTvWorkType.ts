import { type Kysely } from "kysely";

/**
 * Adds the `tv` value to the existing `work_type` enum so a `work` row can
 * represent a television show or one of its episodes.
 *
 * This is intentionally the ONLY statement in the migration: CockroachDB does
 * not allow `ALTER TYPE ... ADD VALUE` to be combined with other schema
 * changes in the same transaction (and Kysely wraps each migration in one).
 */
async function up(db: Kysely<unknown>) {
  await db.schema.alterType("work_type").addValue("tv").ifNotExists().execute();
}

async function down() {
  // No-op: PostgreSQL/CockroachDB cannot remove a value from an enum type.
  // `up()` is idempotent via `IF NOT EXISTS`, so re-running forward is safe.
}

export default { name: "AddTvWorkType", up, down };
