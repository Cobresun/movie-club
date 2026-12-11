import { isDefined } from "../../../../lib/checks/checks.js";
import { type DailyGameWork } from "../../../../lib/types/dailyGame";
import { type WorkType } from "../../../../lib/types/generated/db";
import {
  type DetailedWorkData,
  type ListInsertDto,
  type WorkDataSummary,
} from "../../../../lib/types/lists";
import { type SimilarWork } from "../../../../lib/types/recommendations";
import { type BrowsePage, type WorkSearchResult } from "../../../../lib/types/search";
import { type CastMember } from "../../../../lib/types/tmdb";

/** Coerce a nullable Int8/decimal column (string | null) to number | undefined. */
export function numOrUndefined(value: string | null): number | undefined {
  return isDefined(value) ? Number(value) : undefined;
}

/** Outcome of one provider's stale-details refresh batch. */
export interface RefreshResult {
  processed: number;
  updated: number;
  errors: { externalId: string; error: string }[];
}

/** A work the source puts forward for a daily game's catalog. */
export interface CatalogCandidate {
  externalId: string;
  title: string;
}

/** A game's guessable works: the catalog's works whose details are cached. */
export interface DailyGamePool {
  readonly size: number;
  /** Every work ranked against `answerId`, the answer first. Empty when the pool lacks it. */
  rank: (answerId: string) => DailyGameWork[];
  /**
   * The external ids that can be the answer. Every work in the pool can be
   * guessed, but a game may draw answers from a narrower set, such as only
   * the works most players have heard of.
   */
  answerCandidates: () => Promise<string[]>;
  /** The poster or cover shown when `answerId` is revealed, if the pool has one for it. */
  imageUrl: (answerId: string) => Promise<string | undefined>;
}

/**
 * One media type's daily guessing game. The handler, the answer draw and the
 * catalog top-up are shared; what a game ranks by, what it tells the player,
 * and where its catalog comes from are the provider's.
 */
export interface DailyGame {
  /**
   * What the game's links are tagged with: the `utm_source` of its call to
   * start a club and the `utm_campaign` of its shared results, so the
   * dashboard can credit signups to the game. The client builds the same tag
   * from the game's path.
   */
  readonly tag: string;
  /** How many pages of {@link catalogPage} the catalog covers. */
  readonly catalogPages: number;
  /**
   * One page of the source's best-known works, best known first (pages count
   * from 1). The catalog, and so the game's whole pool, is drawn from these.
   */
  catalogPage: (page: number) => Promise<CatalogCandidate[]>;
  /**
   * The catalog's works whose details are cached, read with only the metadata
   * the game ranks and clues by: every request ranks the whole catalog, so a
   * work's full details would be thousands of rows of text nobody reads.
   */
  loadPool: () => Promise<DailyGamePool>;
}

/**
 * Search and browse for works to add, served by the `work-search` function for
 * media whose source a browser cannot call directly (it sends no CORS
 * headers). Media the client searches itself have none.
 */
export interface CatalogSearch {
  search: (query: string) => Promise<WorkSearchResult[]>;
  /** One page of a browse tab (pages count from 1), or undefined for a tab the source lacks. */
  browse: (tab: string, page: number) => Promise<BrowsePage | undefined>;
}

/**
 * A MediaProvider owns everything specific to one kind of work: where its
 * metadata comes from (TMDB, Google Books, …) and how that cached metadata is
 * read back as the unified {@link DetailedWorkData} shape.
 *
 * Adding a new club type = implement one provider + register it in `index.ts`.
 * The review/list/club core never references a provider concretely; it always
 * dispatches through `getProvider(type)`.
 */
export interface MediaProvider {
  readonly type: WorkType;

  /** Title of the user-facing list a new club starts with ("Watch List"). */
  readonly defaultListTitle: string;

  /**
   * Fetch external metadata for a freshly-added work and cache it in this
   * provider's detail tables. Implementations should be safe to call when the
   * work's details already exist (upsert / do-nothing semantics).
   */
  fetchAndCacheDetails: (externalId: string) => Promise<void>;

  /**
   * Look up cached metadata for a set of external IDs, keyed by external ID.
   * Missing entries simply mean "not cached yet" — callers treat absence as
   * `externalData: undefined`, never an error.
   */
  getExternalData: (externalIds: string[]) => Promise<Map<string, DetailedWorkData>>;

  /**
   * Like {@link getExternalData} but returns the bulk-payload summary shape,
   * omitting heavyweight fields (movie cast lists and long-form text).
   * List/review endpoints use this so response size doesn't scale with them.
   */
  getExternalDataSummary: (externalIds: string[]) => Promise<Map<string, WorkDataSummary>>;

  /**
   * Cast/people lists for a set of external IDs, keyed by external ID. Only
   * meaningful for providers whose works have a cast (movies); others return
   * an empty map. Serves the statistics leaderboards' bulk cast fetch.
   */
  getCast: (externalIds: string[]) => Promise<Map<string, CastMember[]>>;

  /**
   * Billed-order cast names for a set of external IDs, keyed by external ID —
   * what the cast filter searches. Only for media whose summary leaves the
   * names out.
   */
  readonly getCastNames?: (externalIds: string[]) => Promise<Map<string, string[]>>;

  /**
   * Re-fetch the `limit` works whose cached details are stalest (oldest
   * `updated_date` first) and overwrite them with fresh external data, bumping
   * `updated_date`. Driven by the scheduled refresh cron; per-work failures are
   * collected rather than thrown so one bad id doesn't abort the batch.
   */
  refreshStaleDetails: (limit: number) => Promise<RefreshResult>;

  /**
   * Build the LLM prompt asking for discussion questions about one work,
   * enriched with this provider's cached metadata (release year, authors, …).
   * Callers pass the work's own row values, so the prompt is always built from
   * server-resolved data — never from client input.
   */
  getDiscussionPrompt: (work: { title: string; externalId: string | null }) => Promise<string>;

  /**
   * The child of `parent` that `childExternalId` names — a TV episode of its
   * show — as the work to upsert under it, or undefined when there is no such
   * child (media without children, a season, an episode the source does not
   * list). The client chooses only the id: whether the child exists, and what
   * it is called, is read from the provider's own data.
   */
  resolveChild: (
    parent: { externalId: string | null },
    childExternalId: string,
  ) => Promise<ListInsertDto | undefined>;

  /**
   * Works this provider's source considers similar to each of `externalIds`,
   * most similar first, keyed by the id they are similar to — the candidate
   * pool club recommendations are ranked from. Works in `excludedIds` never
   * appear; a provider that can page further down its source does so rather
   * than return a list the exclusions have emptied. A seed whose lookup fails
   * is left out rather than failing the batch. Providers whose source has no
   * such signal return an empty map.
   */
  getSimilarWorks: (
    externalIds: string[],
    excludedIds: ReadonlySet<string>,
  ) => Promise<Map<string, SimilarWork[]>>;

  /** This media's daily guessing game, or undefined when it has none. */
  readonly dailyGame: DailyGame | undefined;

  /** Search and browse through the backend, for media whose source needs it. */
  readonly catalogSearch?: CatalogSearch;
}
