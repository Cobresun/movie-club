import { z } from "zod";

import { type ClubInviteDetails } from "../../../../lib/types/club";
import ClubRepository from "../../repositories/ClubRepository";
import { toClubPreview } from "../../utils/clubPreview";
import { parseBody } from "../../utils/parseBody";
import { requireParam } from "../../utils/requireParam";
import { badRequest, ok } from "../../utils/responses";
import { isRouterResponse, Router } from "../../utils/router";
import { loggedIn } from "../../utils/session";

const joinSchema = z.object({
  token: z.string(),
});

const router = new Router("/api/club");

router.post("/join", loggedIn, async (req, res) => {
  const body = parseBody(req.event, joinSchema, res);
  if (isRouterResponse(body)) return body;

  const result = await ClubRepository.joinClubWithInvite(body.token, req.userId);

  if (!result.success) {
    return res(badRequest(result.error));
  }

  return res(ok());
});

router.get("/joinInfo/:token", async (req, res) => {
  const token = requireParam(req.params, "token", res);
  if (isRouterResponse(token)) return token;

  const invite = await ClubRepository.getInvitedClub(token);
  if (!invite) {
    return res(badRequest("Invalid invite token"));
  }

  if (invite.expiresAt < new Date()) {
    return res(badRequest("Invite token expired"));
  }

  return res(
    ok<ClubInviteDetails>({
      ...toClubPreview(invite.club),
      expiresAt: invite.expiresAt.toISOString(),
    }),
  );
});

export default router;
