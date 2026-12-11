import { type Kysely } from "kysely";

/**
 * Album metadata cache (Deezer), keyed by `external_id`, the Deezer album id
 * stored as `work.external_id`. Artists keep their credited order; genres are
 * Deezer's own, a handful per album.
 */
async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("album_details")
    .ifNotExists()
    .addColumn("id", "serial", (col) => col.primaryKey())
    .addColumn("external_id", "varchar(255)", (col) => col.unique().notNull())
    .addColumn("title", "varchar(255)")
    .addColumn("release_year", "int8")
    .addColumn("track_count", "int8")
    .addColumn("duration_seconds", "int8")
    .addColumn("updated_date", "timestamptz", (col) => col.notNull().defaultTo("now()"))
    .execute();

  await db.schema
    .createTable("album_artists")
    .ifNotExists()
    .addColumn("external_id", "varchar(255)", (col) =>
      col.references("album_details.external_id").onDelete("cascade").notNull(),
    )
    .addColumn("artist_name", "varchar(255)", (col) => col.notNull())
    .addColumn("artist_order", "int8", (col) => col.notNull())
    .addUniqueConstraint("album_artists_unique", ["external_id", "artist_name"])
    .execute();

  await db.schema
    .createTable("album_genres")
    .ifNotExists()
    .addColumn("external_id", "varchar(255)", (col) =>
      col.references("album_details.external_id").onDelete("cascade").notNull(),
    )
    .addColumn("genre_name", "varchar(255)", (col) => col.notNull())
    .addUniqueConstraint("album_genres_unique", ["external_id", "genre_name"])
    .execute();
}

async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("album_genres").execute();
  await db.schema.dropTable("album_artists").execute();
  await db.schema.dropTable("album_details").execute();
}

export default { name: "AddAlbumDetails", up, down };
