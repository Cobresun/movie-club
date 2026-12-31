import { stepFrom } from "../../../../lib/awards";
import { ensure, isDefined } from "../../../../lib/checks/checks";
import { type AwardsStep, type ClubAwards } from "../../../../lib/types/awards";
import { type ClubPreview, type Member } from "../../../../lib/types/club";
import { ClubType, WorkType } from "../../../../lib/types/generated/db";
import { type ClubListSummary, type DetailedWorkListItem } from "../../../../lib/types/lists";
import { handler as clubHandler } from "../../club/index";
import { handler as memberAvatarHandler } from "../../member-avatar";
import { db } from "../../utils/database";
import { type TestSession } from "./auth";
import { makeEvent, requester } from "./http";

/**
 * Arrange-phase seeding for the integration suite.
 *
 * Everything here drives the same endpoints a client uses, so a fixture cannot
 * describe a state the app is incapable of producing, and a bug in the write
 * path shows up as a failing test rather than as a fixture quietly papering
 * over it.
 *
 * The one exception is `expireInvite()`, at the bottom: no endpoint can expire
 * an invite.
 */

const api = requester(clubHandler);
const avatarApi = requester(memberAvatarHandler);

let counter = 0;
const unique = () => `${Date.now().toString(36)}-${(counter += 1)}`;

/** Throw with the response body when a fixture's own request fails. */
function assertOk(what: string, response: { statusCode: number; raw?: string }) {
  if (response.statusCode >= 400) {
    throw new Error(`${what} failed: ${response.statusCode} ${response.raw ?? ""}`);
  }
}

export interface SeededClub {
  id: string;
  slug: string;
  name: string;
  type: ClubType;
  /** The club's single user-facing list ("Watch List", "Reading List", "Backlog"). */
  listId: string;
  /** The `reviews` system list. */
  reviewsListId: string;
}

/**
 * Create a club through `POST /api/club`, so it is born with exactly the lists
 * and settings a real club gets.
 *
 * `owner` is the session that creates it. By default the owner is also its
 * first member (and therefore its admin); pass `members` to change that — an
 * empty array leaves the club with no members at all.
 */
export async function createClub(
  owner: TestSession,
  options: {
    name?: string;
    type?: ClubType;
    members?: TestSession[];
    features?: { awards?: boolean };
    /** A diary: its only member is the owner, taken from the session. */
    personal?: boolean;
  } = {},
): Promise<SeededClub> {
  const name = options.name ?? `Test Club ${unique()}`;
  const personal = options.personal ?? false;
  const members = options.members ?? [owner];
  // The settings write is member-only. A club seeded with no members still
  // needs its features set, so the owner is created as its member for the
  // write and leaves again.
  const seededWithoutMembers = members.length === 0;
  const initialMembers = seededWithoutMembers ? [owner] : members;

  const created = await api.post<{ clubId: string; slug: string }>("/api/club", {
    body: {
      name,
      type: options.type ?? ClubType.MOVIE,
      members: personal ? [] : initialMembers.map((member) => member.email),
      personal,
    },
    as: owner,
  });
  assertOk(`Creating club "${name}"`, created);

  const slug = created.body.slug;
  const lists = await api.get<ClubListSummary[]>(`/api/club/${slug}/list`);
  assertOk(`Reading lists for "${slug}"`, lists);
  const preview = await api.get<ClubPreview>(`/api/club/${slug}`);
  assertOk(`Reading the preview of "${slug}"`, preview);

  if (options.features) {
    const updated = await api.post(`/api/club/${slug}/settings`, {
      body: { features: options.features },
      as: initialMembers[0],
    });
    assertOk(`Enabling features on "${slug}"`, updated);
  }

  if (seededWithoutMembers) await leaveClub({ slug }, owner);

  return {
    id: created.body.clubId,
    slug,
    name,
    type: options.type ?? ClubType.MOVIE,
    listId: lists.body[0].id,
    reviewsListId: ensure(preview.body.reviewsListId, `"${slug}" has no reviews list`),
  };
}

/** Join a club as `session` through an invite that `inviter`, a member, hands out. */
export async function joinClub(club: SeededClub, session: TestSession, inviter: TestSession) {
  const token = await createInvite(club, inviter);
  const joined = await api.post("/api/club/join", { body: { token }, as: session });
  assertOk(`${session.email} joining "${club.slug}"`, joined);
}

export async function leaveClub(club: { slug: string }, session: TestSession) {
  const left = await api.delete(`/api/club/${club.slug}/members/self`, { as: session });
  assertOk(`${session.email} leaving "${club.slug}"`, left);
}

/** The profile a club sees for `session`, which is how a client observes it. */
export async function profileIn(club: { slug: string }, session: TestSession) {
  const members = await api.get<Member[]>(`/api/club/${club.slug}/members`);
  return members.body.find((member) => member.id === session.userId);
}

/** A minimal multipart/form-data body carrying one file field, or a text field instead. */
export function multipartAvatar(fields: { file?: string; note?: string } = { file: "avatar.png" }) {
  const boundary = "----movieclubtestboundary";
  const parts = [`--${boundary}`];
  if (isDefined(fields.file)) {
    parts.push(
      `Content-Disposition: form-data; name="file"; filename="${fields.file}"`,
      "Content-Type: image/png",
      "",
      "pretend-png-bytes",
    );
  } else {
    parts.push('Content-Disposition: form-data; name="note"', "", fields.note ?? "hi");
  }
  parts.push(`--${boundary}--`, "");

  return { boundary, body: parts.join("\r\n") };
}

/** Upload an avatar as `session`. The response is returned unchecked. */
export function uploadAvatar(session: TestSession, fields?: Parameters<typeof multipartAvatar>[0]) {
  const { boundary, body } = multipartAvatar(fields);
  return avatarApi.send(
    makeEvent({
      path: "/api/member/avatar",
      httpMethod: "POST",
      body,
      as: session,
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    }),
  );
}

/** Add a list beyond the club's default one. */
export async function createList(club: SeededClub, session: TestSession, title: string) {
  const created = await api.post<ClubListSummary>(`/api/club/${club.slug}/list`, {
    body: { title },
    as: session,
  });
  assertOk(`Creating list "${title}"`, created);
  return created.body.id;
}

export interface SeededWork {
  id: string;
  title: string;
  externalId: string | undefined;
  type: WorkType;
  /** The list the work was added to. */
  listId: string;
}

/**
 * Add a work to a list. The endpoint answers with no body, so the work is read
 * back off the list — which also proves the add landed.
 */
export async function addWork(
  club: SeededClub,
  session: TestSession,
  options: {
    listId?: string;
    title?: string;
    type?: WorkType;
    externalId?: string;
    /** Adds a work with no external id, so it carries no metadata. */
    withoutExternalId?: boolean;
    imageUrl?: string;
    addedDate?: Date;
  } = {},
): Promise<SeededWork> {
  const listId = options.listId ?? club.listId;
  const type = options.type ?? WorkType.MOVIE;
  const externalId =
    options.withoutExternalId === true
      ? undefined
      : (options.externalId ?? String(1000 + (counter += 1)));
  const title = options.title ?? `Work ${externalId ?? unique()}`;

  const added = await api.post(`/api/club/${club.slug}/list/${listId}/items`, {
    body: {
      type,
      title,
      ...(isDefined(externalId) ? { externalId } : {}),
      ...(isDefined(options.imageUrl) ? { imageUrl: options.imageUrl } : {}),
    },
    as: session,
  });
  assertOk(`Adding "${title}" to list ${listId}`, added);

  const items = await api.get<DetailedWorkListItem[]>(`/api/club/${club.slug}/list/${listId}`);
  assertOk(`Reading list ${listId}`, items);
  const item = items.body.findLast((candidate) => candidate.title === title);
  if (!item) {
    throw new Error(`Added "${title}" to list ${listId} but it is not on the list`);
  }

  if (options.addedDate) {
    await setAddedDate(club, session, listId, item.id, options.addedDate);
  }

  return { id: item.id, title, externalId, type, listId };
}

export async function setAddedDate(
  club: SeededClub,
  session: TestSession,
  listId: string,
  workId: string,
  addedDate: Date,
) {
  const updated = await api.put(
    `/api/club/${club.slug}/list/${listId}/items/${workId}/added-date`,
    { body: { addedDate: addedDate.toISOString() }, as: session },
  );
  assertOk(`Setting the added date of work ${workId}`, updated);
}

/** A work on the club's `reviews` list — the precondition for scoring it. */
export function addReviewedWork(
  club: SeededClub,
  session: TestSession,
  options: Parameters<typeof addWork>[2] = {},
): Promise<SeededWork> {
  return addWork(club, session, { ...options, listId: club.reviewsListId });
}

export async function scoreWork(
  club: SeededClub,
  session: TestSession,
  workId: string,
  score: number,
) {
  const scored = await api.post(`/api/club/${club.slug}/reviews`, {
    body: { workId, score },
    as: session,
  });
  assertOk(`${session.email} scoring work ${workId}`, scored);
}

export async function addComment(
  club: SeededClub,
  session: TestSession,
  workId: string,
  content: string,
  spoiler = false,
) {
  const added = await api.post(`/api/club/${club.slug}/reviews/${workId}/comments`, {
    body: { content, spoiler },
    as: session,
  });
  assertOk(`${session.email} commenting on work ${workId}`, added);

  const comments = await api.get<{ id: string; content: string }[]>(
    `/api/club/${club.slug}/reviews/${workId}/comments`,
    { as: session },
  );
  const comment = comments.body.findLast((candidate) => candidate.content === content);
  if (!comment) {
    throw new Error(`Added a comment to work ${workId} but it is not on the work`);
  }
  return comment.id;
}

export async function setNextWork(club: SeededClub, session: TestSession, workId: string) {
  const set = await api.put(`/api/club/${club.slug}/nextWork`, { body: { workId }, as: session });
  assertOk(`Setting the next work of "${club.slug}"`, set);
}

export async function createInvite(club: SeededClub, session: TestSession) {
  const created = await api.post<{ token: string }>(`/api/club/${club.slug}/invite`, {
    as: session,
  });
  assertOk(`Creating an invite for "${club.slug}"`, created);
  return created.body.token;
}

/** Put a movie on the reviews list as though it was reviewed during `year`. */
export function reviewMovieIn(club: SeededClub, session: TestSession, year: number) {
  return addReviewedWork(club, session, { addedDate: new Date(Date.UTC(year, 5, 15)) });
}

/**
 * Open an awards year through `POST /awards`; it starts on the categories step.
 * A club can only open a year it reviewed a movie in, so one is reviewed first.
 */
export async function createAwardsYear(
  club: SeededClub,
  session: TestSession,
  year: number,
  categories: string[] = [],
) {
  await reviewMovieIn(club, session, year);
  const created = await api.post(`/api/club/${club.slug}/awards`, {
    body: { year, categories },
    as: session,
  });
  assertOk(`Opening ${year} awards for "${club.slug}"`, created);
}

/**
 * Walk an awards year to `step`, one phase at a time. Moving forward needs
 * every member to have done their part, so arrange nominations and ballots
 * before calling this.
 */
export async function setAwardsStep(
  club: SeededClub,
  session: TestSession,
  year: number,
  step: AwardsStep,
) {
  const current = await api.get<ClubAwards>(`/api/club/${club.slug}/awards/${year}`);
  assertOk(`Reading ${year} awards for "${club.slug}"`, current);

  const direction = step > current.body.step ? 1 : -1;
  for (let next = current.body.step; next !== step;) {
    next = ensure(stepFrom(next, direction), `No awards step past ${next}`);
    const moved = await api.put(`/api/club/${club.slug}/awards/${year}/step`, {
      body: { step: next },
      as: session,
    });
    assertOk(`Moving ${year} awards to step ${next}`, moved);
  }
}

export async function nominate(
  club: SeededClub,
  session: TestSession,
  year: number,
  awardTitle: string,
  movieId: number,
) {
  const nominated = await api.post(`/api/club/${club.slug}/awards/${year}/nomination`, {
    body: { awardTitle, movieId },
    as: session,
  });
  assertOk(`${session.email} nominating ${movieId} for "${awardTitle}"`, nominated);
}

export async function rankAward(
  club: SeededClub,
  session: TestSession,
  year: number,
  awardTitle: string,
  movies: number[],
) {
  const ranked = await api.post(`/api/club/${club.slug}/awards/${year}/ranking`, {
    body: { awardTitle, movies },
    as: session,
  });
  assertOk(`${session.email} ranking "${awardTitle}"`, ranked);
}

/**
 * Backdate an invite so it is already expired.
 *
 * `POST /invite` always issues a 24-hour token and nothing can shorten it, so
 * the expiry branches are unreachable through the API. Direct write, kept to
 * this one column.
 */
export async function expireInvite(token: string) {
  await db
    .updateTable("club_invite")
    .set({ expires_at: new Date(Date.now() - 60_000) })
    .where("token", "=", token)
    .execute();
}
