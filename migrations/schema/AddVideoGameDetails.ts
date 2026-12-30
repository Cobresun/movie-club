import { type Kysely } from "kysely";

/**
 * Video game metadata cache (IGDB), mirroring the `book_details` family:
 * `video_game_details` keyed by `external_id` (the IGDB game id), with junction
 * tables for genres, platforms, developers and publishers.
 *
 * The enum values these rows hang off land separately, in `AddVideoGameClubType`
 * and `AddVideoGameWorkType` (CockroachDB enum-value restriction).
 */
async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("video_game_details")
    .addColumn("id", "serial", (col) => col.primaryKey())
    .addColumn("external_id", "varchar(255)", (col) => col.unique().notNull())
    .addColumn("title", "varchar(255)")
    .addColumn("summary", "text")
    .addColumn("first_release_date", "timestamptz")
    .addColumn("critic_rating", "decimal")
    .addColumn("updated_date", "timestamptz", (col) => col.notNull().defaultTo("now()"))
    .execute();

  await db.schema
    .createTable("video_game_genres")
    .addColumn("external_id", "varchar(255)", (col) =>
      col.references("video_game_details.external_id").onDelete("cascade").notNull(),
    )
    .addColumn("genre_name", "varchar(255)", (col) => col.notNull())
    .addUniqueConstraint("video_game_genres_unique", ["external_id", "genre_name"])
    .execute();

  await db.schema
    .createTable("video_game_platforms")
    .addColumn("external_id", "varchar(255)", (col) =>
      col.references("video_game_details.external_id").onDelete("cascade").notNull(),
    )
    .addColumn("platform_name", "varchar(255)", (col) => col.notNull())
    .addUniqueConstraint("video_game_platforms_unique", ["external_id", "platform_name"])
    .execute();

  await db.schema
    .createTable("video_game_developers")
    .addColumn("external_id", "varchar(255)", (col) =>
      col.references("video_game_details.external_id").onDelete("cascade").notNull(),
    )
    .addColumn("company_name", "varchar(255)", (col) => col.notNull())
    .addUniqueConstraint("video_game_developers_unique", ["external_id", "company_name"])
    .execute();

  await db.schema
    .createTable("video_game_publishers")
    .addColumn("external_id", "varchar(255)", (col) =>
      col.references("video_game_details.external_id").onDelete("cascade").notNull(),
    )
    .addColumn("company_name", "varchar(255)", (col) => col.notNull())
    .addUniqueConstraint("video_game_publishers_unique", ["external_id", "company_name"])
    .execute();
}

async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("video_game_publishers").execute();
  await db.schema.dropTable("video_game_developers").execute();
  await db.schema.dropTable("video_game_platforms").execute();
  await db.schema.dropTable("video_game_genres").execute();
  await db.schema.dropTable("video_game_details").execute();
}

export default { name: "AddVideoGameDetails", up, down };
