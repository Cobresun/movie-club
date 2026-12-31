import { isDefined } from "../../../lib/checks/checks.js";
import { type ClubPreview } from "../../../lib/types/club";
import { type ClubPreviewRow } from "../repositories/ClubRepository";
import { settingsFromStored } from "../repositories/SettingsRepository";

export const toClubPreview = (row: ClubPreviewRow): ClubPreview => ({
  clubId: row.id,
  clubName: row.name,
  slug: row.slug,
  slugUpdatedAt: isDefined(row.slug_updated_at) ? String(row.slug_updated_at) : undefined,
  type: row.type,
  personal: row.personal,
  reviewsListId: row.reviews_list_id ?? undefined,
  settings: settingsFromStored(row.settings),
});
