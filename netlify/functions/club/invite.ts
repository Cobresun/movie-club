import { type InviteTokenResponse } from "../../../lib/types/club";
import ClubRepository from "../repositories/ClubRepository";
import { ok, badRequest } from "../utils/responses";
import { Router } from "../utils/router";
import { secured } from "../utils/session";
import { type ClubRequest } from "../utils/validation";

const router = new Router<ClubRequest>("/api/club/:clubSlug/invite");

router.post("/", secured, async ({ clubId, clubPersonal }, res) => {
  if (clubPersonal) {
    return res(badRequest("A diary is just for you, so it has no invite link"));
  }
  try {
    const token = await ClubRepository.createClubInvite(clubId);
    return res(ok<InviteTokenResponse>({ token }));
  } catch (error) {
    console.error("Error creating invite:", error);
    return res(badRequest("Failed to create invite"));
  }
});

export default router;
