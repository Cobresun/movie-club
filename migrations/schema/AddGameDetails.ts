import { type Kysely } from "kysely";

/**
 * Video game metadata cache (IGDB), mirroring the `book_details` family:
 * `game_details` keyed by `external_id` (the IGDB game id), with junction
 * tables for genres, platforms, developers and publishers.
 *
 * The enum values these rows hang off land separately, in `AddGameClubType`
 * and `AddGameWorkType` (CockroachDB enum-value restriction).
 */
async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("game_details")
    .addColumn("id", "serial", (col) => col.primaryKey())
    .addColumn("external_id", "varchar(255)", (col) => col.unique().notNull())
    .addColumn("title", "varchar(255)")
    .addColumn("summary", "text")
    .addColumn("first_release_date", "timestamptz")
    // IGDB's image id; the provider builds the cover URL at the size it serves.
    .addColumn("cover_image_id", "varchar(255)")
    .addColumn("critic_rating", "decimal")
    .addColumn("updated_date", "timestamptz", (col) => col.notNull().defaultTo("now()"))
    .execute();

  await db.schema
    .createTable("game_genres")
    .addColumn("external_id", "varchar(255)", (col) =>
      col.references("game_details.external_id").onDelete("cascade").notNull(),
    )
    .addColumn("genre_name", "varchar(255)", (col) => col.notNull())
    .addUniqueConstraint("game_genres_unique", ["external_id", "genre_name"])
    .execute();

  await db.schema
    .createTable("game_platforms")
    .addColumn("external_id", "varchar(255)", (col) =>
      col.references("game_details.external_id").onDelete("cascade").notNull(),
    )
    .addColumn("platform_name", "varchar(255)", (col) => col.notNull())
    .addUniqueConstraint("game_platforms_unique", ["external_id", "platform_name"])
    .execute();

  await db.schema
    .createTable("game_developers")
    .addColumn("external_id", "varchar(255)", (col) =>
      col.references("game_details.external_id").onDelete("cascade").notNull(),
    )
    .addColumn("company_name", "varchar(255)", (col) => col.notNull())
    .addUniqueConstraint("game_developers_unique", ["external_id", "company_name"])
    .execute();

  await db.schema
    .createTable("game_publishers")
    .addColumn("external_id", "varchar(255)", (col) =>
      col.references("game_details.external_id").onDelete("cascade").notNull(),
    )
    .addColumn("company_name", "varchar(255)", (col) => col.notNull())
    .addUniqueConstraint("game_publishers_unique", ["external_id", "company_name"])
    .execute();
}

async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("game_publishers").execute();
  await db.schema.dropTable("game_developers").execute();
  await db.schema.dropTable("game_platforms").execute();
  await db.schema.dropTable("game_genres").execute();
  await db.schema.dropTable("game_details").execute();
}

export default { name: "AddGameDetails", up, down };
