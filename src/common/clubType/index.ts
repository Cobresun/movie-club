import { albumClubConfig } from "./album";
import { bookClubConfig } from "./book";
import { movieClubConfig } from "./movie";
import { tvClubConfig } from "./tv";
import {
  type ClubTypeConfig,
  type DailyGameConfig,
  type InviteConfig,
  type StatsConfig,
  type WorkDisplay,
  type WorkFact,
  type WorkSimilarityScorer,
} from "./types";
import { videoGameClubConfig } from "./videoGame";
import { hasValue, isDefined } from "@/../lib/checks/checks";
import { ClubType, WorkType } from "@/../lib/types/generated/db";
import { type DetailedWorkData, type WorkDataSummary } from "@/../lib/types/lists";
import { type CastMember } from "@/../lib/types/tmdb";

export type * from "./types";
export { DAILY_GAME_NAME } from "./dailyGame";
export { ImportFileError } from "./types";

/**
 * Everything that varies by a club's media type, one entry per type. Each type
 * lives in its own folder (`movie/`, `book/`, `tv/`, `videoGame/`, `album/`); to add another club type, add the
 * enum value (migration + codegen), a sibling folder exporting its
 * `ClubTypeConfig`, and register it here — copy, icons, search, and filters all
 * flow from this registry rather than scattered `if (clubType === ...)` branches.
 */
export const CLUB_TYPE_CONFIG: Record<ClubType, ClubTypeConfig> = {
  [ClubType.MOVIE]: movieClubConfig,
  [ClubType.BOOK]: bookClubConfig,
  [ClubType.TV]: tvClubConfig,
  [ClubType.VIDEO_GAME]: videoGameClubConfig,
  [ClubType.ALBUM]: albumClubConfig,
};

export function clubTypeConfig(type: ClubType): ClubTypeConfig {
  return CLUB_TYPE_CONFIG[type];
}

/** A club's media type maps 1:1 to the work type its works use. */
export function workTypeForClub(type: ClubType): WorkType {
  return clubTypeConfig(type).workType;
}

/** Material Design Icon name representing a club's media type. */
export function clubTypeIcon(type: ClubType): string {
  return clubTypeConfig(type).icon;
}

/** Human label for a club's media type (e.g. for tooltips/aria). */
export function clubTypeLabel(type: ClubType): string {
  return clubTypeConfig(type).label;
}

/** What kind of club this is: "Movie club", or "Movie diary" for a diary. */
export function clubKindLabel(club: { type: ClubType; personal: boolean }): string {
  const config = clubTypeConfig(club.type);
  return club.personal ? config.diaryLabel : config.label;
}

/**
 * The one-line club summary every club surface shows under the club's name:
 * "Movie club · 6 members", or "Movie diary" for a diary, which is only ever
 * its one member's. Either half may still be loading, so both are optional
 * and the line degrades to whichever half has arrived.
 */
export function clubMetaLine(
  club: { type: ClubType; personal: boolean } | undefined,
  memberCount: number | undefined,
): string {
  if (!isDefined(club)) return "";
  const label = clubKindLabel(club);
  if (club.personal || !isDefined(memberCount)) return label;
  return `${label} · ${memberCount} ${memberCount === 1 ? "member" : "members"}`;
}

/** Every club type a club can be created as, in registry order. */
export function clubTypeOptions(): ClubTypeConfig[] {
  return Object.values(CLUB_TYPE_CONFIG);
}

/** The daily game for a club's media type, when it has one. */
export function clubTypeDailyGame(type: ClubType): DailyGameConfig | undefined {
  return clubTypeConfig(type).dailyGame;
}

/** Every club type the daily game has a mode for, in registry order. The first is the default. */
export function dailyGameClubTypes(): ClubType[] {
  return clubTypeOptions()
    .filter((config) => isDefined(config.dailyGame))
    .map((config) => config.clubType);
}

/** Statistics-feature copy and icons for a club's media type. */
export function clubTypeStats(type: ClubType): StatsConfig {
  return clubTypeConfig(type).stats;
}

/** Whether a club's media type can use the awards feature. */
export function clubTypeSupportsAwards(type: ClubType): boolean {
  return clubTypeConfig(type).supportsAwards;
}

/**
 * The TMDB resource listing where to stream a work, if it has one. Driven by
 * the work type and external id rather than the cached metadata, so
 * availability still renders for a work whose details haven't been cached yet.
 */
export function workWatchProvidersPath(
  type: WorkType,
  externalId: string | undefined,
): string | undefined {
  return hasValue(externalId)
    ? clubTypeConfig(CLUB_TYPE_BY_WORK_TYPE[type]).watchProvidersPath(externalId)
    : undefined;
}

/** Invite-screen copy for a club's media type. */
export function clubTypeInvite(type: ClubType): InviteConfig {
  return clubTypeConfig(type).invite;
}

// A work self-identifies its media type via `externalData.kind`, so display
// helpers can route to the right registry entry without their callers knowing
// the club type. Both maps are exhaustive (a new type won't compile until added).
const CLUB_TYPE_BY_KIND: Record<WorkDataSummary["kind"], ClubType> = {
  movie: ClubType.MOVIE,
  book: ClubType.BOOK,
  tv: ClubType.TV,
  videoGame: ClubType.VIDEO_GAME,
  album: ClubType.ALBUM,
};

const CLUB_TYPE_BY_WORK_TYPE: Record<WorkType, ClubType> = {
  [WorkType.MOVIE]: ClubType.MOVIE,
  [WorkType.BOOK]: ClubType.BOOK,
  [WorkType.TV]: ClubType.TV,
  [WorkType.VIDEO_GAME]: ClubType.VIDEO_GAME,
  [WorkType.ALBUM]: ClubType.ALBUM,
};

function workDisplay(data: WorkDataSummary | undefined): WorkDisplay | undefined {
  if (data === undefined) return undefined;
  // Legacy/partially-cached works can arrive without a `kind` discriminant, so
  // guard the lookup rather than assume it resolves (returns undefined copy,
  // matching the pre-registry asMovie/asBook fallthrough).
  const type = CLUB_TYPE_BY_KIND[data.kind];
  return isDefined(type) ? clubTypeConfig(type).display : undefined;
}

/** A short, media-appropriate subtitle (release/first-published year). */
export function workSubtitle(data: WorkDataSummary | undefined): string | undefined {
  return workDisplay(data)?.subtitle(data);
}

/**
 * A one-line, media-appropriate summary for the details drawers: "2h 35m ·
 * Adventure, Science Fiction" (movies) / "Frank Herbert · 412 pages" (books).
 */
export function workMetaLine(data: WorkDataSummary | undefined): string | undefined {
  return workDisplay(data)?.metaLine(data);
}

/** The long-form blurb (TMDB overview / book description). */
export function workOverview(
  data: WorkDataSummary | DetailedWorkData | undefined,
): string | undefined {
  return workDisplay(data)?.overview(data);
}

/** The recurring cast from a work's full details, when its media has one. */
export function workActors(details: DetailedWorkData | undefined): CastMember[] | undefined {
  return workDisplay(details)?.actors?.(details);
}

/** The work's title where it stands alone, e.g. "Severance: Half Loop". */
export function workTitle(work: { title: string; externalData?: WorkDataSummary }): string {
  return workDisplay(work.externalData)?.title?.(work.externalData) ?? work.title;
}

/**
 * What this one work is called: its own level where its media has more than
 * one ("show", "episode"), otherwise its work type's noun.
 */
export function workNoun(work: { type: WorkType; externalData?: WorkDataSummary }): string {
  return (
    workDisplay(work.externalData)?.noun?.(work.externalData) ??
    clubTypeConfig(CLUB_TYPE_BY_WORK_TYPE[work.type]).noun
  );
}

/** Labelled facts for a details drawer, for media that list theirs as plain text. */
export function workFacts(data: WorkDataSummary | undefined): WorkFact[] {
  return workDisplay(data)?.facts?.(data) ?? [];
}

/** The work's own still, for media whose poster is shared across works. */
export function workStillUrl(data: WorkDataSummary | undefined): string | undefined {
  return workDisplay(data)?.still?.(data);
}

/** Whether statistics and review facts count this work (see `isScoredUnit`). */
export function isScoredUnit(work: { type: WorkType; externalData?: WorkDataSummary }): boolean {
  return clubTypeConfig(CLUB_TYPE_BY_WORK_TYPE[work.type]).isScoredUnit(work.externalData);
}

/**
 * Build a similarity scorer for a work type, calibrated to a candidate pool so
 * tag overlaps are IDF-weighted against that catalogue. Score Assist builds one
 * scorer per session and reuses it across every pivot comparison.
 */
export function makeWorkSimilarity(
  type: WorkType,
  corpus: readonly (WorkDataSummary | undefined)[],
): WorkSimilarityScorer {
  return clubTypeConfig(CLUB_TYPE_BY_WORK_TYPE[type]).makeSimilarity(corpus);
}

/**
 * A single similarity comparison with no catalogue context (every tag weighs
 * equally). Convenience for one-off callers and tests; Score Assist itself uses
 * {@link makeWorkSimilarity} so overlaps are IDF-weighted by the club's works.
 */
export function workSimilarity(
  type: WorkType,
  target: WorkDataSummary | undefined,
  candidate: WorkDataSummary | undefined,
): number {
  return makeWorkSimilarity(type, [])(target, candidate);
}
