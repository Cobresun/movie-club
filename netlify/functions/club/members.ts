import { type Member } from "../../../lib/types/club";
import UserRepository from "../repositories/UserRepository";
import { requireParam } from "../utils/requireParam";
import { ok } from "../utils/responses";
import { isRouterResponse, Router } from "../utils/router";
import { secured, sessionUserId } from "../utils/session";
import { type ClubRequest } from "../utils/validation";

const router = new Router<ClubRequest>("/api/club/:clubSlug/members");

router.get("/", async ({ clubId, event }, res) => {
  const [members, userId] = await Promise.all([
    UserRepository.getMembersByClubId(clubId),
    sessionUserId(event),
  ]);
  // Club pages are public, but members' emails are only for each other.
  const isMember = members.some((member) => member.id === userId);
  const response: Member[] = members.map((member) => ({
    id: member.id,
    email: isMember ? member.email : undefined,
    name: member.name,
    image: member.image ?? undefined,
    role: member.role ?? undefined,
  }));
  return res(ok<Member[]>(response));
});

router.delete("/self", secured, async ({ clubId, userId }, res) => {
  await UserRepository.removeClubMember(clubId, userId);
  return res(ok());
});

router.delete("/:memberId", secured, async ({ clubId, params }, res) => {
  const memberId = requireParam(params, "memberId", res);
  if (isRouterResponse(memberId)) return memberId;
  await UserRepository.removeClubMember(clubId, memberId);
  return res(ok());
});

export default router;
