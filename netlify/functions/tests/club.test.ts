/**
 * Integration tests for `netlify/functions/club/index.ts`.
 *
 * Every layer below the HTTP boundary is real: the router, `validClubSlug`,
 * BetterAuth's `loggedIn` / `secured`, the repositories and CockroachDB. Only
 * TMDB is faked, and that at the network level (MSW).
 */

import { type ClubPreview, DEFAULT_CLUB_SETTINGS, type Member } from "../../../lib/types/club";
import { ClubType, WorkType } from "../../../lib/types/generated/db";
import { type ClubListSummary, type NextWorkResponse } from "../../../lib/types/lists";
import { type DetailedMovieData } from "../../../lib/types/movie";
import { handler } from "../club/index";
import { signIn } from "./helpers/auth";
import { addWork, createClub, createList, setNextWork } from "./helpers/factories";
import { requester } from "./helpers/http";
import { failOnRequest, TMDB } from "./setup/externalApis";

const api = requester(handler);

describe("GET /api/club/:clubSlug", () => {
  it("returns the club preview", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice, { name: "Film Buffs" });

    const res = await api.get<ClubPreview>(`/api/club/${club.slug}`);

    expect(res.statusCode).toBe(200);
    expect(res.body).toStrictEqual({
      clubId: club.id,
      clubName: "Film Buffs",
      slug: club.slug,
      type: ClubType.MOVIE,
      personal: false,
      reviewsListId: club.reviewsListId,
      settings: DEFAULT_CLUB_SETTINGS,
    });
  });

  it("reports the club type for a book club", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice, { type: ClubType.BOOK });

    const res = await api.get<ClubPreview>(`/api/club/${club.slug}`);

    expect(res.body.type).toBe(ClubType.BOOK);
  });

  it("reports the club type for a TV club", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice, { type: ClubType.TV });

    const res = await api.get<ClubPreview>(`/api/club/${club.slug}`);

    expect(res.body.type).toBe(ClubType.TV);
  });

  it("returns 404 for an unknown slug", async () => {
    const res = await api.get("/api/club/nobody-here");

    expect(res.statusCode).toBe(404);
  });

  it("returns 405 for a method the route does not define", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.post(`/api/club/${club.slug}`);

    expect(res.statusCode).toBe(405);
  });
});

describe("POST /api/club", () => {
  it("creates a club reachable at a slug derived from its name", async () => {
    const alice = await signIn("alice");

    const res = await api.post<{ clubId: string; slug: string }>("/api/club", {
      body: { name: "The Late Night Crew", type: ClubType.MOVIE, members: [alice.email] },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.slug).toBe("the-late-night-crew");

    const club = await api.get<ClubPreview>("/api/club/the-late-night-crew");
    expect(club.body).toMatchObject({
      clubId: res.body.clubId,
      clubName: "The Late Night Crew",
      type: ClubType.MOVIE,
    });
    // Left unset on creation so a brand-new club can still change its URL.
    expect(club.body.slugUpdatedAt).toBeUndefined();
  });

  it("gives the new club one user list and a reviews list it keeps hidden", async () => {
    const alice = await signIn("alice");

    const res = await api.post<{ slug: string }>("/api/club", {
      body: { name: "List Club", type: ClubType.MOVIE, members: [alice.email] },
      as: alice,
    });

    const lists = await api.get<ClubListSummary[]>(`/api/club/${res.body.slug}/list`);
    expect(lists.body).toStrictEqual([{ id: lists.body[0].id, title: "Watch List", itemCount: 0 }]);
    expect(lists.body[0].id).toBeTypeOf("string");

    const club = await api.get<ClubPreview>(`/api/club/${res.body.slug}`);
    expect(club.body.reviewsListId).toBeTypeOf("string");
    expect(club.body.reviewsListId).not.toBe(lists.body[0].id);
  });

  it("names the default list for the club's media type", async () => {
    const alice = await signIn("alice");

    const res = await api.post<{ slug: string }>("/api/club", {
      body: { name: "Book Club", members: [alice.email], type: ClubType.BOOK },
      as: alice,
    });

    const lists = await api.get<ClubListSummary[]>(`/api/club/${res.body.slug}/list`);
    expect(lists.body[0].title).toBe("Reading List");
  });

  it("seeds default settings with every feature off", async () => {
    const alice = await signIn("alice");

    const res = await api.post<{ slug: string }>("/api/club", {
      body: { name: "Settings Club", type: ClubType.MOVIE, members: [alice.email] },
      as: alice,
    });

    const club = await api.get<ClubPreview>(`/api/club/${res.body.slug}`);
    expect(club.body.settings).toStrictEqual(DEFAULT_CLUB_SETTINGS);
  });

  it("adds the listed members, making the first one an admin", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");

    const res = await api.post<{ slug: string }>("/api/club", {
      body: { name: "Crew", type: ClubType.MOVIE, members: [alice.email, bob.email] },
      as: alice,
    });

    const members = await api.get<Member[]>(`/api/club/${res.body.slug}/members`);
    expect(members.body).toHaveLength(2);
    expect(members.body).toContainEqual(
      expect.objectContaining({ id: alice.userId, name: "Alice", role: "admin" }),
    );
    expect(members.body).toContainEqual(
      expect.objectContaining({ id: bob.userId, name: "Bob", role: "member" }),
    );
  });

  it("appends a suffix when the derived slug is taken", async () => {
    const alice = await signIn("alice");
    await createClub(alice, { name: "Duplicate" });

    const res = await api.post<{ slug: string }>("/api/club", {
      body: { name: "Duplicate", type: ClubType.MOVIE, members: [alice.email] },
      as: alice,
    });

    expect(res.body.slug).toMatch(/^duplicate-[0-9a-f]{6}$/);
    expect((await api.get(`/api/club/${res.body.slug}`)).statusCode).toBe(200);
  });

  it("creates no club when a member email is unknown", async () => {
    const alice = await signIn("alice");

    const res = await api.post("/api/club", {
      body: {
        name: "Ghost Club",
        type: ClubType.MOVIE,
        members: [alice.email, "nobody@movie.club"],
      },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect((await api.get("/api/club/ghost-club")).statusCode).toBe(404);
  });

  it("trims the name", async () => {
    const alice = await signIn("alice");

    const res = await api.post<{ slug: string }>("/api/club", {
      body: { name: "  Night Owls  ", type: ClubType.MOVIE, members: [alice.email] },
      as: alice,
    });

    const club = await api.get<ClubPreview>(`/api/club/${res.body.slug}`);
    expect(club.body.clubName).toBe("Night Owls");
  });

  it.each([
    ["an empty name", { name: "", type: ClubType.MOVIE, members: [] }],
    ["a name that is only whitespace", { name: "   ", type: ClubType.MOVIE, members: [] }],
    ["a name over 100 characters", { name: "x".repeat(101), type: ClubType.MOVIE, members: [] }],
    ["no club type", { name: "Typeless", members: [] }],
  ])("returns 400 for %s", async (_label, body) => {
    const alice = await signIn("alice");

    const res = await api.post("/api/club", { body, as: alice });

    expect(res.statusCode).toBe(400);
  });

  it("returns 401 when the request has no session", async () => {
    const res = await api.post("/api/club", {
      body: { name: "Anon Club", type: ClubType.MOVIE, members: [] },
    });

    expect(res.statusCode).toBe(401);
  });

  it("returns 401 when the session cookie is not a real session", async () => {
    const res = await api.post("/api/club", {
      body: { name: "Forged", type: ClubType.MOVIE, members: [] },
      headers: { cookie: "better-auth.session_token=not-a-real-token" },
    });

    expect(res.statusCode).toBe(401);
  });

  it("returns 400 without a body", async () => {
    const alice = await signIn("alice");

    const res = await api.post("/api/club", { as: alice });

    expect(res.statusCode).toBe(400);
  });

  it("returns 400 when the body does not match the schema", async () => {
    const alice = await signIn("alice");

    const res = await api.post("/api/club", { body: { invalid: "data" }, as: alice });

    expect(res.statusCode).toBe(400);
  });
});

describe("PUT /api/club/:clubSlug/name", () => {
  it("renames the club", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice, { name: "Old Name" });

    const res = await api.put(`/api/club/${club.slug}/name`, {
      body: { name: "New Name" },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const after = await api.get<ClubPreview>(`/api/club/${club.slug}`);
    expect(after.body.clubName).toBe("New Name");
  });

  it("returns 401 for a signed-in user who is not a member", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { name: "Members Only", members: [alice] });

    const res = await api.put(`/api/club/${club.slug}/name`, { body: { name: "Hi" }, as: bob });

    expect(res.statusCode).toBe(401);
    const after = await api.get<ClubPreview>(`/api/club/${club.slug}`);
    expect(after.body.clubName).toBe("Members Only");
  });

  it("returns 400 for an empty name", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.put(`/api/club/${club.slug}/name`, { body: { name: "" }, as: alice });

    expect(res.statusCode).toBe(400);
  });

  it("returns 400 without a body", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.put(`/api/club/${club.slug}/name`, { as: alice });

    expect(res.statusCode).toBe(400);
  });
});

describe("PUT /api/club/:clubSlug/slug", () => {
  it("moves the club to the new url and records when it changed", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.put<{ slug: string }>(`/api/club/${club.slug}/slug`, {
      body: { slug: "new-slug" },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.slug).toBe("new-slug");

    const moved = await api.get<ClubPreview>("/api/club/new-slug");
    expect(moved.statusCode).toBe(200);
    expect(moved.body.slugUpdatedAt).toStrictEqual(expect.any(String));
    expect((await api.get(`/api/club/${club.slug}`)).statusCode).toBe(404);
  });

  it("returns 400 when another club already uses the slug", async () => {
    const alice = await signIn("alice");
    await createClub(alice, { name: "Taken Slug" });
    const club = await createClub(alice);

    const res = await api.put<{ error: string }>(`/api/club/${club.slug}/slug`, {
      body: { slug: "taken-slug" },
      as: alice,
    });

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("This url is already in use by another club");
  });

  it("allows a club to re-save its own slug", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.put(`/api/club/${club.slug}/slug`, {
      body: { slug: club.slug },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
  });

  it.each([
    ["uppercase and spaces", "INVALID SLUG"],
    ["a leading hyphen", "-leading"],
    ["fewer than three characters", "ab"],
    ["a reserved word", "settings"],
  ])("returns 400 for a slug with %s", async (_label, slug) => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.put(`/api/club/${club.slug}/slug`, { body: { slug }, as: alice });

    expect(res.statusCode).toBe(400);
  });

  it("returns 401 for a non-member", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { members: [alice] });

    const res = await api.put(`/api/club/${club.slug}/slug`, { body: { slug: "mine" }, as: bob });

    expect(res.statusCode).toBe(401);
  });
});

describe("/api/club/:clubSlug/nextWork", () => {
  it("returns the club's next work", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addWork(club, alice, { title: "Up Next" });
    await setNextWork(club, alice, work.id);

    const res = await api.get<NextWorkResponse>(`/api/club/${club.slug}/nextWork`);

    expect(res.statusCode).toBe(200);
    expect(res.body.workId).toBe(work.id);
    expect(res.body.work).toMatchObject({
      id: work.id,
      title: "Up Next",
      sourceListId: club.listId,
      sourceListTitle: "Watch List",
    });
  });

  it("names the topmost list when the next work is on several", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const someday = await createList(club, alice, "Someday");
    const work = await addWork(club, alice, { listId: someday, externalId: "603" });
    await addWork(club, alice, { externalId: "603" });
    await setNextWork(club, alice, work.id);

    const res = await api.get<NextWorkResponse>(`/api/club/${club.slug}/nextWork`);

    expect(res.body.work?.sourceListTitle).toBe("Watch List");
  });

  it("carries no work once the next work has left the club's lists", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addWork(club, alice);
    await setNextWork(club, alice, work.id);
    const moved = await api.post(
      `/api/club/${club.slug}/list/${club.listId}/items/${work.id}/move`,
      {
        body: { destinationListId: club.reviewsListId },
        as: alice,
      },
    );
    expect(moved.statusCode).toBe(200);

    const res = await api.get<NextWorkResponse>(`/api/club/${club.slug}/nextWork`);

    expect(res.body.workId).toBe(work.id);
    expect(res.body.work).toBeUndefined();
  });

  it("returns an empty payload when nothing is queued", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.get<NextWorkResponse>(`/api/club/${club.slug}/nextWork`);

    expect(res.statusCode).toBe(200);
    expect(res.body).toStrictEqual({});
  });

  it("replaces the previous next work rather than adding a second one", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const first = await addWork(club, alice);
    const second = await addWork(club, alice);
    await setNextWork(club, alice, first.id);

    const res = await api.put(`/api/club/${club.slug}/nextWork`, {
      body: { workId: second.id },
      as: alice,
    });

    expect(res.statusCode).toBe(200);
    const after = await api.get<NextWorkResponse>(`/api/club/${club.slug}/nextWork`);
    expect(after.body.workId).toBe(second.id);
  });

  it("returns 404 for a work belonging to another club", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice);
    const otherClub = await createClub(bob);
    const work = await addWork(otherClub, bob);

    const res = await api.put(`/api/club/${club.slug}/nextWork`, {
      body: { workId: work.id },
      as: alice,
    });

    expect(res.statusCode).toBe(404);
    const after = await api.get<NextWorkResponse>(`/api/club/${club.slug}/nextWork`);
    expect(after.body.workId).toBeUndefined();
  });

  it("clears the next work", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addWork(club, alice);
    await setNextWork(club, alice, work.id);

    const res = await api.delete(`/api/club/${club.slug}/nextWork`, { as: alice });

    expect(res.statusCode).toBe(200);
    const after = await api.get<NextWorkResponse>(`/api/club/${club.slug}/nextWork`);
    expect(after.body.workId).toBeUndefined();
  });

  it("returns 401 when a non-member sets the next work", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");
    const club = await createClub(alice, { members: [alice] });
    const work = await addWork(club, alice);

    const res = await api.put(`/api/club/${club.slug}/nextWork`, {
      body: { workId: work.id },
      as: bob,
    });

    expect(res.statusCode).toBe(401);
  });

  it("returns 400 without a body", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await api.put(`/api/club/${club.slug}/nextWork`, { as: alice });

    expect(res.statusCode).toBe(400);
  });
});

describe("GET /api/club/:clubSlug/work/:workId/details", () => {
  it("returns the work's cached metadata including its full cast", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addWork(club, alice, { title: "Fight Club", externalId: "550" });

    // Adding the work cached the details, so serving them must not need TMDB.
    failOnRequest("get", `${TMDB}/movie/550`);

    const res = await api.get<DetailedMovieData>(`/api/club/${club.slug}/work/${work.id}/details`);

    expect(res.statusCode).toBe(200);
    expect(res.body.kind).toBe("movie");
    expect(res.body.overview).toBe("Overview for movie 550");
    expect(res.body.directors).toStrictEqual([
      { name: "Director 550", profilePath: "/director-550.jpg" },
    ]);
    expect(res.body.actors).toStrictEqual([
      { name: "Lead 550", character: "Hero 550", profilePath: "/lead-550.jpg" },
      { name: "Support 550", character: "Sidekick 550" },
    ]);
  });

  it("returns null for a work with no external id", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const work = await addWork(club, alice, { withoutExternalId: true });

    const res = await api.get(`/api/club/${club.slug}/work/${work.id}/details`);

    expect(res.statusCode).toBe(200);
    expect(res.body).toBeNull();
  });

  it("returns 404 for a work belonging to another club", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const otherClub = await createClub(alice);
    const work = await addWork(otherClub, alice, { type: WorkType.MOVIE });

    const res = await api.get(`/api/club/${club.slug}/work/${work.id}/details`);

    expect(res.statusCode).toBe(404);
  });
});
