import { hasElements, isDefined } from "../../../lib/checks/checks.js";
import { puzzleNumber } from "../../../lib/dailyGame.js";
import { quantile } from "../../../lib/quantile.js";
import { SignupSource, type WorkType } from "../../../lib/types/generated/db.js";
import {
  type Acquisition,
  type ActivityBucket,
  type AdminDashboard,
  type BucketUnit,
  type ClubRow,
  type ClubStatus,
  type DailyGameFunnel,
  type DailyGameGuessCount,
  type DailyGamePuzzleStats,
  type DailyGameStats,
  type FeedEvent,
  type MetricsRange,
  type PeriodCount,
  type PersonRow,
  RANGE_BUCKET,
  RANGE_DAYS,
  type Rate,
  type ReviewedWork,
  reviewedWorkSchema,
  type SnapshotHistoryPoint,
  type SnapshotMetrics,
  snapshotHistoryMetricsSchema,
  type WantedWork,
  wantedWorkSchema,
} from "../../../lib/types/metrics.js";
import DailyGameRepository from "../repositories/DailyGameRepository";
import MetricsRepository, {
  BEGINNING_OF_TIME,
  type ClubActivityRow,
  type FeedRow,
  type PersonActivityRow,
  type ReviewedWorkRow,
} from "../repositories/MetricsRepository";
import { asDay, toIsoDate } from "../utils/calendarDays";
import { fillBuckets } from "../utils/timeBuckets";

/** Rows per leaderboard. */
const LEADERBOARD_LIMIT = 10;

/** Named referrers and campaigns listed under the acquisition channels. */
const ACQUISITION_LIMIT = 10;

/** Entries in the latest-activity feed. */
const FEED_LIMIT = 12;

/**
 * Fewer reviews than this and an average or a spread says more about one
 * person's taste than about the title, so the rated and divisive boards skip it.
 */
const MIN_REVIEWS_TO_RANK = 3;

/** A club with activity this recently is active; the metric the dashboard leads with. */
const ACTIVE_DAYS = 30;

/**
 * Silence after which a club counts as dormant. Deliberately longer than the
 * active window: clubs meet on their own cadence, and a club that skips a
 * month is on a break, not lost — those are "quiet".
 */
const DORMANCY_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Postgres `count()` is `int8`, and node-postgres hands `int8` back as a
 * *string* rather than a number so that values past 2^53 don't lose precision.
 * Every aggregate in this file goes through here, because an unconverted count
 * reaches the dashboard as `"12"` and turns `total + total` into `"1212"` —
 * a bug that type-checks, lints, and renders without complaint.
 */
function toCount(value: string | number | bigint | null | undefined): number {
  return isDefined(value) ? Number(value) : 0;
}

function daysAgo(days: number, now: number = Date.now()): Date {
  return new Date(now - days * DAY_MS);
}

/** Finished games of one puzzle day that ended the same way after as many own guesses. */
interface DailyGameTally {
  date: string;
  solved: boolean;
  guesses: number;
  games: number;
  /** Of those games, how many took at least one hint. */
  hinted: number;
}

const sumGames = (tallies: readonly DailyGameTally[]) =>
  tallies.reduce((sum, tally) => sum + tally.games, 0);

/** Tallies across every puzzle day, one entry per number of own guesses, fewest first. */
function guessCounts(tallies: readonly DailyGameTally[]): DailyGameGuessCount[] {
  const byGuesses = new Map<number, DailyGameGuessCount>();
  for (const tally of tallies) {
    const count = byGuesses.get(tally.guesses) ?? { guesses: tally.guesses, solved: 0, gaveUp: 0 };
    if (tally.solved) count.solved += tally.games;
    else count.gaveUp += tally.games;
    byGuesses.set(tally.guesses, count);
  }
  return [...byGuesses.values()].toSorted((a, b) => a.guesses - b.guesses);
}

/** Aggregates over a union can come back as a string rather than a Date. */
function toIsoTimestamp(value: Date | string | null | undefined): string | undefined {
  return isDefined(value) ? new Date(value).toISOString() : undefined;
}

/**
 * The selected range, resolved against one `now` so every query in a request
 * agrees on where it starts. `previousSince` opens the equally long range just
 * before it, for the period-over-period comparison; `all` has none.
 */
interface RangeWindow {
  unit: BucketUnit;
  now: Date;
  since: Date;
  previousSince: Date | undefined;
}

function rangeWindow(range: MetricsRange): RangeWindow {
  const now = Date.now();
  const unit = RANGE_BUCKET[range];
  if (range === "all") {
    return { unit, now: new Date(now), since: BEGINNING_OF_TIME, previousSince: undefined };
  }
  const days = RANGE_DAYS[range];
  return {
    unit,
    now: new Date(now),
    since: daysAgo(days, now),
    previousSince: daysAgo(days * 2, now),
  };
}

class MetricsService {
  /** The headline counts for the range and for the range before it. */
  private async getPulse(window: RangeWindow) {
    const { since } = window;
    const previousSince = window.previousSince ?? since;

    const [current, previous, signups] = await Promise.all([
      MetricsRepository.countActivity(since, window.now),
      isDefined(window.previousSince)
        ? MetricsRepository.countActivity(previousSince, since)
        : undefined,
      MetricsRepository.countNewUsersAndClubs(since, previousSince),
    ]);

    const hasPrevious = isDefined(previous);
    const period = (now: string | null, before: string | null | undefined): PeriodCount => ({
      current: toCount(now),
      previous: hasPrevious ? toCount(before) : undefined,
    });

    return {
      activeClubs: period(current.clubs, previous?.clubs),
      activeUsers: period(current.users, previous?.users),
      newUsers: period(signups.users_now, signups.users_before),
      newClubs: period(signups.clubs_now, signups.clubs_before),
      reviews: period(current.reviews, previous?.reviews),
      comments: period(current.comments, previous?.comments),
    };
  }

  /** Reviews, comments, and list adds per day, week, or month across the range. */
  private async getActivityBuckets(window: RangeWindow): Promise<ActivityBucket[]> {
    const rows = await MetricsRepository.getActivityBuckets(window.unit, window.since);

    const buckets = rows.map((row) => ({
      bucket: row.bucket,
      reviews: toCount(row.reviews),
      comments: toCount(row.comments),
      listAdds: toCount(row.list_adds),
    }));

    // `all` starts wherever the data does; the bounded ranges start at their
    // own edge so a quiet opening stretch still draws as empty bars.
    const firstBucket = hasElements(buckets) ? asDay(buckets[0].bucket) : window.now;
    const from = isDefined(window.previousSince) ? window.since : firstBucket;

    return fillBuckets(window.unit, from, window.now, buckets, (bucket) => ({
      bucket,
      reviews: 0,
      comments: 0,
      listAdds: 0,
    }));
  }

  /**
   * Every club placed by how recently anything happened in it.
   *
   * Measured over all activity rather than reviews alone: a club still adding
   * to its watchlist is alive even if nobody has scored anything.
   */
  private async getClubStatus(): Promise<ClubStatus> {
    const activeSince = daysAgo(ACTIVE_DAYS);
    const dormantBefore = daysAgo(DORMANCY_DAYS);

    const [status, empty] = await Promise.all([
      MetricsRepository.countClubsByLastActivity(activeSince, dormantBefore),
      MetricsRepository.countEmptyClubs(),
    ]);

    return {
      active: toCount(status.active),
      quiet: toCount(status.quiet),
      dormant: toCount(status.dormant),
      neverStarted: toCount(status.never_started),
      empty: toCount(empty.c),
    };
  }

  /** Of the people who showed up in the last 30 days, how many wrote anything. */
  private async getContribution(): Promise<Rate> {
    const since = daysAgo(ACTIVE_DAYS);

    const row = await MetricsRepository.countContributors(since);

    return { numerator: toCount(row.contributors), denominator: toCount(row.visitors) };
  }

  /** Do signups become users? */
  private async getActivation(since: Date): Promise<Rate> {
    const row = await MetricsRepository.countActivated(since);

    return { numerator: toCount(row.activated), denominator: toCount(row.signups) };
  }

  /** Works reviewed in the range, and how many of them anybody talked about. */
  private async getDiscussion(since: Date): Promise<Rate> {
    const row = await MetricsRepository.countDiscussed(since);

    return { numerator: toCount(row.discussed), denominator: toCount(row.reviewed) };
  }

  private toReviewedWork(row: ReviewedWorkRow): ReviewedWork {
    return reviewedWorkSchema.parse({
      key: `${row.type}:${row.work_key}`,
      title: row.title,
      type: row.type,
      imageUrl: row.image_url ?? undefined,
      clubs: toCount(row.clubs),
      reviews: toCount(row.reviews),
      averageScore: Number(row.average_score),
      spread: toCount(row.spread),
    });
  }

  private async getWorkLeaderboards(since: Date) {
    const [mostReviewed, highestRated, mostDivisive, mostWanted] = await Promise.all([
      MetricsRepository.getMostReviewed(since, LEADERBOARD_LIMIT),
      MetricsRepository.getHighestRated(since, MIN_REVIEWS_TO_RANK, LEADERBOARD_LIMIT),
      MetricsRepository.getMostDivisive(since, MIN_REVIEWS_TO_RANK, LEADERBOARD_LIMIT),
      this.getMostWanted(since),
    ]);

    return {
      mostReviewed: mostReviewed.map((row) => this.toReviewedWork(row)),
      highestRated: highestRated.map((row) => this.toReviewedWork(row)),
      mostDivisive: mostDivisive.map((row) => this.toReviewedWork(row)),
      mostWanted,
    };
  }

  private async getMostWanted(since: Date): Promise<WantedWork[]> {
    const rows = await MetricsRepository.getMostWanted(since, LEADERBOARD_LIMIT);

    return rows.map((row) =>
      wantedWorkSchema.parse({
        key: `${row.type}:${row.work_key}`,
        title: row.title,
        type: row.type,
        imageUrl: row.image_url ?? undefined,
        clubs: toCount(row.clubs),
        adds: toCount(row.adds),
      }),
    );
  }

  private async toClubRows(rows: ClubActivityRow[]): Promise<ClubRow[]> {
    const memberNames = await this.getMemberNames(rows.map((row) => row.id));

    return rows.map((row) => ({
      clubId: row.id,
      name: row.name,
      slug: row.slug,
      type: row.type,
      memberNames: memberNames.get(row.id) ?? [],
      reviews: toCount(row.reviews),
      events: toCount(row.events),
      lastActiveAt: toIsoTimestamp(row.last_ts),
      createdAt: toIsoTimestamp(row.created_at),
    }));
  }

  /** Member names for the leaderboard clubs, grouped by club. */
  private async getMemberNames(clubIds: string[]): Promise<Map<string, string[]>> {
    const grouped = new Map<string, string[]>();
    const rows = await MetricsRepository.getMemberNames(clubIds);

    for (const row of rows) {
      const key = row.club_id;
      const names = grouped.get(key);
      if (isDefined(names)) {
        names.push(row.name);
      } else {
        grouped.set(key, [row.name]);
      }
    }

    return grouped;
  }

  private toPersonRow(row: PersonActivityRow): PersonRow {
    return {
      userId: row.id,
      name: row.name,
      image: row.image ?? undefined,
      reviews: toCount(row.reviews),
      comments: toCount(row.comments),
      listAdds: toCount(row.list_adds),
      clubs: toCount(row.clubs),
      lastActiveAt: toIsoTimestamp(row.last_ts),
      joinedAt: new Date(row.createdAt).toISOString(),
    };
  }

  /**
   * The latest reviews and comments, newest first. Two small ordered queries
   * merged here rather than a UNION: the score column exists on only one side,
   * and each query stops after {@link FEED_LIMIT} rows either way.
   *
   * Comment text is left out on purpose — this is a pulse on what is being
   * discussed, not a window into clubs' conversations.
   */
  private async getFeed(): Promise<FeedEvent[]> {
    const [reviews, comments] = await Promise.all([
      MetricsRepository.getLatestReviews(FEED_LIMIT),
      MetricsRepository.getLatestComments(FEED_LIMIT),
    ]);

    const shared = (row: FeedRow) => ({
      at: new Date(row.at).toISOString(),
      userName: row.user_name,
      userImage: row.user_image ?? undefined,
      clubName: row.club_name,
      clubSlug: row.club_slug,
      workTitle: row.work_title,
      workImageUrl: row.work_image_url ?? undefined,
    });

    const events: FeedEvent[] = [
      ...reviews.map((row) => ({
        ...shared(row),
        kind: "review" as const,
        score: Number(row.score),
      })),
      ...comments.map((row) => ({ ...shared(row), kind: "comment" as const })),
    ];

    return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, FEED_LIMIT);
  }

  /**
   * Where people who signed up in the range came from: per channel, per named
   * referrer within the referral channel, and per tagged campaign — each with
   * how many went on to do anything, since a channel that brings people who
   * never review is not one worth growing.
   *
   * Every channel gets a row even at zero, so the dashboard compares the same
   * set from day one; the not-recorded row appears only when it has members.
   */
  private async getAcquisition(since: Date): Promise<Acquisition> {
    const [channelRows, referrerRows, campaignRows] = await Promise.all([
      MetricsRepository.getSignupChannels(since),
      MetricsRepository.getSignupReferrers(since, ACQUISITION_LIMIT),
      MetricsRepository.getSignupCampaigns(since, ACQUISITION_LIMIT),
    ]);

    const counts = channelRows.map((row) => ({
      source: row.signup_source ?? undefined,
      signups: toCount(row.signups),
      activated: toCount(row.activated),
    }));
    const channels = Object.values(SignupSource).map(
      (source) =>
        counts.find((count) => count.source === source) ?? { source, signups: 0, activated: 0 },
    );
    const notRecorded = counts.filter((count) => !isDefined(count.source));

    return {
      channels: [...channels, ...notRecorded],
      referrers: referrerRows.flatMap((row) =>
        isDefined(row.signup_source_detail)
          ? [
              {
                referrer: row.signup_source_detail,
                signups: toCount(row.signups),
                activated: toCount(row.activated),
              },
            ]
          : [],
      ),
      campaigns: campaignRows.flatMap((row) =>
        isDefined(row.signup_utm_source)
          ? [
              {
                utmSource: row.signup_utm_source,
                utmCampaign: row.signup_utm_campaign ?? undefined,
                signups: toCount(row.signups),
                activated: toCount(row.activated),
              },
            ]
          : [],
      ),
    };
  }

  /**
   * Finished games of one daily game's puzzles dated after `after` and up to
   * `through`, tallied by puzzle day, whether they were solved, and own
   * guesses: few enough rows to take every difficulty measure from in memory.
   */
  private async tallyDailyGameResults(
    type: WorkType,
    after: string,
    through: string,
  ): Promise<DailyGameTally[]> {
    const rows = await MetricsRepository.tallyDailyGameResults(type, after, through);

    return rows.map((row) => ({
      date: row.date,
      solved: row.solved,
      guesses: toCount(row.guesses),
      games: toCount(row.games),
      hinted: toCount(row.hinted),
    }));
  }

  /**
   * One game's puzzles dated after `after`, newest first. Tomorrow's puzzle is
   * already somebody's today east of UTC, so it is listed once anyone has
   * finished it, and not before: its answer is drawn a day ahead. The tallies
   * are awaited beside the queries, so the caller can start both at once.
   */
  private async getDailyGamePuzzles(
    type: WorkType,
    after: string,
    today: string,
    tomorrow: string,
    pendingTallies: Promise<readonly DailyGameTally[]>,
  ): Promise<DailyGamePuzzleStats[]> {
    const [first, rows, tallies] = await Promise.all([
      DailyGameRepository.getFirstPuzzleDate(type),
      MetricsRepository.getDailyGamePuzzles(type, after, tomorrow),
      pendingTallies,
    ]);

    const firstDate = first ?? today;
    return rows.flatMap((row) => {
      const day = tallies.filter((tally) => tally.date === row.date);
      const players = sumGames(day);
      if (row.date > today && players === 0) return [];
      const solves = day.filter((tally) => tally.solved);
      return [
        {
          date: row.date,
          puzzle: puzzleNumber(firstDate, row.date),
          answer: row.title ?? undefined,
          players,
          solved: sumGames(solves),
          medianGuesses: quantile(
            solves.map((tally) => ({ value: tally.guesses, count: tally.games })),
            0.5,
          ),
          hinted: day.reduce((sum, tally) => sum + tally.hinted, 0),
        },
      ];
    });
  }

  /**
   * Signed-out players of one daily game's puzzles dated after `after` and up
   * to `through`, and how far they got towards a club. Signups are the
   * range's accounts whose landing link carried the game's `tag`. Each count
   * is its own query, never `.distinct()` beside `.filterWhere()`.
   */
  private async getDailyGameFunnel(
    type: WorkType,
    tag: string,
    after: string,
    through: string,
    since: Date,
  ): Promise<DailyGameFunnel> {
    const [players, clicked, signups, shareSignups] = await Promise.all([
      MetricsRepository.countSignedOutPlayers(type, after, through),
      MetricsRepository.countCtaClicks(type, after, through),
      MetricsRepository.countGameSignups(since, tag),
      MetricsRepository.countShareSignups(since, tag),
    ]);

    return {
      clicked: { numerator: toCount(clicked.count), denominator: toCount(players.count) },
      signedUp: { numerator: toCount(signups.signups), denominator: toCount(clicked.count) },
      activated: { numerator: toCount(signups.activated), denominator: toCount(signups.signups) },
      shareSignups: toCount(shareSignups.count),
    };
  }

  /** Every daily game that has had a puzzle, with how its players got on over the range. */
  private async getDailyGames(
    window: RangeWindow,
    tags: ReadonlyMap<WorkType, string>,
  ): Promise<DailyGameStats[]> {
    // The range's puzzle days run from the day after `since` through today —
    // the 7d range is the last seven puzzles — plus tomorrow once anyone east
    // of UTC has finished it, which only its results can show.
    const after = toIsoDate(window.since);
    const today = toIsoDate(window.now);
    const tomorrow = toIsoDate(new Date(window.now.getTime() + DAY_MS));

    const games = await MetricsRepository.getDailyGameTypes();

    // A game is listed by the provider that plays it, which also names its tag.
    const tagged = games.flatMap((type) => {
      const tag = tags.get(type);
      return isDefined(tag) ? [{ type, tag }] : [];
    });

    return Promise.all(
      tagged.map(async ({ type, tag }) => {
        const pendingTallies = this.tallyDailyGameResults(type, after, tomorrow);
        const [current, previous, tallies, puzzles, funnel] = await Promise.all([
          MetricsRepository.countDailyGames(type, after, tomorrow),
          isDefined(window.previousSince)
            ? MetricsRepository.countDailyGames(type, toIsoDate(window.previousSince), after)
            : undefined,
          pendingTallies,
          this.getDailyGamePuzzles(type, after, today, tomorrow, pendingTallies),
          this.getDailyGameFunnel(type, tag, after, tomorrow, window.since),
        ]);
        return {
          workType: type,
          players: {
            current: toCount(current.players),
            previous: isDefined(previous) ? toCount(previous.players) : undefined,
          },
          games: {
            current: toCount(current.games),
            previous: isDefined(previous) ? toCount(previous.games) : undefined,
          },
          solves: {
            numerator: sumGames(tallies.filter((tally) => tally.solved)),
            denominator: toCount(current.games),
          },
          hinted: {
            numerator: tallies.reduce((sum, tally) => sum + tally.hinted, 0),
            denominator: toCount(current.games),
          },
          guesses: guessCounts(tallies),
          returning: {
            numerator: toCount(current.returning),
            denominator: toCount(current.players),
          },
          puzzles,
          funnel,
        };
      }),
    );
  }

  /** `dailyGameTags` is each daily game's link tag, by the work type it plays. */
  async getDashboard(
    range: MetricsRange,
    dailyGameTags: ReadonlyMap<WorkType, string>,
  ): Promise<AdminDashboard> {
    const window = rangeWindow(range);

    const [
      pulse,
      buckets,
      clubStatus,
      contribution,
      newUserActivation,
      discussion,
      works,
      busiestClubs,
      newestClubs,
      mostActivePeople,
      newestPeople,
      feed,
      acquisition,
      dailyGames,
    ] = await Promise.all([
      this.getPulse(window),
      this.getActivityBuckets(window),
      this.getClubStatus(),
      this.getContribution(),
      this.getActivation(window.since),
      this.getDiscussion(window.since),
      this.getWorkLeaderboards(window.since),
      MetricsRepository.getBusiestClubs(window.since, LEADERBOARD_LIMIT).then((rows) =>
        this.toClubRows(rows),
      ),
      MetricsRepository.getNewestClubs(window.since, LEADERBOARD_LIMIT).then((rows) =>
        this.toClubRows(rows),
      ),
      MetricsRepository.getMostActivePeople(window.since, LEADERBOARD_LIMIT),
      MetricsRepository.getNewestPeople(window.since, LEADERBOARD_LIMIT),
      this.getFeed(),
      this.getAcquisition(window.since),
      this.getDailyGames(window, dailyGameTags),
    ]);

    return {
      generatedAt: window.now.toISOString(),
      range,
      pulse,
      activity: { unit: window.unit, buckets },
      health: { contribution, newUserActivation, discussion, clubStatus },
      works,
      clubs: { busiest: busiestClubs, newest: newestClubs },
      people: {
        mostActive: mostActivePeople.map((row) => this.toPersonRow(row)),
        newest: newestPeople.map((row) => this.toPersonRow(row)),
      },
      feed,
      acquisition,
      dailyGames,
    };
  }

  /**
   * The fixed-window numbers the daily snapshot preserves. Sign-ins and
   * unverified accounts are not reconstructible after the fact — sessions are
   * deleted as they expire — so anything not captured on the day is gone.
   */
  private async getSnapshotMetrics(): Promise<SnapshotMetrics> {
    const now = new Date();
    const since7 = daysAgo(7, now.getTime());
    const since30 = daysAgo(30, now.getTime());

    const [scalars, week, month, newUserActivation, clubStatus] = await Promise.all([
      MetricsRepository.getSiteTotals(since7, since30),
      MetricsRepository.countActivity(since7, now),
      MetricsRepository.countActivity(since30, now),
      this.getActivation(since30),
      this.getClubStatus(),
    ]);

    return {
      totals: {
        users: toCount(scalars.users),
        clubs: toCount(scalars.clubs),
        reviews: toCount(scalars.reviews),
      },
      engagedUsers: { last7Days: toCount(week.users), last30Days: toCount(month.users) },
      loggedInUsers: {
        last7Days: toCount(scalars.logged_in_7),
        last30Days: toCount(scalars.logged_in_30),
      },
      activeClubs: { last7Days: toCount(week.clubs), last30Days: toCount(month.clubs) },
      health: {
        newUserActivation,
        unverifiedUsers: toCount(scalars.users) - toCount(scalars.verified_users),
        dormantClubs: {
          numerator: clubStatus.dormant,
          denominator: clubStatus.active + clubStatus.quiet + clubStatus.dormant,
        },
      },
    };
  }

  /** Records today's metrics. */
  async captureSnapshot(): Promise<{ capturedOn: string; metrics: SnapshotMetrics }> {
    const metrics = await this.getSnapshotMetrics();
    const capturedOn = toIsoDate(new Date());

    await MetricsRepository.saveSnapshot(capturedOn, metrics);

    return { capturedOn, metrics };
  }

  /**
   * Snapshot history over the range, oldest first.
   *
   * Rows are parsed with the deliberately narrow {@link snapshotHistoryMetricsSchema}
   * and any row that fails is skipped rather than failing the request — one
   * malformed historical snapshot should not take down the dashboard.
   */
  async getSnapshots(range: MetricsRange): Promise<SnapshotHistoryPoint[]> {
    const { since } = rangeWindow(range);

    const rows = await MetricsRepository.getSnapshots(since);

    return rows.flatMap((row) => {
      const parsed = snapshotHistoryMetricsSchema.safeParse(row.metrics);
      if (!parsed.success) {
        console.warn(`Skipping unparseable metric_snapshot for ${row.captured_on}`);
        return [];
      }
      return [{ capturedOn: row.captured_on, metrics: parsed.data }];
    });
  }
}

export default new MetricsService();
