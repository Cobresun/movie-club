import { type Kysely } from "kysely";

/**
 * A personal club is one member's diary: it is never shared, so it takes no
 * invites, and it is the only kind of club that imports history from another
 * service. Every existing club is a shared one.
 */
async function up(db: Kysely<unknown>) {
  await db.schema
    .alterTable("club")
    .addColumn("personal", "boolean", (col) => col.notNull().defaultTo(false))
    .execute();
}

async function down(db: Kysely<unknown>) {
  await db.schema.alterTable("club").dropColumn("personal").execute();
}

export default { name: "AddPersonalClubs", up, down };
