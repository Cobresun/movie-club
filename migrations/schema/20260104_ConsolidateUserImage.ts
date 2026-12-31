import { type Kysely } from "kysely";

type MigrationTables = {
  user: { image: string | null; image_url: string | null };
};

async function up(db: Kysely<unknown>) {
  // An uploaded image (image_url) wins over the OAuth provider's (image).
  await db
    .$extendTables<MigrationTables>()
    .updateTable("user")
    .set((eb) => ({ image: eb.ref("image_url") }))
    .where("image_url", "is not", null)
    .execute();

  await db.schema.alterTable("user").dropColumn("image_url").execute();
}

async function down(db: Kysely<unknown>) {
  await db.schema.alterTable("user").addColumn("image_url", "varchar(255)").execute();

  // Uploaded and OAuth images can't be told apart any more, so both are copied.
  await db
    .$extendTables<MigrationTables>()
    .updateTable("user")
    .set((eb) => ({ image_url: eb.ref("image") }))
    .where("image", "is not", null)
    .execute();
}

export default { name: "20260104_ConsolidateUserImage", up, down };
