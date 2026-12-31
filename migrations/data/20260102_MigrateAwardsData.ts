import * as fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";

import { isDefined } from "../../lib/checks/checks.js";
import { db } from "../../netlify/functions/utils/database";

const currentFilename = fileURLToPath(import.meta.url);
const currentDirname = path.dirname(currentFilename);

const awardsBackupSchema = z.object({
  clubAwards: z.array(
    z.object({
      year: z.number(),
      step: z.number().default(0),
      awards: z.array(z.unknown()).default([]),
    }),
  ),
});

type ClubAwardsBackup = z.infer<typeof awardsBackupSchema>;

function parseBackup(raw: string): ClubAwardsBackup {
  return awardsBackupSchema.parse(JSON.parse(raw));
}

async function migrateAwardsData() {
  console.log("🚀 Starting Awards Data Migration\n");

  const backupPath = path.join(currentDirname, "..", "clubAwardsBackup.json");

  if (!fs.existsSync(backupPath)) {
    console.error(`❌ Error: clubAwardsBackup.json not found at ${backupPath}`);
    process.exit(1);
  }

  const backupData = parseBackup(fs.readFileSync(backupPath, "utf-8"));

  console.log(`📊 Found ${backupData.clubAwards.length} award years to migrate\n`);

  const club = await db
    .selectFrom("club")
    .select("id")
    .where("name", "=", "Cobresun")
    .executeTakeFirst();

  if (!club) {
    console.error(
      "❌ Error: Cobresun club not found. Please ensure the club exists before running this migration.",
    );
    process.exit(1);
  }

  const clubId = club.id;
  console.log(`✅ Found Cobresun club with id: ${clubId}\n`);

  let migrated = 0;
  let skipped = 0;
  let errors = 0;

  for (const awardYear of backupData.clubAwards) {
    const { year, ...data } = awardYear;

    try {
      const existing = await db
        .selectFrom("awards_temp")
        .select("year")
        .where("club_id", "=", clubId)
        .where("year", "=", String(year))
        .executeTakeFirst();

      if (isDefined(existing)) {
        console.log(`⏭️  Skipped year ${year} (already exists)`);
        skipped++;
        continue;
      }

      await db
        .insertInto("awards_temp")
        .values({ club_id: clubId, year, data: JSON.stringify(data) })
        .execute();

      console.log(`✨ Migrated year ${year} (${data.awards.length} categories)`);
      migrated++;
    } catch (error) {
      console.error(`❌ Error migrating year ${year}:`, error);
      errors++;
    }
  }

  console.log(`\n${"=".repeat(50)}`);
  console.log("📈 MIGRATION SUMMARY");
  console.log("=".repeat(50));
  console.log(`Total years in backup:     ${backupData.clubAwards.length}`);
  console.log(`Years migrated:            ${migrated}`);
  console.log(`Years skipped (existing):  ${skipped}`);
  console.log(`Errors:                    ${errors}`);
  console.log("=".repeat(50));

  if (errors > 0) {
    console.log("\n⚠️  Migration completed with errors. Please review above.");
    process.exit(1);
  } else {
    console.log("\n✅ Migration completed successfully!");
  }
}

migrateAwardsData()
  .then(() => {
    console.log("\n🎉 All done!");
    process.exit(0);
  })
  .catch((error) => {
    console.error("\n💥 Fatal error during migration:", error);
    process.exit(1);
  });
