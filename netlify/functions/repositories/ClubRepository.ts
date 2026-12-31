import crypto from "crypto";

import { hasElements, isDefined } from "../../../lib/checks/checks.js";
import { DEFAULT_CLUB_SETTINGS } from "../../../lib/types/club";
import { type ClubType, WorkListSystemType } from "../../../lib/types/generated/db.js";
import { db } from "../utils/database";
import { generateSlugFromName, generateUniqueSlug } from "../utils/slug";

function previewQuery() {
  return db
    .selectFrom("club")
    .leftJoin("work_list", (join) =>
      join
        .onRef("work_list.club_id", "=", "club.id")
        .on("work_list.system_type", "=", WorkListSystemType.REVIEWS),
    )
    .leftJoin("club_settings", (join) =>
      join.onRef("club_settings.club_id", "=", "club.id").on("club_settings.key", "=", "features"),
    )
    .select([
      "club.id",
      "club.name",
      "club.slug",
      "club.slug_updated_at",
      "club.type",
      "club.personal",
      "work_list.id as reviews_list_id",
      "club_settings.value as settings",
    ]);
}

export interface ClubPreviewRow {
  id: string;
  name: string;
  slug: string;
  slug_updated_at: Date | null;
  type: ClubType;
  personal: boolean;
  reviews_list_id: string | null;
  settings: unknown;
}

type ClubRole = "admin" | "member";

interface JoinClubResult {
  success: boolean;
  error?: string;
}

class ClubRepository {
  getById(clubId: string) {
    return db.selectFrom("club").selectAll().where("id", "=", clubId).executeTakeFirst();
  }

  async getBySlug(slug: string) {
    const club = await db
      .selectFrom("club")
      .selectAll()
      .where("slug", "=", slug)
      .executeTakeFirst();

    return club;
  }

  async slugExists(slug: string, excludeClubId?: string) {
    let query = db.selectFrom("club").select("id").where("slug", "=", slug);

    if (isDefined(excludeClubId)) {
      query = query.where("id", "!=", excludeClubId);
    }

    const results = await query.execute();
    return results.length > 0;
  }

  /**
   * Creates a club with what every club starts with: one user-facing list, the
   * invisible system list the reviews feature uses, default settings and its
   * members. One transaction, so a failure leaves no partial club behind.
   */
  async create(club: {
    name: string;
    type: ClubType;
    personal: boolean;
    defaultListTitle: string;
    members: { userId: string; role: ClubRole }[];
  }) {
    let slug = generateSlugFromName(club.name);

    // Check if slug already exists, generate unique one if needed
    while (await this.slugExists(slug)) {
      slug = generateUniqueSlug(slug);
    }

    return db.transaction().execute(async (trx) => {
      // Don't set slug_updated_at on creation so users can change slug immediately
      const created = await trx
        .insertInto("club")
        .values({ name: club.name, type: club.type, slug, personal: club.personal })
        .returning(["id", "slug"])
        .executeTakeFirstOrThrow();

      await trx
        .insertInto("work_list")
        .values([
          { club_id: created.id, title: club.defaultListTitle },
          { club_id: created.id, title: "Reviews", system_type: WorkListSystemType.REVIEWS },
        ])
        .execute();

      await trx
        .insertInto("club_settings")
        .values({
          club_id: created.id,
          key: "features",
          value: JSON.stringify(DEFAULT_CLUB_SETTINGS),
        })
        .execute();

      if (hasElements(club.members)) {
        await trx
          .insertInto("club_member")
          .values(
            club.members.map(({ userId, role }) => ({
              club_id: created.id,
              user_id: userId,
              role,
            })),
          )
          .execute();
      }

      return created;
    });
  }

  updateName(clubId: string, name: string) {
    return db.updateTable("club").set({ name }).where("id", "=", clubId).executeTakeFirst();
  }

  async getPreviewsByUserId(userId: string): Promise<ClubPreviewRow[]> {
    return previewQuery()
      .innerJoin("club_member", "club_member.club_id", "club.id")
      .where("club_member.user_id", "=", userId)
      .execute();
  }

  async getPreview(clubId: string): Promise<ClubPreviewRow | undefined> {
    return previewQuery().where("club.id", "=", clubId).executeTakeFirst();
  }

  async isUserInClub(clubId: string, userId: string) {
    return Boolean(
      await db
        .selectFrom("club_member")
        .where("club_member.user_id", "=", userId)
        .where("club_member.club_id", "=", clubId)
        .select("club_member.user_id")
        .executeTakeFirst(),
    );
  }

  async joinClubWithInvite(token: string, userId: string): Promise<JoinClubResult> {
    const invite = await db
      .selectFrom("club_invite")
      .selectAll()
      .where("token", "=", token)
      .executeTakeFirst();

    if (!invite) {
      return { success: false, error: "Invalid invite token" };
    }

    // Check if the invite is expired
    const now = new Date();
    const expiresAt = new Date(String(invite.expires_at));
    if (expiresAt < now) {
      // Delete the invite if it has expired
      await db.deleteFrom("club_invite").where("token", "=", token).execute();
      return { success: false, error: "Invite token expired" };
    }

    await db
      .insertInto("club_member")
      .values({
        club_id: invite.club_id,
        user_id: userId,
        role: "member",
      })
      .onConflict((oc) => oc.columns(["club_id", "user_id"]).doNothing())
      .execute();

    return { success: true };
  }

  async getInvitedClub(token: string) {
    const row = await previewQuery()
      .innerJoin("club_invite", "club_invite.club_id", "club.id")
      .where("club_invite.token", "=", token)
      .select("club_invite.expires_at")
      .executeTakeFirst();
    return isDefined(row) ? { club: row, expiresAt: row.expires_at } : undefined;
  }

  async createClubInvite(clubId: string) {
    const now = new Date();

    // Clean up expired tokens for this club
    await db
      .deleteFrom("club_invite")
      .where("expires_at", "<", now)
      .where("club_id", "=", clubId)
      .execute();

    // if there is already an invite for this club which is not expired, update the expires_at and return the token
    const existingInvite = await db
      .selectFrom("club_invite")
      .select("token")
      .where("club_id", "=", clubId)
      .where("expires_at", ">", now)
      .executeTakeFirst();

    if (existingInvite) {
      await db
        .updateTable("club_invite")
        .set({ expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000) })
        .where("club_id", "=", clubId)
        .execute();
      return existingInvite.token;
    }

    const token = crypto.randomBytes(16).toString("hex");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours from now

    await db
      .insertInto("club_invite")
      .values({ token, club_id: clubId, expires_at: expiresAt })
      .execute();

    return token;
  }

  async updateSlug(clubId: string, newSlug: string) {
    await db
      .updateTable("club")
      .set({ slug: newSlug, slug_updated_at: new Date() })
      .where("id", "=", clubId)
      .execute();
  }
}

const clubRepository = new ClubRepository();

export default clubRepository;
