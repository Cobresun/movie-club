/**
 * Integration tests for diaries: personal clubs, created through
 * `POST /api/club`, and the history they import through
 * `POST /api/club/:clubSlug/list/:listId/import`.
 *
 * A diary is an ordinary club with one member, so everything else about it is
 * covered by the club, list and review suites. What is its own is who it lets
 * in and that only it imports, back-dated, without touching what is there.
 */
import { http, HttpResponse } from "msw";

import { type ClubPreview, type Member } from "../../../lib/types/club";
import { WorkType } from "../../../lib/types/generated/db";
import {
  type DetailedReviewListItem,
  type DetailedWorkListItem,
  type ImportItem,
  type ImportItemsResponse,
  type WorkCommentDto,
} from "../../../lib/types/lists";
import { handler } from "../club/index";
import { signIn, type TestSession } from "./helpers/auth";
import { addReviewedWork, createClub, type SeededClub, scoreWork } from "./helpers/factories";
import { requester } from "./helpers/http";
import { server, TMDB } from "./setup/externalApis";

const api = requester(handler);

const movie = (externalId: string, title = `Movie ${externalId}`) => ({
  type: WorkType.MOVIE,
  title,
  externalId,
});

const importInto = (club: SeededClub, listId: string, items: ImportItem[], as: TestSession) =>
  api.post<ImportItemsResponse>(`/api/club/${club.slug}/list/${listId}/import`, {
    body: { items },
    as,
  });

const reviewsOf = (club: SeededClub) =>
  api.get<DetailedReviewListItem[]>(`/api/club/${club.slug}/list/reviews`);

describe("POST /api/club with personal", () => {
  it("creates a diary whose one member is whoever created it", async () => {
    const alice = await signIn("alice");

    const diary = await createClub(alice, { personal: true, name: "Alice's films" });

    const preview = await api.get<ClubPreview>(`/api/club/${diary.slug}`);
    expect(preview.body.personal).toBe(true);
    const members = await api.get<Member[]>(`/api/club/${diary.slug}/members`, { as: alice });
    expect(members.body.map((member) => member.email)).toStrictEqual([alice.email]);
  });

  it("refuses a diary that names members", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");

    const res = await api.post("/api/club", {
      body: { name: "Ours", type: "movie", members: [bob.email], personal: true },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
  });
});

describe("POST /api/club/:clubSlug/invite", () => {
  it("has no invite link for a diary", async () => {
    const alice = await signIn("alice");
    const diary = await createClub(alice, { personal: true });

    const res = await api.post(`/api/club/${diary.slug}/invite`, { as: alice });

    expect(res.statusCode).toBe(400);
  });
});

describe("POST /api/club/:clubSlug/list/:listId/import", () => {
  it("puts rated works on the reviews list as of when they were watched, with their scores and notes", async () => {
    const alice = await signIn("alice");
    const diary = await createClub(alice, { personal: true });
    const watched = "2019-03-02T00:00:00.000Z";

    const res = await importInto(
      diary,
      diary.reviewsListId,
      [
        { work: movie("550", "Fight Club"), addedDate: watched, score: 9, note: "Still holds up." },
        { work: movie("13"), addedDate: "2021-07-14T00:00:00.000Z" },
      ],
      alice,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.results).toStrictEqual(["added", "added"]);

    const reviews = await reviewsOf(diary);
    const fightClub = reviews.body.find((review) => review.externalId === "550");
    expect(fightClub?.createdDate).toBe(watched);
    expect(fightClub?.scores[alice.userId]).toMatchObject({ score: 9, created_date: watched });
    const unrated = reviews.body.find((review) => review.externalId === "13");
    expect(unrated?.scores).toStrictEqual({});

    const comments = await api.get<WorkCommentDto[]>(
      `/api/club/${diary.slug}/reviews/${fightClub?.id}/comments`,
      { as: alice },
    );
    expect(comments.body).toMatchObject([{ content: "Still holds up.", createdDate: watched }]);
  });

  it("puts works on a user list in the order they were sent", async () => {
    const alice = await signIn("alice");
    const diary = await createClub(alice, { personal: true });

    await importInto(
      diary,
      diary.listId,
      ["3", "1", "2"].map((id) => ({
        work: movie(id),
        addedDate: `2024-01-0${id}T00:00:00.000Z`,
      })),
      alice,
    );

    const items = await api.get<DetailedWorkListItem[]>(
      `/api/club/${diary.slug}/list/${diary.listId}`,
    );
    expect(items.body.map((item) => [item.externalId, item.createdDate])).toStrictEqual([
      ["3", "2024-01-03T00:00:00.000Z"],
      ["1", "2024-01-01T00:00:00.000Z"],
      ["2", "2024-01-02T00:00:00.000Z"],
    ]);
  });

  it("leaves a work already on the list exactly as it was", async () => {
    const alice = await signIn("alice");
    const diary = await createClub(alice, { personal: true });
    const work = await addReviewedWork(diary, alice, { externalId: "550" });
    await scoreWork(diary, alice, work.id, 4);

    const res = await importInto(
      diary,
      diary.reviewsListId,
      [{ work: movie("550"), addedDate: "2010-01-01T00:00:00.000Z", score: 10 }],
      alice,
    );

    expect(res.body.results).toStrictEqual(["existing"]);
    const reviews = await reviewsOf(diary);
    expect(reviews.body.find((review) => review.id === work.id)?.scores[alice.userId]?.score).toBe(
      4,
    );
  });

  it("adds a work sent twice in one batch once, after what the list already has", async () => {
    const alice = await signIn("alice");
    const diary = await createClub(alice, { personal: true });
    await importInto(
      diary,
      diary.listId,
      [{ work: movie("1"), addedDate: "2024-01-01T00:00:00.000Z" }],
      alice,
    );

    const res = await importInto(
      diary,
      diary.listId,
      ["2", "1", "3", "2"].map((id) => ({
        work: movie(id),
        addedDate: "2024-02-01T00:00:00.000Z",
      })),
      alice,
    );

    expect(res.body.results).toStrictEqual(["added", "existing", "added", "existing"]);
    const items = await api.get<DetailedWorkListItem[]>(
      `/api/club/${diary.slug}/list/${diary.listId}`,
    );
    expect(items.body.map((item) => item.externalId)).toStrictEqual(["1", "2", "3"]);
  });

  it("imports a work whose source fails to describe it", async () => {
    server.use(http.get(`${TMDB}/movie/404404`, () => HttpResponse.json({}, { status: 500 })));
    const alice = await signIn("alice");
    const diary = await createClub(alice, { personal: true });

    const res = await importInto(
      diary,
      diary.reviewsListId,
      [{ work: movie("404404"), addedDate: "2020-01-01T00:00:00.000Z", score: 6 }],
      alice,
    );

    expect(res.body.results).toStrictEqual(["added"]);
    const reviews = await reviewsOf(diary);
    expect(reviews.body.map((review) => review.externalId)).toStrictEqual(["404404"]);
  });

  it("refuses a score or a note for a user list", async () => {
    const alice = await signIn("alice");
    const diary = await createClub(alice, { personal: true });

    const res = await importInto(
      diary,
      diary.listId,
      [{ work: movie("550"), addedDate: "2020-01-01T00:00:00.000Z", score: 8 }],
      alice,
    );

    expect(res.statusCode).toBe(400);
  });

  it("refuses to import into a shared club", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await importInto(
      club,
      club.reviewsListId,
      [{ work: movie("550"), addedDate: "2020-01-01T00:00:00.000Z" }],
      alice,
    );

    expect(res.statusCode).toBe(400);
    expect((await reviewsOf(club)).body).toStrictEqual([]);
  });

  it("refuses anyone but the diary's member", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const diary = await createClub(alice, { personal: true });

    const res = await importInto(
      diary,
      diary.reviewsListId,
      [{ work: movie("550"), addedDate: "2020-01-01T00:00:00.000Z" }],
      bob,
    );

    expect(res.statusCode).toBe(401);
  });
});
