import {
  type Expression,
  type ExpressionBuilder,
  type InferResult,
  type QueryCreator,
  sql,
} from "kysely";

import { hasElements } from "../../../lib/checks/checks.js";
import {
  type ClubType,
  type DB,
  SignupSource,
  type WorkType,
} from "../../../lib/types/generated/db.js";
import { type BucketUnit, type SnapshotMetrics } from "../../../lib/types/metrics.js";
import { asDay } from "../utils/calendarDays";
import { db } from "../utils/database";

/** Stands in for "no lower bound" so the `all` range runs the same queries as the rest. */
export const BEGINNING_OF_TIME = new Date(0);

/** A title's reviews across clubs. Counts and averages are the database's strings, here and below. */
export interface ReviewedWorkRow {
  type: WorkType;
  work_key: string;
  title: string;
  image_url: string | null;
  clubs: string;
  reviews: string;
  average_score: string;
  spread: string | null;
}

/** A club with what it did; the activity is null for a club that did nothing. */
export interface ClubActivityRow {
  id: string;
  name: string;
  slug: string;
  type: ClubType;
  created_at: Date | null;
  reviews: string | null;
  events: string | null;
  last_ts: Date | string | null;
}

/** A person with what they did; the activity is null for someone who did nothing. */
export interface PersonActivityRow {
  id: string;
  name: string;
  image: string | null;
  createdAt: Date;
  reviews: string | null;
  comments: string | null;
  list_adds: string | null;
  last_ts: Date | string | null;
  clubs: string | null;
}

/** A review or comment with who made it, where, and on what. */
export interface FeedRow {
  at: Date;
  user_name: string;
  user_image: string | null;
  club_name: string;
  club_slug: string;
  work_title: string;
  work_image_url: string | null;
}

type ActivityKind = "review" | "comment" | "list_add";

/**
 * Every user-attributable content event, normalised to `(user_id, club_id, ts, kind)`,
 * as a CTE the activity queries below mount with `.with("activity", activityEvents)`.
 *
 * Reviews and list items reach their club through `work_list`; comments carry
 * `club_id` directly. `work_list_item.added_by_user_id` is nullable for rows
 * added before that column existed, which is harmless for the distinct counts
 * because `count(DISTINCT …)` ignores NULLs — those rows still count toward club
 * activity, just not toward any user's engagement. Queries that group *by* user
 * exclude them explicitly.
 *
 * The list-item branch leads deliberately, because a UNION takes each column's
 * type from its first branch and that branch is the one telling the truth about
 * both awkward columns:
 *
 * - `added_by_user_id` is the only nullable `user_id` of the three, so leading
 *   with it gives the CTE an honestly nullable column instead of a cast that
 *   would hide the NULLs from the type system.
 * - `kind` needs an explicit cast; an uncast value in the leading branch is
 *   `unknown` rather than `text`, which makes a `filterWhere` on `kind`
 *   ambiguous.
 */
function activityEvents(qc: QueryCreator<DB>) {
  return qc
    .selectFrom("work_list_item")
    .innerJoin("work_list", "work_list.id", "work_list_item.list_id")
    .select((eb) => [
      "work_list_item.added_by_user_id as user_id",
      "work_list.club_id as club_id",
      "work_list_item.time_added as ts",
      eb.cast<ActivityKind>(eb.val("list_add"), "text").as("kind"),
    ])
    .unionAll(
      qc
        .selectFrom("review")
        .innerJoin("work_list", "work_list.id", "review.list_id")
        .select((eb) => [
          "review.user_id as user_id",
          "work_list.club_id as club_id",
          "review.created_date as ts",
          eb.cast<ActivityKind>(eb.val("review"), "text").as("kind"),
        ]),
    )
    .unionAll(
      qc
        .selectFrom("work_comment")
        .select((eb) => [
          "work_comment.user_id as user_id",
          "work_comment.club_id as club_id",
          "work_comment.created_date as ts",
          eb.cast<ActivityKind>(eb.val("comment"), "text").as("kind"),
        ]),
    );
}

/**
 * `to_char(date_trunc(unit, …))`, with the column passed in as a checked
 * expression. Formatting in the database keeps the bucket key clear of any JS
 * timezone conversion on the way out. `unit` is inlined as a literal rather
 * than bound, so the expression is textually identical wherever it appears.
 */
function bucketOf<D, T extends keyof D>(
  eb: ExpressionBuilder<D, T>,
  unit: BucketUnit,
  column: Expression<Date>,
) {
  const start = eb.fn<Date>("date_trunc", [sql.lit(unit), column]);
  return eb.fn<string>("to_char", [start, sql.lit("YYYY-MM-DD")]);
}

/**
 * The identity a title shares across clubs. Every club holds its own `work`
 * row, so the same work in three clubs is three rows with one external id;
 * grouping on this collapses them. A work with no external id is only ever
 * itself.
 */
function workKey(eb: ExpressionBuilder<DB, "work">) {
  return eb.fn.coalesce("work.external_id", eb.cast<string>("work.id", "text"));
}

/**
 * People who signed up since `since`, each with whether they have done anything
 * at all, as the `signups` table the acquisition queries group. Activation is
 * the same "did anything, ever" measure as the new-user activation rate, so a
 * channel and the site as a whole are judged alike.
 */
function signupsSince(since: Date) {
  return db
    .with("activity", activityEvents)
    .with("signups", (qc) =>
      qc
        .selectFrom("user")
        .where("user.createdAt", ">=", since)
        .select((eb) => [
          "user.signup_source",
          "user.signup_source_detail",
          "user.signup_utm_source",
          "user.signup_utm_campaign",
          eb
            .exists(
              eb
                .selectFrom("activity")
                .whereRef("activity.user_id", "=", "user.id")
                .select(eb.lit(1).as("one")),
            )
            .as("activated"),
        ]),
    )
    .selectFrom("signups");
}

/** The row shape of {@link activityEvents}, for the CTEs built on top of it. */
type ActivityRow = InferResult<ReturnType<typeof activityEvents>>[number];

class MetricsRepository {
  /**
   * Distinct clubs and people active in `[from, until)`, plus reviews and
   * comments, from one pass over the activity union.
   *
   * One query per window, with the window in `WHERE`, on purpose: CockroachDB
   * returns wrong answers — often 0 — when a single SELECT holds several
   * `count(DISTINCT x)` over the same column with different `FILTER` clauses
   * (or one filtered and one not). Two windows in one SELECT is exactly that
   * shape. Never pair `.distinct()` with `.filterWhere()`.
   */
  async countActivity(from: Date, until: Date) {
    return db
      .with("activity", activityEvents)
      .selectFrom("activity")
      .where("ts", ">=", from)
      .where("ts", "<", until)
      .select((eb) => [
        eb.fn.count<string>("club_id").distinct().as("clubs"),
        eb.fn.count<string>("user_id").distinct().as("users"),
        eb.fn.countAll<string>().filterWhere("kind", "=", "review").as("reviews"),
        eb.fn.countAll<string>().filterWhere("kind", "=", "comment").as("comments"),
      ])
      .executeTakeFirstOrThrow();
  }

  /** Accounts and clubs created since `since`, and between `previousSince` and it. */
  async countNewUsersAndClubs(since: Date, previousSince: Date) {
    return db
      .selectNoFrom((eb) => [
        eb
          .selectFrom("user")
          .where("createdAt", ">=", since)
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("users_now"),
        eb
          .selectFrom("user")
          .where("createdAt", ">=", previousSince)
          .where("createdAt", "<", since)
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("users_before"),
        eb
          .selectFrom("club")
          .where("created_at", ">=", since)
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("clubs_now"),
        eb
          .selectFrom("club")
          .where("created_at", ">=", previousSince)
          .where("created_at", "<", since)
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("clubs_before"),
      ])
      .executeTakeFirstOrThrow();
  }

  /** Reviews, comments, and list adds per day, week, or month; an empty slice has no row. */
  async getActivityBuckets(unit: BucketUnit, since: Date) {
    return db
      .with("activity", activityEvents)
      .selectFrom("activity")
      .where("ts", ">=", since)
      .select((eb) => [
        bucketOf(eb, unit, eb.ref("ts")).as("bucket"),
        eb.fn.countAll<string>().filterWhere("kind", "=", "review").as("reviews"),
        eb.fn.countAll<string>().filterWhere("kind", "=", "comment").as("comments"),
        eb.fn.countAll<string>().filterWhere("kind", "=", "list_add").as("list_adds"),
      ])
      .groupBy("bucket")
      .orderBy("bucket")
      .execute();
  }

  /**
   * Every club counted by how recently anything happened in it: since
   * `activeSince`, before `dormantBefore`, in between, or never.
   *
   * Measured over all activity rather than reviews alone: a club still adding
   * to its watchlist is alive even if nobody has scored anything.
   */
  async countClubsByLastActivity(activeSince: Date, dormantBefore: Date) {
    return db
      .with("activity", activityEvents)
      .with("club_last_seen", (qc) =>
        qc
          .selectFrom("activity")
          .select((eb) => ["club_id", eb.fn.max("ts").as("last_ts")])
          .where("club_id", "is not", null)
          .groupBy("club_id"),
      )
      .selectFrom("club")
      .leftJoin("club_last_seen", "club_last_seen.club_id", "club.id")
      .select((eb) => [
        eb.fn
          .countAll<string>()
          .filterWhere("club_last_seen.last_ts", ">=", activeSince)
          .as("active"),
        eb.fn
          .countAll<string>()
          .filterWhere(
            eb.and([
              eb("club_last_seen.last_ts", "<", activeSince),
              eb("club_last_seen.last_ts", ">=", dormantBefore),
            ]),
          )
          .as("quiet"),
        eb.fn
          .countAll<string>()
          .filterWhere("club_last_seen.last_ts", "<", dormantBefore)
          .as("dormant"),
        eb.fn
          .countAll<string>()
          .filterWhere("club_last_seen.last_ts", "is", null)
          .as("never_started"),
      ])
      .executeTakeFirstOrThrow();
  }

  /** Clubs with no members at all. */
  async countEmptyClubs() {
    return db
      .selectFrom("club")
      .leftJoin("club_member", "club_member.club_id", "club.id")
      .where("club_member.user_id", "is", null)
      .select((eb) => eb.fn.countAll<string>().as("c"))
      .executeTakeFirstOrThrow();
  }

  /**
   * People who showed up since `since`, and how many of them wrote anything.
   *
   * A session counts if it was created or refreshed in the window, so someone
   * who has stayed signed in throughout is still a visitor.
   */
  async countContributors(since: Date) {
    return db
      .with("activity", activityEvents)
      .with("visitors", (qc) =>
        qc
          .selectFrom("session")
          .select("userId")
          .where((eb) => eb.or([eb("createdAt", ">=", since), eb("updatedAt", ">=", since)]))
          .distinct(),
      )
      .selectNoFrom((eb) => [
        eb
          .selectFrom("visitors")
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("visitors"),
        eb
          .selectFrom("visitors")
          .where((e) =>
            e.exists(
              e
                .selectFrom("activity")
                .whereRef("activity.user_id", "=", "visitors.userId")
                .where("activity.ts", ">=", since)
                .select(e.lit(1).as("one")),
            ),
          )
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("contributors"),
      ])
      .executeTakeFirstOrThrow();
  }

  /**
   * Do signups become users? Counts people who joined since `since` and how
   * many of them have done anything at all.
   *
   * `EXISTS` rather than a join or an `IN`: the question is only whether a user
   * appears in the activity set, and stopping at the first match avoids
   * aggregating every event belonging to a prolific new member.
   */
  async countActivated(since: Date) {
    return db
      .with("activity", activityEvents)
      .with("recent_users", (qc) =>
        qc.selectFrom("user").select("id").where("createdAt", ">=", since),
      )
      .selectNoFrom((eb) => [
        eb
          .selectFrom("recent_users")
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("signups"),
        eb
          .selectFrom("recent_users")
          .where((e) =>
            e.exists(
              e
                .selectFrom("activity")
                .whereRef("activity.user_id", "=", "recent_users.id")
                .select(e.lit(1).as("one")),
            ),
          )
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("activated"),
      ])
      .executeTakeFirstOrThrow();
  }

  /** Works reviewed in the range, and how many of them anybody talked about. */
  async countDiscussed(since: Date) {
    return db
      .with("reviewed", (qc) =>
        qc.selectFrom("review").select("work_id").where("created_date", ">=", since).distinct(),
      )
      .selectNoFrom((eb) => [
        eb
          .selectFrom("reviewed")
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("reviewed"),
        eb
          .selectFrom("reviewed")
          .where((e) =>
            e.exists(
              e
                .selectFrom("work_comment")
                .whereRef("work_comment.work_id", "=", "reviewed.work_id")
                .select(e.lit(1).as("one")),
            ),
          )
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("discussed"),
      ])
      .executeTakeFirstOrThrow();
  }

  /** Reviews in the range grouped by title across clubs; each board orders and trims it. */
  private reviewedWorks(since: Date) {
    return db
      .selectFrom("review")
      .innerJoin("work", "work.id", "review.work_id")
      .where("review.created_date", ">=", since)
      .select((eb) => [
        "work.type",
        workKey(eb).as("work_key"),
        eb.fn.max("work.title").as("title"),
        eb.fn.max("work.image_url").as("image_url"),
        eb.fn.count<string>("work.club_id").distinct().as("clubs"),
        eb.fn.countAll<string>().as("reviews"),
        eb.fn.avg<string>("review.score").as("average_score"),
        eb.fn<string | null>("stddev_pop", ["review.score"]).as("spread"),
      ])
      .groupBy(["work.type", "work_key"]);
  }

  /** Titles reviewed most often since `since`. */
  async getMostReviewed(since: Date, limit: number): Promise<ReviewedWorkRow[]> {
    return this.reviewedWorks(since)
      .orderBy("reviews", "desc")
      .orderBy("average_score", "desc")
      .limit(limit)
      .execute();
  }

  /** Titles scored highest, of those with at least `minReviews` reviews. */
  async getHighestRated(
    since: Date,
    minReviews: number,
    limit: number,
  ): Promise<ReviewedWorkRow[]> {
    return this.reviewedWorks(since)
      .having((eb) => eb.fn.countAll(), ">=", minReviews)
      .orderBy("average_score", "desc")
      .orderBy("reviews", "desc")
      .limit(limit)
      .execute();
  }

  /** Titles whose scores differ most, of those with at least `minReviews` reviews. */
  async getMostDivisive(
    since: Date,
    minReviews: number,
    limit: number,
  ): Promise<ReviewedWorkRow[]> {
    return this.reviewedWorks(since)
      .having((eb) => eb.fn.countAll(), ">=", minReviews)
      .orderBy("spread", "desc")
      .orderBy("reviews", "desc")
      .limit(limit)
      .execute();
  }

  /**
   * Titles clubs queued up in the range. Only a club's own lists count — a
   * work lands on the reviews list when it is watched, which is the other
   * leaderboards' business — and a title moves off its watch list once it is
   * reviewed, so this reads as "wanted and not yet seen".
   */
  async getMostWanted(since: Date, limit: number) {
    return db
      .selectFrom("work_list_item")
      .innerJoin("work_list", "work_list.id", "work_list_item.list_id")
      .innerJoin("work", "work.id", "work_list_item.work_id")
      .where("work_list.system_type", "is", null)
      .where("work_list_item.time_added", ">=", since)
      .select((eb) => [
        "work.type",
        workKey(eb).as("work_key"),
        eb.fn.max("work.title").as("title"),
        eb.fn.max("work.image_url").as("image_url"),
        eb.fn.count<string>("work.club_id").distinct().as("clubs"),
        eb.fn.countAll<string>().as("adds"),
      ])
      .groupBy(["work.type", "work_key"])
      .orderBy("clubs", "desc")
      .orderBy("adds", "desc")
      .limit(limit)
      .execute();
  }

  /** Per-club activity since `since`, as a CTE the club leaderboards join against. */
  private clubActivity(since: Date) {
    return (qc: QueryCreator<DB & { activity: ActivityRow }>) =>
      qc
        .selectFrom("activity")
        .where("club_id", "is not", null)
        .where("ts", ">=", since)
        .select((eb) => [
          "club_id",
          eb.fn.countAll<string>().filterWhere("kind", "=", "review").as("reviews"),
          eb.fn.countAll<string>().as("events"),
          eb.fn.max("ts").as("last_ts"),
        ])
        .groupBy("club_id");
  }

  /** Clubs ranked by reviews in the range, then by everything else they did. */
  async getBusiestClubs(since: Date, limit: number): Promise<ClubActivityRow[]> {
    return db
      .with("activity", activityEvents)
      .with("club_activity", this.clubActivity(since))
      .selectFrom("club_activity")
      .innerJoin("club", "club.id", "club_activity.club_id")
      .select([
        "club.id",
        "club.name",
        "club.slug",
        "club.type",
        "club.created_at",
        "club_activity.reviews",
        "club_activity.events",
        "club_activity.last_ts",
      ])
      .orderBy("club_activity.reviews", "desc")
      .orderBy("club_activity.events", "desc")
      .limit(limit)
      .execute();
  }

  /** Clubs created in the range, with everything they have done since. */
  async getNewestClubs(since: Date, limit: number): Promise<ClubActivityRow[]> {
    return db
      .with("activity", activityEvents)
      .with("club_activity", this.clubActivity(BEGINNING_OF_TIME))
      .selectFrom("club")
      .leftJoin("club_activity", "club_activity.club_id", "club.id")
      .where("club.created_at", ">=", since)
      .select([
        "club.id",
        "club.name",
        "club.slug",
        "club.type",
        "club.created_at",
        "club_activity.reviews",
        "club_activity.events",
        "club_activity.last_ts",
      ])
      .orderBy("club.created_at", "desc")
      .limit(limit)
      .execute();
  }

  /**
   * The names of each club's members, one row per member.
   *
   * A follow-up query keyed on the ids a leaderboard returned, rather than a
   * join: it is one small indexed lookup, and joining members into the club
   * query would multiply its rows and break the counts it already computes.
   */
  async getMemberNames(clubIds: string[]): Promise<{ club_id: string; name: string }[]> {
    if (!hasElements(clubIds)) return [];
    return (
      db
        .selectFrom("club_member")
        .innerJoin("user", "user.id", "club_member.user_id")
        // Explicit columns rather than selectAll(): both tables have columns that
        // would shadow each other under a joined selectAll.
        .select(["club_member.club_id", "user.name"])
        .where("club_member.club_id", "in", clubIds)
        .orderBy("user.name", "asc")
        .execute()
    );
  }

  /**
   * Per-person activity since `since`, as a CTE the people leaderboards join
   * against. Broken down by kind because the breakdown matters more than the
   * total: forty comments and no reviews is a different person from the reverse.
   */
  private userActivity(since: Date) {
    return (qc: QueryCreator<DB & { activity: ActivityRow }>) =>
      qc
        .selectFrom("activity")
        // Drops the NULL-attribution list adds described on activityEvents.
        .where("user_id", "is not", null)
        .where("ts", ">=", since)
        .select((eb) => [
          "user_id",
          eb.fn.countAll<string>().as("events"),
          eb.fn.countAll<string>().filterWhere("kind", "=", "review").as("reviews"),
          eb.fn.countAll<string>().filterWhere("kind", "=", "comment").as("comments"),
          eb.fn.countAll<string>().filterWhere("kind", "=", "list_add").as("list_adds"),
          eb.fn.max("ts").as("last_ts"),
        ])
        .groupBy("user_id");
  }

  /** People ranked by how much they did since `since`. */
  async getMostActivePeople(since: Date, limit: number): Promise<PersonActivityRow[]> {
    return db
      .with("activity", activityEvents)
      .with("user_activity", this.userActivity(since))
      .selectFrom("user_activity")
      .innerJoin("user", "user.id", "user_activity.user_id")
      .select((eb) => [
        "user.id",
        "user.name",
        "user.image",
        "user.createdAt",
        "user_activity.reviews",
        "user_activity.comments",
        "user_activity.list_adds",
        "user_activity.last_ts",
        eb
          .selectFrom("club_member")
          .whereRef("club_member.user_id", "=", "user.id")
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("clubs"),
      ])
      .orderBy("user_activity.events", "desc")
      .orderBy("user_activity.last_ts", "desc")
      .limit(limit)
      .execute();
  }

  /** People who signed up in the range, with everything they have done since. */
  async getNewestPeople(since: Date, limit: number): Promise<PersonActivityRow[]> {
    return db
      .with("activity", activityEvents)
      .with("user_activity", this.userActivity(BEGINNING_OF_TIME))
      .selectFrom("user")
      .leftJoin("user_activity", "user_activity.user_id", "user.id")
      .where("user.createdAt", ">=", since)
      .select((eb) => [
        "user.id",
        "user.name",
        "user.image",
        "user.createdAt",
        "user_activity.reviews",
        "user_activity.comments",
        "user_activity.list_adds",
        "user_activity.last_ts",
        eb
          .selectFrom("club_member")
          .whereRef("club_member.user_id", "=", "user.id")
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("clubs"),
      ])
      .orderBy("user.createdAt", "desc")
      .limit(limit)
      .execute();
  }

  /** The latest reviews, newest first. */
  async getLatestReviews(limit: number): Promise<(FeedRow & { score: string })[]> {
    return db
      .selectFrom("review")
      .innerJoin("work", "work.id", "review.work_id")
      .innerJoin("club", "club.id", "work.club_id")
      .innerJoin("user", "user.id", "review.user_id")
      .select([
        "review.created_date as at",
        "review.score",
        "user.name as user_name",
        "user.image as user_image",
        "club.name as club_name",
        "club.slug as club_slug",
        "work.title as work_title",
        "work.image_url as work_image_url",
      ])
      .orderBy("review.created_date", "desc")
      .limit(limit)
      .execute();
  }

  /** The latest comments, newest first, without their text. */
  async getLatestComments(limit: number): Promise<FeedRow[]> {
    return db
      .selectFrom("work_comment")
      .innerJoin("work", "work.id", "work_comment.work_id")
      .innerJoin("club", "club.id", "work_comment.club_id")
      .innerJoin("user", "user.id", "work_comment.user_id")
      .select([
        "work_comment.created_date as at",
        "user.name as user_name",
        "user.image as user_image",
        "club.name as club_name",
        "club.slug as club_slug",
        "work.title as work_title",
        "work.image_url as work_image_url",
      ])
      .orderBy("work_comment.created_date", "desc")
      .limit(limit)
      .execute();
  }

  /** People who signed up since `since`, per channel; the null channel is those with none recorded. */
  async getSignupChannels(since: Date) {
    return signupsSince(since)
      .select((eb) => [
        "signups.signup_source",
        eb.fn.countAll<string>().as("signups"),
        eb.fn.countAll<string>().filterWhere("signups.activated", "=", true).as("activated"),
      ])
      .groupBy("signups.signup_source")
      .execute();
  }

  /** The same people per named referrer within the referral channel. */
  async getSignupReferrers(since: Date, limit: number) {
    return signupsSince(since)
      .where("signups.signup_source", "=", SignupSource.REFERRAL)
      .where("signups.signup_source_detail", "is not", null)
      .select((eb) => [
        "signups.signup_source_detail",
        eb.fn.countAll<string>().as("signups"),
        eb.fn.countAll<string>().filterWhere("signups.activated", "=", true).as("activated"),
      ])
      .groupBy("signups.signup_source_detail")
      .orderBy("signups", "desc")
      .orderBy("signups.signup_source_detail")
      .limit(limit)
      .execute();
  }

  /** The same people per tagged campaign. */
  async getSignupCampaigns(since: Date, limit: number) {
    return signupsSince(since)
      .where("signups.signup_utm_source", "is not", null)
      .select((eb) => [
        "signups.signup_utm_source",
        "signups.signup_utm_campaign",
        eb.fn.countAll<string>().as("signups"),
        eb.fn.countAll<string>().filterWhere("signups.activated", "=", true).as("activated"),
      ])
      .groupBy(["signups.signup_utm_source", "signups.signup_utm_campaign"])
      .orderBy("signups", "desc")
      .orderBy("signups.signup_utm_source")
      .orderBy("signups.signup_utm_campaign")
      .limit(limit)
      .execute();
  }

  /** Which daily games have had a puzzle. */
  async getDailyGameTypes(): Promise<WorkType[]> {
    const rows = await db
      .selectFrom("daily_game_puzzle")
      .select("work_type")
      .distinct()
      .orderBy("work_type")
      .execute();
    return rows.map((row) => row.work_type);
  }

  /**
   * Finished games of one daily game's puzzles dated after `after` and up to
   * `through` (`YYYY-MM-DD`). Counted by puzzle day rather than by when the
   * game was finished, so the totals are the sum of the puzzle table's rows.
   */
  async countDailyGames(type: WorkType, after: string, through: string) {
    const results = db
      .selectFrom("daily_game_result")
      .where("work_type", "=", type)
      .where("puzzle_date", ">", asDay(after))
      .where("puzzle_date", "<=", asDay(through));

    const [totals, players] = await Promise.all([
      results.select((eb) => eb.fn.countAll<string>().as("games")).executeTakeFirstOrThrow(),
      db
        .selectFrom(
          results
            // A signed-in player is their account, whichever browser they finished on.
            .select((eb) => [
              eb.fn
                .coalesce(eb.cast<string>("user_id", "text"), eb.cast<string>("player_id", "text"))
                .as("player"),
              eb.fn.countAll<string>().as("games"),
            ])
            .groupBy("player")
            .as("per_player"),
        )
        .select((eb) => [
          eb.fn.countAll<string>().as("players"),
          eb.fn.countAll<string>().filterWhere("per_player.games", ">", "1").as("returning"),
        ])
        .executeTakeFirstOrThrow(),
    ]);

    return { games: totals.games, ...players };
  }

  /**
   * Finished games of one daily game's puzzles dated after `after` and up to
   * `through`, tallied by puzzle day, whether they were solved, and own
   * guesses.
   */
  async tallyDailyGameResults(type: WorkType, after: string, through: string) {
    return db
      .selectFrom("daily_game_result")
      .where("work_type", "=", type)
      .where("puzzle_date", ">", asDay(after))
      .where("puzzle_date", "<=", asDay(through))
      .groupBy(["puzzle_date", "solved", "guesses"])
      .select((eb) => [
        eb.cast<string>("puzzle_date", "text").as("date"),
        "solved",
        "guesses",
        eb.fn.countAll<string>().as("games"),
        eb.fn.countAll<string>().filterWhere("hints", ">", "0").as("hinted"),
      ])
      .execute();
  }

  /** One game's puzzles dated after `after` and up to `through`, newest first, each with its answer's title. */
  async getDailyGamePuzzles(type: WorkType, after: string, through: string) {
    return db
      .selectFrom("daily_game_puzzle as puzzle")
      .leftJoin("daily_game_catalog as catalog", (join) =>
        join
          .onRef("catalog.work_type", "=", "puzzle.work_type")
          .onRef("catalog.external_id", "=", "puzzle.external_id"),
      )
      .where("puzzle.work_type", "=", type)
      .where("puzzle.puzzle_date", ">", asDay(after))
      .where("puzzle.puzzle_date", "<=", asDay(through))
      .select((eb) => [eb.cast<string>("puzzle.puzzle_date", "text").as("date"), "catalog.title"])
      .orderBy("puzzle.puzzle_date", "desc")
      .execute();
  }

  /** Signed-out players of one daily game's puzzles dated after `after` and up to `through`. */
  async countSignedOutPlayers(type: WorkType, after: string, through: string) {
    return db
      .selectFrom("daily_game_result")
      .where("work_type", "=", type)
      .where("puzzle_date", ">", asDay(after))
      .where("puzzle_date", "<=", asDay(through))
      .where("user_id", "is", null)
      .select((eb) => eb.fn.count<string>("player_id").distinct().as("count"))
      .executeTakeFirstOrThrow();
  }

  /** Players who followed the call to start a club on one of those puzzle days. */
  async countCtaClicks(type: WorkType, after: string, through: string) {
    return db
      .selectFrom("daily_game_cta_click")
      .where("work_type", "=", type)
      .where("puzzle_date", ">", asDay(after))
      .where("puzzle_date", "<=", asDay(through))
      .select((eb) => eb.fn.count<string>("player_id").distinct().as("count"))
      .executeTakeFirstOrThrow();
  }

  /** Accounts since `since` whose landing link carried the daily game's `tag`. */
  async countGameSignups(since: Date, tag: string) {
    return signupsSince(since)
      .where("signups.signup_utm_source", "=", tag)
      .select((eb) => [
        eb.fn.countAll<string>().as("signups"),
        eb.fn.countAll<string>().filterWhere("signups.activated", "=", true).as("activated"),
      ])
      .executeTakeFirstOrThrow();
  }

  /** Accounts since `since` from a link in someone's shared result of the game. */
  async countShareSignups(since: Date, tag: string) {
    return signupsSince(since)
      .where("signups.signup_utm_source", "=", "share")
      .where("signups.signup_utm_campaign", "=", tag)
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .executeTakeFirstOrThrow();
  }

  /** The site's totals, and distinct people with a session created since each date. */
  async getSiteTotals(since7: Date, since30: Date) {
    return db
      .selectNoFrom((eb) => [
        eb
          .selectFrom("user")
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("users"),
        eb
          .selectFrom("user")
          .where("emailVerified", "=", true)
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("verified_users"),
        eb
          .selectFrom("club")
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("clubs"),
        eb
          .selectFrom("review")
          .select((e) => e.fn.countAll<string>().as("c"))
          .as("reviews"),
        eb
          .selectFrom("session")
          .where("createdAt", ">=", since7)
          .select((e) => e.fn.count<string>("userId").distinct().as("c"))
          .as("logged_in_7"),
        eb
          .selectFrom("session")
          .where("createdAt", ">=", since30)
          .select((e) => e.fn.count<string>("userId").distinct().as("c"))
          .as("logged_in_30"),
      ])
      .executeTakeFirstOrThrow();
  }

  /**
   * Records a day's metrics. Keyed on `captured_on` with an upsert, so a retried
   * or manually re-triggered run overwrites the day rather than duplicating it.
   */
  async saveSnapshot(capturedOn: string, metrics: SnapshotMetrics): Promise<void> {
    const payload = JSON.stringify(metrics);

    await db
      .insertInto("metric_snapshot")
      .values({ captured_on: capturedOn, metrics: payload })
      .onConflict((oc) => oc.column("captured_on").doUpdateSet({ metrics: payload }))
      .execute();
  }

  /** Stored snapshots since `since`, oldest first, their metrics as they were written. */
  async getSnapshots(since: Date) {
    return (
      db
        .selectFrom("metric_snapshot")
        // Formatted in the database on purpose: node-postgres returns a `date`
        // column as a Date at *local* midnight, so calling toISOString() on it
        // would report the previous day for anyone west of UTC.
        .select((eb) => [eb.cast<string>("captured_on", "text").as("captured_on"), "metrics"])
        .where("captured_on", ">=", since)
        .orderBy("captured_on", "asc")
        .execute()
    );
  }
}

export default new MetricsRepository();
