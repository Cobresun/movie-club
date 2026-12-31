import crypto from "crypto";
import { expressionBuilder, type Kysely, sql } from "kysely";

import { hasElements } from "../../lib/checks/checks";

type MigrationTables = {
  club: { id: string; name: string; slug: string };
};

function generateSlugFromName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/gu, "") // Remove special characters
    .replace(/\s+/gu, "-") // Replace spaces with hyphens
    .replace(/-+/gu, "-") // Replace multiple hyphens with single hyphen
    .replace(/^-|-$/gu, "") // Remove leading/trailing hyphens
    .substring(0, 50); // Max length 50
}

function generateUniqueSlug(baseSlug: string): string {
  const randomSuffix = crypto.randomBytes(3).toString("hex"); // 6 chars
  const maxBaseLength = 50 - randomSuffix.length - 1; // -1 for hyphen
  const truncatedBase = baseSlug.substring(0, maxBaseLength);
  return `${truncatedBase}-${randomSuffix}`;
}

async function up(db: Kysely<unknown>) {
  await db.schema.alterTable("club").addColumn("slug", "varchar(50)").execute();

  await db.schema.alterTable("club").addColumn("slug_updated_at", "timestamp").execute();

  const typedDb = db.$extendTables<MigrationTables>();
  const clubs = await typedDb.selectFrom("club").select(["id", "name"]).execute();

  const slugs = new Set<string>();
  const rows: MigrationTables["club"][] = [];

  // slug_updated_at stays null so members can change the generated slug immediately.
  for (const club of clubs) {
    let baseSlug = generateSlugFromName(club.name);

    // The format check below needs at least 3 characters.
    if (baseSlug.length < 3) {
      baseSlug = `club-${baseSlug}`;
    }

    let finalSlug = baseSlug;

    while (slugs.has(finalSlug)) {
      finalSlug = generateUniqueSlug(baseSlug);
    }
    slugs.add(finalSlug);
    rows.push({ ...club, slug: finalSlug });
  }

  if (hasElements(rows)) {
    // Every club already exists, so the upsert only ever updates.
    await typedDb
      .insertInto("club")
      .values(rows)
      .onConflict((oc) => oc.column("id").doUpdateSet((eb) => ({ slug: eb.ref("excluded.slug") })))
      .execute();
  }

  await db.schema
    .alterTable("club")
    .alterColumn("slug", (col) => col.setNotNull())
    .execute();

  await db.schema.createIndex("club_slug_unique_idx").on("club").column("slug").unique().execute();

  // 3-50 lowercase letters, numbers and hyphens, with no hyphen at either end.
  await db.schema
    .alterTable("club")
    .addCheckConstraint(
      "club_slug_format_check",
      expressionBuilder<MigrationTables, "club">()(
        "slug",
        "~",
        sql.lit("^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$"),
      ),
    )
    .execute();
}

async function down(db: Kysely<unknown>) {
  await db.schema.alterTable("club").dropConstraint("club_slug_format_check").ifExists().execute();

  await db.schema.dropIndex("club_slug_unique_idx").execute();

  await db.schema.alterTable("club").dropColumn("slug").execute();
  await db.schema.alterTable("club").dropColumn("slug_updated_at").execute();
}

export default { name: "20260205_AddClubSlug", up, down };
