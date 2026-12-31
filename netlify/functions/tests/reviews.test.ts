/**
 * Integration tests for `netlify/functions/club/reviews.ts`.
 *
 * Scores, comments, the per-work scores map and the shared-review payload all
 * go through the real repositories and CockroachDB. Gemini and TMDB are faked
 * at the network boundary, so the discussion-questions route still builds its
 * real prompt and parses a real Gemini response envelope.
 */
import { http, HttpResponse } from "msw";

import { WorkType } from "../../../lib/types/generated/db";
import {
  type DetailedReviewListItem,
  type FunFact,
  type FunFactsResponse,
  type ReviewScores,
  type SharedReviewResponse,
  type WorkCommentDto,
} from "../../../lib/types/lists";
import { type CastMember } from "../../../lib/types/tmdb";
import { handler } from "../club/index";
import { geminiJsonResponse } from "./fixtures/external";
import { signIn, type TestSession } from "./helpers/auth";
import {
  addComment,
  addReviewedWork,
  addWork,
  createClub,
  scoreWork,
  type SeededClub,
} from "./helpers/factories";
import { requester } from "./helpers/http";
import { server } from "./setup/externalApis";

const api = requester(handler);

const scoresOf = (club: SeededClub, workId: string, as: TestSession) =>
  api.get<ReviewScores>(`/api/club/${club.slug}/reviews/${workId}/scores`, { as });

const commentsOn = (club: SeededClub, workId: string, as: TestSession) =>
  api.get<WorkCommentDto[]>(`/api/club/${club.slug}/reviews/${workId}/comments`, { as });

describe("POST /api/club/:clubSlug/reviews", () => {
  it("records the member's score for a work on the reviews list", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    const res = await api.post(`/api/club/${club.slug}/reviews`, {
      body: { workId: work.id, score: 8.5 },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const scores = await scoresOf(club, work.id, alice);
    expect(scores.body[alice.userId].score).toBe(8.5);
  });

  it("rejects a work that is not on the reviews list", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addWork(club, alice, { withoutExternalId: true });

    const res = await api.post<{ error: string }>(`/api/club/${club.slug}/reviews`, {
      body: { workId: work.id, score: 5 },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("This work is not on the reviews list");
  });

  it("refuses to score a child of a work whose media has none", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { externalId: "550" });

    const res = await api.post(`/api/club/${club.slug}/reviews`, {
      body: { workId: work.id, score: 5, childExternalId: "550:1:1" },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect((await scoresOf(club, work.id, alice)).body).toStrictEqual({});
  });

  it.each([
    ["a score above 10", 11],
    ["a negative score", -1],
  ])("returns 400 for %s", async (_label, score) => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    const res = await api.post(`/api/club/${club.slug}/reviews`, {
      body: { workId: work.id, score },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect((await scoresOf(club, work.id, alice)).body).toStrictEqual({});
  });

  it("returns 400 without a body", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.post(`/api/club/${club.slug}/reviews`, { as: alice });

    expect(res.statusCode).toBe(400);
  });

  it("returns 401 for a non-member", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { members: [alice] });
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    const res = await api.post(`/api/club/${club.slug}/reviews`, {
      body: { workId: work.id, score: 5 },
      as: bob,
    });

    expect(res.statusCode).toBe(401);
  });

  it("returns 404 for a work belonging to another club", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice);
    const otherClub = await createClub(bob);
    const work = await addReviewedWork(otherClub, bob, { withoutExternalId: true });

    const res = await api.post(`/api/club/${club.slug}/reviews`, {
      body: { workId: work.id, score: 1 },
      as: alice,
    });

    expect(res.statusCode).toBe(404);
    expect((await scoresOf(otherClub, work.id, bob)).body).toStrictEqual({});
  });
});

describe("PUT /api/club/:clubSlug/reviews/:reviewId", () => {
  it("updates the author's own score", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    await scoreWork(club, alice, work.id, 4);
    const reviewId = (await scoresOf(club, work.id, alice)).body[alice.userId].id;

    const res = await api.put(`/api/club/${club.slug}/reviews/${reviewId}`, {
      body: { score: 9 },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const scores = await scoresOf(club, work.id, alice);
    expect(scores.body[alice.userId].score).toBe(9);
  });

  it("refuses to update another member's score", async () => {
    const alice = await signIn("alice");
    const carol = await signIn("carol");
    const club = await createClub(alice, { members: [alice, carol] });
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    await scoreWork(club, carol, work.id, 4);
    const reviewId = (await scoresOf(club, work.id, alice)).body[carol.userId].id;

    const res = await api.put<{ error: string }>(`/api/club/${club.slug}/reviews/${reviewId}`, {
      body: { score: 1 },
      as: alice,
    });

    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe("You are not allowed to edit this review");
    const scores = await scoresOf(club, work.id, alice);
    expect(scores.body[carol.userId].score).toBe(4);
  });

  it("cannot reach a review belonging to another club", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const otherClub = await createClub(alice);
    const work = await addReviewedWork(otherClub, alice, { withoutExternalId: true });
    await scoreWork(otherClub, alice, work.id, 4);
    const reviewId = (await scoresOf(otherClub, work.id, alice)).body[alice.userId].id;

    const res = await api.put(`/api/club/${club.slug}/reviews/${reviewId}`, {
      body: { score: 1 },
      as: alice,
    });

    // The lookup is scoped to the club, so a review that belongs to another one
    // is indistinguishable from a review that does not exist.
    expect(res.statusCode).toBe(404);
    const scores = await scoresOf(otherClub, work.id, alice);
    expect(scores.body[alice.userId].score).toBe(4);
  });

  it("returns 400 without a body", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    await scoreWork(club, alice, work.id, 4);
    const reviewId = (await scoresOf(club, work.id, alice)).body[alice.userId].id;

    const res = await api.put(`/api/club/${club.slug}/reviews/${reviewId}`, { as: alice });

    expect(res.statusCode).toBe(400);
  });
});

describe("DELETE /api/club/:clubSlug/reviews/:reviewId", () => {
  const reviewIdOf = async (club: SeededClub, workId: string, as: TestSession) =>
    (await scoresOf(club, workId, as)).body[as.userId].id;

  const reviewedWorkIds = async (club: SeededClub) =>
    (await api.get<DetailedReviewListItem[]>(`/api/club/${club.slug}/list/reviews`)).body.map(
      (review) => review.id,
    );

  it("removes the caller's own score and leaves the other scores alone", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { members: [alice, bob] });
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    await scoreWork(club, alice, work.id, 9);
    await scoreWork(club, bob, work.id, 5);

    const res = await api.delete(
      `/api/club/${club.slug}/reviews/${await reviewIdOf(club, work.id, alice)}`,
      { as: alice },
    );

    expect(res.statusCode).toBe(200);
    const scores = await scoresOf(club, work.id, alice);
    expect(scores.body[alice.userId]).toBeUndefined();
    expect(scores.body[bob.userId].score).toBe(5);
    expect(scores.body.average.score).toBe(5);
  });

  it("keeps the work on the reviews list once its only score is removed", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    await scoreWork(club, alice, work.id, 7);

    await api.delete(`/api/club/${club.slug}/reviews/${await reviewIdOf(club, work.id, alice)}`, {
      as: alice,
    });

    expect((await scoresOf(club, work.id, alice)).body).toStrictEqual({});
    expect(await reviewedWorkIds(club)).toContain(work.id);
  });

  it("refuses to delete another member's score", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { members: [alice, bob] });
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    await scoreWork(club, alice, work.id, 9);

    const res = await api.delete(
      `/api/club/${club.slug}/reviews/${await reviewIdOf(club, work.id, alice)}`,
      { as: bob },
    );

    expect(res.statusCode).toBe(401);
    expect((await scoresOf(club, work.id, alice)).body[alice.userId].score).toBe(9);
  });

  it("returns 401 for a non-member", async () => {
    const alice = await signIn("alice");
    const carol = await signIn("carol");
    const club = await createClub(alice, { members: [alice] });
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    await scoreWork(club, alice, work.id, 9);

    const res = await api.delete(
      `/api/club/${club.slug}/reviews/${await reviewIdOf(club, work.id, alice)}`,
      { as: carol },
    );

    expect(res.statusCode).toBe(401);
  });

  it("cannot reach a review belonging to another club", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const otherClub = await createClub(alice);
    const work = await addReviewedWork(otherClub, alice, { withoutExternalId: true });
    await scoreWork(otherClub, alice, work.id, 9);

    const res = await api.delete(
      `/api/club/${club.slug}/reviews/${await reviewIdOf(otherClub, work.id, alice)}`,
      { as: alice },
    );

    expect(res.statusCode).toBe(404);
    expect((await scoresOf(otherClub, work.id, alice)).body[alice.userId].score).toBe(9);
  });

  it("returns 404 for a review id that does not exist", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.delete(`/api/club/${club.slug}/reviews/999999`, { as: alice });

    expect(res.statusCode).toBe(404);
  });
});

describe("GET /api/club/:clubSlug/reviews/:workId/scores", () => {
  it("returns one entry per member plus the average", async () => {
    const alice = await signIn("alice");
    const carol = await signIn("carol");
    const club = await createClub(alice, { members: [alice, carol] });
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    await scoreWork(club, alice, work.id, 7);
    await scoreWork(club, carol, work.id, 5);

    const res = await scoresOf(club, work.id, alice);

    expect(res.statusCode).toBe(200);
    expect(res.body[alice.userId].score).toBe(7);
    expect(res.body[carol.userId].score).toBe(5);
    expect(res.body.average.score).toBe(6);
  });

  it("returns an empty map before anyone has scored", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    const res = await scoresOf(club, work.id, alice);

    expect(res.body).toStrictEqual({});
  });
});

describe("GET /api/club/:clubSlug/reviews/cast", () => {
  it("returns the cast of every reviewed work, keyed by external id", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await addReviewedWork(club, alice, { externalId: "77" });

    const res = await api.get<Record<string, CastMember[]>>(`/api/club/${club.slug}/reviews/cast`);

    expect(res.statusCode).toBe(200);
    expect(res.body["77"]).toStrictEqual([
      { name: "Lead 77", character: "Hero 77", profilePath: "/lead-77.jpg" },
      { name: "Support 77", character: "Sidekick 77" },
    ]);
  });

  it("returns an empty object for a club with no reviews", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.get(`/api/club/${club.slug}/reviews/cast`);

    expect(res.body).toStrictEqual({});
  });
});

describe("comments on a reviewed work", () => {
  it("returns comments oldest first with their author's profile", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    await addComment(club, alice, work.id, "First");
    await addComment(club, alice, work.id, "Second", true);

    const res = await commentsOn(club, work.id, alice);

    expect(res.statusCode).toBe(200);
    expect(res.body.map((comment) => [comment.content, comment.spoiler])).toStrictEqual([
      ["First", false],
      ["Second", true],
    ]);
    expect(res.body[0].userName).toBe("Alice");
  });

  it("adds a comment", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    const res = await api.post(`/api/club/${club.slug}/reviews/${work.id}/comments`, {
      body: { content: "Loved the third act", spoiler: true },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const comments = await commentsOn(club, work.id, alice);
    expect(comments.body[0]).toMatchObject({
      content: "Loved the third act",
      spoiler: true,
      userId: alice.userId,
    });
  });

  it("defaults spoiler to false", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    await api.post(`/api/club/${club.slug}/reviews/${work.id}/comments`, {
      body: { content: "No spoilers here" },
      as: alice,
    });

    const comments = await commentsOn(club, work.id, alice);
    expect(comments.body[0].spoiler).toBe(false);
  });

  it("adds a comment that is only a GIF", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    const res = await api.post(`/api/club/${club.slug}/reviews/${work.id}/comments`, {
      body: { content: "", gifId: "xT9IgG50Fb7Mi0prBC" },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const comments = await commentsOn(club, work.id, alice);
    expect(comments.body[0]).toMatchObject({ content: "", gifId: "xT9IgG50Fb7Mi0prBC" });
  });

  it.each([
    ["empty content", { content: "" }],
    ["whitespace and no GIF", { content: "   " }],
    ["content over 2000 characters", { content: "x".repeat(2001) }],
    ["a GIF id that carries a path", { content: "", gifId: "../../evil.gif" }],
    ["no body", undefined],
  ])("returns 400 for %s", async (_label, body) => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    const res = await api.post(`/api/club/${club.slug}/reviews/${work.id}/comments`, {
      body,
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect((await commentsOn(club, work.id, alice)).body).toStrictEqual([]);
  });

  it("returns 404 when commenting on a work belonging to another club", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice);
    const otherClub = await createClub(bob);
    const work = await addReviewedWork(otherClub, bob, { withoutExternalId: true });

    const res = await api.post(`/api/club/${club.slug}/reviews/${work.id}/comments`, {
      body: { content: "Not my club" },
      as: alice,
    });

    expect(res.statusCode).toBe(404);
    expect((await commentsOn(club, work.id, alice)).body).toStrictEqual([]);
  });

  it("cannot edit or delete a comment through another club", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const otherClub = await createClub(alice);
    const work = await addReviewedWork(otherClub, alice, { withoutExternalId: true });
    await addComment(otherClub, alice, work.id, "Original");
    const [{ id }] = (await commentsOn(otherClub, work.id, alice)).body;
    const path = `/api/club/${club.slug}/reviews/${work.id}/comments/${id}`;

    const edited = await api.put(path, { body: { content: "Changed" }, as: alice });
    const deleted = await api.delete(path, { as: alice });

    expect([edited.statusCode, deleted.statusCode]).toStrictEqual([400, 400]);
    const comments = await commentsOn(otherClub, work.id, alice);
    expect(comments.body.map((comment) => comment.content)).toStrictEqual(["Original"]);
  });

  it("lets the author edit their comment", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    const commentId = await addComment(club, alice, work.id, "Typo");

    const res = await api.put(`/api/club/${club.slug}/reviews/${work.id}/comments/${commentId}`, {
      body: { content: "Fixed", spoiler: true },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const comments = await commentsOn(club, work.id, alice);
    expect(comments.body[0]).toMatchObject({ content: "Fixed", spoiler: true });
  });

  it("removes the GIF when an edit leaves it out", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    await api.post(`/api/club/${club.slug}/reviews/${work.id}/comments`, {
      body: { content: "Look", gifId: "xT9IgG50Fb7Mi0prBC" },
      as: alice,
    });
    const [added] = (await commentsOn(club, work.id, alice)).body;

    const res = await api.put(`/api/club/${club.slug}/reviews/${work.id}/comments/${added.id}`, {
      body: { content: "Look" },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const [edited] = (await commentsOn(club, work.id, alice)).body;
    expect(edited.content).toBe("Look");
    expect(edited.gifId).toBeUndefined();
  });

  it("returns 401 when editing someone else's comment", async () => {
    const alice = await signIn("alice");
    const carol = await signIn("carol");
    const club = await createClub(alice, { members: [alice, carol] });
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    const commentId = await addComment(club, carol, work.id, "Carol's take");

    const res = await api.put<{ error: string }>(
      `/api/club/${club.slug}/reviews/${work.id}/comments/${commentId}`,
      { body: { content: "Hijacked" }, as: alice },
    );

    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe("You can only edit your own comments");
    const comments = await commentsOn(club, work.id, alice);
    expect(comments.body[0].content).toBe("Carol's take");
  });

  it("returns 400 when editing a comment that does not exist", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    const res = await api.put(`/api/club/${club.slug}/reviews/${work.id}/comments/999999`, {
      body: { content: "Ghost" },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
  });

  it("lets the author delete their comment", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    const commentId = await addComment(club, alice, work.id, "Delete me");

    const res = await api.delete(
      `/api/club/${club.slug}/reviews/${work.id}/comments/${commentId}`,
      { as: alice },
    );

    expect(res.statusCode).toBe(200);
    expect((await commentsOn(club, work.id, alice)).body).toStrictEqual([]);
  });

  it("returns 401 when deleting someone else's comment", async () => {
    const alice = await signIn("alice");
    const carol = await signIn("carol");
    const club = await createClub(alice, { members: [alice, carol] });
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    const commentId = await addComment(club, carol, work.id, "Carol's take");

    const res = await api.delete<{ error: string }>(
      `/api/club/${club.slug}/reviews/${work.id}/comments/${commentId}`,
      { as: alice },
    );

    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe("You can only delete your own comments");
    expect((await commentsOn(club, work.id, alice)).body).toHaveLength(1);
  });

  it("returns 400 when deleting a comment that does not exist", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    const res = await api.delete(`/api/club/${club.slug}/reviews/${work.id}/comments/999999`, {
      as: alice,
    });

    expect(res.statusCode).toBe(400);
  });

  it("returns 401 for a non-member reading comments", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { members: [alice] });
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    const res = await api.get(`/api/club/${club.slug}/reviews/${work.id}/comments`, { as: bob });

    expect(res.statusCode).toBe(401);
  });
});

describe("POST /api/club/:clubSlug/reviews/:workId/discussion-questions", () => {
  it("returns the questions Gemini generated for the work", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, {
      title: "The Lord of the Rings",
      externalId: "120",
    });

    // Asks about the work the prompt names, so the answer shows what was asked.
    server.use(
      http.post("https://generativelanguage.googleapis.com/*", async ({ request }) => {
        const prompt = await request.text();
        const named = /The Lord of the Rings \(\d{4}\)/u.exec(prompt)?.[0] ?? "an unnamed work";
        return HttpResponse.json(geminiJsonResponse({ questions: [`Why did ${named} end so?`] }));
      }),
    );

    const res = await api.post<{ questions: string[] }>(
      `/api/club/${club.slug}/reviews/${work.id}/discussion-questions`,
      { as: alice },
    );

    expect(res.statusCode).toBe(200);
    // The prompt is built server-side from the stored work and the release year
    // in its cached TMDB details, so a client cannot poison it.
    expect(res.body.questions).toStrictEqual(["Why did The Lord of the Rings (2001) end so?"]);
  });

  it("returns 400 for a work that is not in the club", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.post<{ error: string }>(
      `/api/club/${club.slug}/reviews/999999/discussion-questions`,
      { as: alice },
    );

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("Work not found");
  });

  it("returns 500 when Gemini returns a payload the schema rejects", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    server.use(
      http.post("https://generativelanguage.googleapis.com/*", () =>
        HttpResponse.json(geminiJsonResponse({ questions: [42] })),
      ),
    );

    const res = await api.post(`/api/club/${club.slug}/reviews/${work.id}/discussion-questions`, {
      as: alice,
    });

    expect(res.statusCode).toBe(500);
  });
});

describe("POST /api/club/:clubSlug/reviews/:workId/fun-facts", () => {
  it("returns the facts Gemini generated for the work", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, {
      title: "The Lord of the Rings",
      externalId: "120",
    });
    const facts: FunFact[] = [
      { kind: "trivia", text: "Viggo Mortensen broke two toes kicking a helmet." },
      { kind: "revealed", text: "Tolkien wrote that the eagles were not a taxi service." },
    ];
    server.use(
      http.post("https://generativelanguage.googleapis.com/*", () =>
        HttpResponse.json(geminiJsonResponse({ facts })),
      ),
    );

    const res = await api.post<FunFactsResponse>(
      `/api/club/${club.slug}/reviews/${work.id}/fun-facts`,
      { as: alice },
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.facts).toStrictEqual(facts);
  });

  it("returns 400 for a work that is not in the club", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.post<{ error: string }>(
      `/api/club/${club.slug}/reviews/999999/fun-facts`,
      { as: alice },
    );

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("Work not found");
  });

  it("returns 500 when Gemini labels a fact with a kind the schema rejects", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });
    server.use(
      http.post("https://generativelanguage.googleapis.com/*", () =>
        HttpResponse.json(geminiJsonResponse({ facts: [{ kind: "rumour", text: "Maybe" }] })),
      ),
    );

    const res = await api.post(`/api/club/${club.slug}/reviews/${work.id}/fun-facts`, {
      as: alice,
    });

    expect(res.statusCode).toBe(500);
  });
});

describe("GET /api/club/:clubSlug/reviews/:workId/shared", () => {
  it("returns the work, its scores, members and comments without a session", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice, { name: "Shared Club" });
    const work = await addReviewedWork(club, alice, {
      title: "Reservoir Dogs",
      externalId: "500",
      imageUrl: "/dogs.jpg",
    });
    await scoreWork(club, alice, work.id, 9);
    await addComment(club, alice, work.id, "A classic");

    const res = await api.get<SharedReviewResponse>(
      `/api/club/${club.slug}/reviews/${work.id}/shared`,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.clubName).toBe("Shared Club");
    expect(res.body.work).toMatchObject({
      id: work.id,
      title: "Reservoir Dogs",
      type: WorkType.MOVIE,
      imageUrl: "/dogs.jpg",
      externalId: "500",
    });
    // The shared payload carries the full metadata, cast included.
    expect(res.body.work.externalData).toMatchObject({ kind: "movie" });
    expect(res.body.members.map((member) => member.name)).toStrictEqual(["Alice"]);
    expect(res.body.comments.map((comment) => comment.content)).toStrictEqual(["A classic"]);
    expect(res.body.reviews.map((review) => review.score)).toStrictEqual([9]);
  });

  it("does not expose member email addresses to an anonymous viewer", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice);

    const res = await api.get<SharedReviewResponse>(
      `/api/club/${club.slug}/reviews/${work.id}/shared`,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.members).toHaveLength(1);
    expect(res.body.members[0]).not.toHaveProperty("email");
  });

  it("returns no reviews for a work nobody has scored", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice);

    const res = await api.get<SharedReviewResponse>(
      `/api/club/${club.slug}/reviews/${work.id}/shared`,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.reviews).toStrictEqual([]);
  });

  it("omits external metadata for a work with no external id", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addReviewedWork(club, alice, { withoutExternalId: true });

    const res = await api.get<SharedReviewResponse>(
      `/api/club/${club.slug}/reviews/${work.id}/shared`,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.work.externalData).toBeUndefined();
    expect(res.body.work.externalId).toBeUndefined();
  });

  it("returns 400 for an unknown work", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.get<{ error: string }>(`/api/club/${club.slug}/reviews/999999/shared`);

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("Work not found");
  });

  it("returns 400 for a work belonging to another club", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const otherClub = await createClub(alice);
    const work = await addReviewedWork(otherClub, alice, { withoutExternalId: true });

    const res = await api.get<{ error: string }>(
      `/api/club/${club.slug}/reviews/${work.id}/shared`,
    );

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("Work not found");
  });
});
