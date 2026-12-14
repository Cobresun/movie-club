/**
 * Integration tests for video game clubs: the game provider caches IGDB
 * metadata when a game is added, serves it back on list, review and detail
 * payloads, and draws recommendations from IGDB's similar games. IGDB is faked
 * at the network boundary.
 */
import { http, HttpResponse } from "msw";

import { isDefined } from "../../../lib/checks/checks";
import { type ClubPreview } from "../../../lib/types/club";
import { ClubType, WorkType } from "../../../lib/types/generated/db";
import {
  type ClubListSummary,
  type DetailedReviewListItem,
  type DetailedWorkListItem,
} from "../../../lib/types/lists";
import { type WorkRecommendation } from "../../../lib/types/recommendations";
import {
  type DetailedVideoGameData,
  type VideoGameDataSummary,
} from "../../../lib/types/videoGame";
import { handler } from "../club/index";
import { igdbGame } from "./fixtures/external";
import { signIn, type TestSession } from "./helpers/auth";
import {
  addReviewedWork,
  addWork,
  createClub,
  scoreWork,
  type SeededClub,
} from "./helpers/factories";
import { requester } from "./helpers/http";
import { failOnRequest, IGDB, server } from "./setup/externalApis";

const api = requester(handler);

const COVER_URL = "https://images.igdb.com/igdb/image/upload/t_cover_big";

const createVideoGameClub = (owner: TestSession, members?: TestSession[]) =>
  createClub(owner, { type: ClubType.VIDEO_GAME, ...(isDefined(members) ? { members } : {}) });

const addGame = (club: SeededClub, session: TestSession, externalId: string, listId?: string) =>
  addWork(club, session, {
    type: WorkType.VIDEO_GAME,
    externalId,
    title: `Game ${externalId}`,
    ...(isDefined(listId) ? { listId } : {}),
  });

const itemsOf = (club: SeededClub) =>
  api.get<DetailedWorkListItem<VideoGameDataSummary>[]>(
    `/api/club/${club.slug}/list/${club.listId}`,
  );

const reviewsOf = (club: SeededClub) =>
  api.get<DetailedReviewListItem<VideoGameDataSummary>[]>(`/api/club/${club.slug}/list/reviews`);

describe("a game club", () => {
  it("is created with a backlog to add games to", async () => {
    const alice = await signIn("alice");
    const club = await createVideoGameClub(alice);

    const preview = await api.get<ClubPreview>(`/api/club/${club.slug}`);
    const lists = await api.get<ClubListSummary[]>(`/api/club/${club.slug}/list`);

    expect(preview.body.type).toBe(ClubType.VIDEO_GAME);
    expect(lists.body.map((list) => list.title)).toStrictEqual(["Backlog"]);
  });

  it("caches a game's IGDB details when it is added, and lists them without the summary", async () => {
    const alice = await signIn("alice");
    const club = await createVideoGameClub(alice);

    await addGame(club, alice, "7346");

    const items = await itemsOf(club);
    expect(items.body[0].externalData).toStrictEqual({
      kind: "videoGame",
      title: "Game 7346",
      releaseDate: "2017-03-03",
      genres: ["Adventure", "Role-playing (RPG)"],
      platforms: ["Nintendo Switch", "Wii U"],
      developers: ["Nintendo", "Studio 7346"],
      publishers: ["Nintendo"],
      criticRating: 92,
    });
  });

  it("keeps the companies IGDB credits when it leaves some out", async () => {
    const alice = await signIn("alice");
    const club = await createVideoGameClub(alice);
    server.use(
      http.post(`${IGDB}/games`, () =>
        HttpResponse.json([
          {
            ...igdbGame(7346),
            involved_companies: [
              { company: { name: "Valve" }, developer: true },
              { developer: true, publisher: true },
              { company: { name: "EA" }, publisher: true },
            ],
          },
        ]),
      ),
    );

    await addGame(club, alice, "7346");

    const items = await itemsOf(club);
    expect(items.body[0].externalData).toMatchObject({
      developers: ["Valve"],
      publishers: ["EA"],
    });
  });

  it("serves the summary on the work's details", async () => {
    const alice = await signIn("alice");
    const club = await createVideoGameClub(alice);
    const game = await addGame(club, alice, "7346");

    const res = await api.get<DetailedVideoGameData>(
      `/api/club/${club.slug}/work/${game.id}/details`,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ kind: "videoGame", summary: "Summary of game 7346" });
  });

  it("reads a game another club already added from the cache", async () => {
    const alice = await signIn("alice");
    await addGame(await createVideoGameClub(alice), alice, "7346");
    const other = await createVideoGameClub(alice);
    failOnRequest("post", `${IGDB}/games`);

    await addGame(other, alice, "7346");

    const items = await itemsOf(other);
    expect(items.body[0].externalData).toMatchObject({ kind: "videoGame", title: "Game 7346" });
  });

  it("still adds a game IGDB doesn't list, without details", async () => {
    const alice = await signIn("alice");
    const club = await createVideoGameClub(alice);
    server.use(http.post(`${IGDB}/games`, () => HttpResponse.json([])));

    await addGame(club, alice, "404");

    const items = await itemsOf(club);
    expect(items.body.map((item) => item.title)).toStrictEqual(["Game 404"]);
    expect(items.body[0].externalData).toBeUndefined();
  });

  it("scores a reviewed game and shows it with its details", async () => {
    const alice = await signIn("alice");
    const club = await createVideoGameClub(alice);
    const game = await addGame(club, alice, "7346", club.reviewsListId);

    await scoreWork(club, alice, game.id, 8.5);

    const reviews = await reviewsOf(club);
    expect(reviews.body).toHaveLength(1);
    expect(reviews.body[0].scores[alice.userId]?.score).toBe(8.5);
    expect(reviews.body[0].externalData).toMatchObject({
      kind: "videoGame",
      releaseDate: "2017-03-03",
    });
  });
});

describe("recommendations for a game club", () => {
  async function reviewed(club: SeededClub, externalId: string, scores: [TestSession, number][]) {
    const work = await addReviewedWork(club, scores[0][0], {
      type: WorkType.VIDEO_GAME,
      externalId,
      title: `Game ${externalId}`,
    });
    for (const [member, value] of scores) await scoreWork(club, member, work.id, value);
  }

  it("recommends IGDB's similar games to the ones the club liked, most rated first", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createVideoGameClub(alice, [alice, bob]);
    await reviewed(club, "1", [
      [alice, 9],
      [bob, 9],
    ]);
    await reviewed(club, "2", [
      [alice, 2],
      [bob, 3],
    ]);

    const res = await api.get<WorkRecommendation[]>(`/api/club/${club.slug}/recommendations`, {
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect(res.body).toStrictEqual([
      {
        externalId: "11",
        title: "Game 11",
        subtitle: "2017 · Switch, WiiU",
        imageUrl: `${COVER_URL}/cover11.jpg`,
        similarTo: ["Game 1"],
      },
      {
        externalId: "12",
        title: "Game 12",
        subtitle: "2017 · Switch, WiiU",
        imageUrl: `${COVER_URL}/cover12.jpg`,
        similarTo: ["Game 1"],
      },
    ]);
  });

  it("leaves out games the club already has", async () => {
    const alice = await signIn("alice");
    const club = await createVideoGameClub(alice);
    await reviewed(club, "1", [[alice, 9]]);
    await reviewed(club, "2", [[alice, 2]]);
    await addGame(club, alice, "11");

    const res = await api.get<WorkRecommendation[]>(`/api/club/${club.slug}/recommendations`, {
      as: alice,
    });

    expect(res.body.map((game) => game.externalId)).toStrictEqual(["12"]);
  });
});
