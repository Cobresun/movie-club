import { type Component } from "vue";

import { hasElements, isDefined } from "../../../lib/checks/checks.js";
import { type Member } from "../../../lib/types/club";
import { type DailyGameStanding } from "../../../lib/types/dailyGame";
import { ClubType } from "../../../lib/types/generated/db";
import {
  bookAuthors,
  computeClubConsensus,
  computeMemberLeaderboard,
  computePickerLeaderboard,
  computeTasteSimilarity,
  computeTopDirectors,
  computeTopNames,
  gameDevelopers,
  type PersonStats,
} from "../statistics/statsComputers";
import { isMovieStats, type WorkStatsData } from "../statistics/types";
import ClosestMatchesCard from "./components/cards/ClosestMatchesCard.vue";
import CriticsCard from "./components/cards/CriticsCard.vue";
import DailyGameCard from "./components/cards/DailyGameCard.vue";
import DecadesCard from "./components/cards/DecadesCard.vue";
import DivisiveCard from "./components/cards/DivisiveCard.vue";
import HotTakesCard from "./components/cards/HotTakesCard.vue";
import IntroCard from "./components/cards/IntroCard.vue";
import MonthCard from "./components/cards/MonthCard.vue";
import PersonCard from "./components/cards/PersonCard.vue";
import PickersCard from "./components/cards/PickersCard.vue";
import RankedWorksCard from "./components/cards/RankedWorksCard.vue";
import RecapCard from "./components/cards/RecapCard.vue";
import ScoresCard from "./components/cards/ScoresCard.vue";
import TasteTwinsCard from "./components/cards/TasteTwinsCard.vue";
import VolumeCard from "./components/cards/VolumeCard.vue";
import WallCard from "./components/cards/WallCard.vue";
import {
  activeMembers,
  computeBusiestMonth,
  computeClosestMatches,
  computeDecades,
  computeHotTakes,
  computePicks,
  computeScoreSpread,
} from "./wrapped";
import { chunk } from "@/common/chunk";
import { clubTypeConfig, clubTypeStats } from "@/common/clubType";
import { asAlbum } from "@/common/clubType/album/data";
import { DAILY_GAME_NAME } from "@/common/clubType/dailyGame";
import { asVideoGame } from "@/common/clubType/videoGame/data";
import { countLabel } from "@/common/countLabel";
import { asBook, asMovie, formatRuntime } from "@/common/workDisplay";

export type WrappedTone = "plum" | "navy" | "butter" | "forest" | "blush" | "sky" | "tomato";

/** What a card needs of a work to show its poster. */
export type PosterWork = Pick<WorkStatsData, "id" | "title" | "imageUrl">;

/** One year of one club, assembled once by WrappedView for every card builder. */
export interface WrappedContext {
  year: number;
  clubType: ClubType;
  /** Oldest review first. */
  workData: WorkStatsData[];
  members: Member[];
  /** How members did at the daily game, best first; empty where there is none to show. */
  dailyGameStandings: DailyGameStanding[];
}

/**
 * A slot in a club type's Wrapped. `cards` returns the props for each card the
 * slot contributes: none when the year lacks the data for it, several when a
 * list is too long for one card.
 */
interface WrappedCardDef {
  key: string;
  /** Names the card for screen readers and its place in the progress bar. */
  label: string;
  /** The line the card opens on, which the rest of it answers. */
  headline: (ctx: WrappedContext) => string;
  tone: WrappedTone;
  component: Component;
  cards: (ctx: WrappedContext) => Record<string, unknown>[];
}

export interface WrappedCard {
  id: string;
  label: string;
  headline: string;
  tone: WrappedTone;
  component: Component;
  props: Record<string, unknown>;
}

// How many rows of each list fit on one card before it continues on the next.
const HOT_TAKES_PER_CARD = 5;
const MATCHES_PER_CARD = 5;
/** "Most divisive" is only a superlative when there was something to compare. */
const MIN_WORKS_FOR_DIVISIVE = 2;
/** A "most-watched" director needs to have been watched more than once. */
const MIN_PERSON_WORKS = 2;
/** One work is not a busy month, nor one pick a track record. */
const MIN_WORKS_FOR_MONTH = 2;
const MIN_PICKS = 2;
/** Fewer posters than this is the intro's fan again, not a wall. */
const MIN_WORKS_FOR_WALL = 6;
/** Below these, a spread of scores or an average is only a handful of numbers. */
const MIN_WORKS_FOR_SPREAD = 5;
const MIN_SCORES_FOR_CRITIC = 3;
/** With one work, the recap would repeat the intro. */
const MIN_WORKS_FOR_RECAP = 2;
const INTRO_POSTERS = 5;
const RUNNERS_UP = 2;
const MAX_PLAYERS = 6;

/** Splits a list into cards as evenly as it goes, so the last one is never nearly empty. */
function paginate<T>(items: T[], perCard: number): T[][] {
  const cardCount = Math.ceil(items.length / perCard);
  return chunk(items, Math.ceil(items.length / cardCount));
}

const countNoun = (ctx: WrappedContext): string =>
  clubTypeStats(ctx.clubType).pluralNoun.toLowerCase();

/** "1 movie", "12 episodes": a count in the club's own noun. */
const workCount = (ctx: WrappedContext, count: number): string =>
  countLabel(count, clubTypeConfig(ctx.clubType).noun, countNoun(ctx));

/** How much of something (minutes, pages) each work took, where that is known. */
type Amount = (work: WorkStatsData) => number | undefined;

const runtimeMinutes: Amount = (work) => asMovie(work.externalData)?.runtime;
const pageCount: Amount = (work) => asBook(work.externalData)?.numberOfPages;

const total = (ctx: WrappedContext, amount: Amount): number =>
  ctx.workData.reduce((sum, work) => sum + (amount(work) ?? 0), 0);

const intro: WrappedCardDef = {
  key: "intro",
  label: "Club Wrapped",
  headline: (ctx) => `Your year in ${countNoun(ctx)} is ready.`,
  tone: "plum",
  component: IntroCard,
  cards: (ctx) => [
    {
      year: ctx.year,
      posters: ctx.workData.slice(0, INTRO_POSTERS),
      workCount: ctx.workData.length,
      countLabel: clubTypeStats(ctx.clubType).countLabel,
      memberCount: activeMembers(ctx.workData, ctx.members).length,
    },
  ],
};

const busiestMonth: WrappedCardDef = {
  key: "busiest-month",
  label: "Busiest month",
  headline: () => "Your biggest month was",
  tone: "navy",
  component: MonthCard,
  cards: (ctx) => {
    const busiest = computeBusiestMonth(ctx.workData);
    if (!isDefined(busiest) || busiest.count < MIN_WORKS_FOR_MONTH) return [];
    return [
      {
        month: busiest.month,
        days: busiest.days,
        detail: `${busiest.count} of the year's ${workCount(ctx, ctx.workData.length)}.`,
      },
    ];
  },
};

const wall: WrappedCardDef = {
  key: "wall",
  label: "The whole year",
  headline: (ctx) => `Everything you ${clubTypeConfig(ctx.clubType).finishedVerb}.`,
  tone: "forest",
  component: WallCard,
  cards: (ctx) =>
    ctx.workData.length < MIN_WORKS_FOR_WALL
      ? []
      : [{ works: ctx.workData, count: workCount(ctx, ctx.workData.length) }],
};

const scoreSpread: WrappedCardDef = {
  key: "scores",
  label: "How you scored",
  headline: () => "How you scored the year.",
  tone: "blush",
  component: ScoresCard,
  cards: (ctx) => {
    const spread = computeScoreSpread(ctx.workData);
    if (!isDefined(spread) || ctx.workData.length < MIN_WORKS_FOR_SPREAD) return [];
    return [{ ...spread }];
  },
};

const critics: WrappedCardDef = {
  key: "critics",
  label: "Softest and toughest critics",
  headline: () => "Same club, very different scorecards.",
  tone: "plum",
  component: CriticsCard,
  cards: (ctx) => {
    const ranked = computeMemberLeaderboard(ctx.workData, ctx.members).filter(
      (entry) => entry.reviewCount >= MIN_SCORES_FOR_CRITIC,
    );
    const softest = ranked.at(0);
    const toughest = ranked.at(-1);
    if (!isDefined(softest) || !isDefined(toughest)) return [];
    if (softest.averageScore === toughest.averageScore) return [];
    return [
      {
        softest: {
          title: "Biggest softie",
          member: softest.member,
          average: softest.averageScore,
        },
        toughest: {
          title: "Toughest crowd",
          member: toughest.member,
          average: toughest.averageScore,
        },
      },
    ];
  },
};

const bestPicker: WrappedCardDef = {
  key: "best-picker",
  label: "Best picker",
  headline: () => "Whose picks landed best? Take a bow,",
  tone: "navy",
  component: PickersCard,
  cards: (ctx) => {
    const [winner, ...others] = computePickerLeaderboard(ctx.workData, ctx.members).filter(
      (picker) => picker.pickCount >= MIN_PICKS,
    );
    if (!hasElements(others)) return [];
    return [{ winner, runnersUp: others.slice(0, RUNNERS_UP) }];
  },
};

const dailyGame: WrappedCardDef = {
  key: "daily-game",
  label: DAILY_GAME_NAME,
  headline: () => `Your ${DAILY_GAME_NAME} champion is`,
  tone: "sky",
  component: DailyGameCard,
  cards: (ctx) => {
    const players = ctx.dailyGameStandings
      .filter((standing) => standing.solved > 0)
      .flatMap((standing) => {
        const member = ctx.members.find(({ id }) => id === standing.memberId);
        return isDefined(member) ? [{ ...standing, member }] : [];
      });
    return hasElements(players) ? [{ players: players.slice(0, MAX_PLAYERS) }] : [];
  },
};

const topPicks: WrappedCardDef = {
  key: "top-picks",
  label: "Top picks",
  headline: () => "And the top billing goes to",
  tone: "plum",
  component: RankedWorksCard,
  cards: (ctx) => {
    const { top } = computePicks(ctx.workData);
    return top.length > 0 ? [{ works: top }] : [];
  },
};

const bottomPicks: WrappedCardDef = {
  key: "bottom-picks",
  label: "Bottom picks",
  headline: () => "We don't talk about these.",
  tone: "blush",
  component: RankedWorksCard,
  cards: (ctx) => {
    const { bottom } = computePicks(ctx.workData);
    return bottom.length > 0 ? [{ works: bottom }] : [];
  },
};

const mostDivisive: WrappedCardDef = {
  key: "most-divisive",
  label: "Most divisive",
  headline: () => "Nobody could agree on this one.",
  tone: "butter",
  component: DivisiveCard,
  cards: (ctx) => {
    if (ctx.workData.length < MIN_WORKS_FOR_DIVISIVE) return [];
    const entry = computeClubConsensus(ctx.workData, ctx.members).mostDivisive.at(0);
    if (!isDefined(entry) || entry.stdDev === 0) return [];
    return [
      {
        title: entry.title,
        imageUrl: entry.imageUrl,
        average: entry.average,
        spread: entry.stdDev,
        scores: entry.scores,
      },
    ];
  },
};

const hotTakes: WrappedCardDef = {
  key: "hot-takes",
  label: "Hot takes",
  headline: () => "Hot takes, still warm.",
  tone: "tomato",
  component: HotTakesCard,
  cards: (ctx) =>
    paginate(computeHotTakes(ctx.workData, ctx.members), HOT_TAKES_PER_CARD).map((takes) => ({
      takes,
    })),
};

const tasteTwins: WrappedCardDef = {
  key: "taste-twins",
  label: "Who agreed with whom",
  headline: () => "Some of you share a brain.",
  tone: "sky",
  component: TasteTwinsCard,
  cards: (ctx) => {
    const { mostSimilar, leastSimilar } = computeTasteSimilarity(ctx.workData, ctx.members);
    if (!isDefined(mostSimilar)) return [];
    // A two-member club has one pair, which would be both twins and opposites.
    const samePair =
      isDefined(leastSimilar) &&
      leastSimilar.memberA.id === mostSimilar.memberA.id &&
      leastSimilar.memberB.id === mostSimilar.memberB.id;
    return [
      {
        twins: mostSimilar,
        opposites: samePair ? undefined : (leastSimilar ?? undefined),
        countNoun: countNoun(ctx),
      },
    ];
  },
};

const closestMatches: WrappedCardDef = {
  key: "closest-matches",
  label: "Closest matches",
  headline: () => "Who to call when you want to be agreed with.",
  tone: "forest",
  component: ClosestMatchesCard,
  // Leave out the pair the taste-twins card just showed; in a two-member club
  // that is the only pair, so the card disappears.
  cards: (ctx) => {
    const { mostSimilar: twins } = computeTasteSimilarity(ctx.workData, ctx.members);
    const twinIds = new Set([twins?.memberA.id, twins?.memberB.id]);
    const matches = computeClosestMatches(ctx.workData, ctx.members).filter(
      (match) => !(twinIds.has(match.member.id) && twinIds.has(match.match.id)),
    );
    return paginate(matches, MATCHES_PER_CARD).map((cardMatches) => ({ matches: cardMatches }));
  },
};

function personCard(
  ctx: WrappedContext,
  person: PersonStats | undefined,
  namesOf: (work: WorkStatsData) => readonly string[],
): Record<string, unknown>[] {
  if (!isDefined(person) || person.workCount < MIN_PERSON_WORKS) return [];
  return [
    {
      name: person.name,
      imageUrl: person.profileImageUrl,
      workCount: person.workCount,
      countNoun: countNoun(ctx),
      averageScore: person.averageScore,
      works: ctx.workData.filter((work) => namesOf(work).includes(person.name)),
    },
  ];
}

/** The longest work, unless there was only one to choose from. */
function longestWork(ctx: WrappedContext, amount: Amount, format: (value: number) => string) {
  if (ctx.workData.length < 2) return undefined;
  const amounts = ctx.workData.map((work) => amount(work) ?? 0);
  const longest = Math.max(...amounts);
  const index = amounts.indexOf(longest);
  return { index, title: ctx.workData[index].title, amount: format(longest) };
}

const hoursWatched: WrappedCardDef = {
  key: "hours-watched",
  label: "Time together",
  headline: () => "That's a lot of time in the dark.",
  tone: "butter",
  component: VolumeCard,
  cards: (ctx) => {
    const minutes = total(ctx, runtimeMinutes);
    if (minutes === 0) return [];
    const days = minutes / (60 * 24);
    const movies = workCount(ctx, ctx.workData.length);
    return [
      {
        value: Math.round(minutes / 60),
        unit: "hours watched",
        detail:
          days >= 1
            ? `${movies}, or ${days.toFixed(1)} days of non-stop viewing.`
            : `Across ${movies}.`,
        blocks: ctx.workData.map((work) => runtimeMinutes(work) ?? 0),
        longest: longestWork(ctx, runtimeMinutes, formatRuntime),
      },
    ];
  },
};

const pagesRead: WrappedCardDef = {
  key: "pages-read",
  label: "Time together",
  headline: () => "That's a lot of pages turned.",
  tone: "butter",
  component: VolumeCard,
  cards: (ctx) => {
    const pages = total(ctx, pageCount);
    if (pages === 0) return [];
    return [
      {
        value: pages,
        unit: "pages read",
        detail: `Across ${workCount(ctx, ctx.workData.length)}.`,
        blocks: ctx.workData.map((work) => pageCount(work) ?? 0),
        longest: longestWork(ctx, pageCount, (count) => countLabel(count, "page")),
      },
    ];
  },
};

/** Which decades the year's works came out in, for a type whose works carry a release year. */
function decadesCard(releaseYear: (work: WorkStatsData) => number | undefined): WrappedCardDef {
  return {
    key: "decades",
    label: "Decades",
    headline: () => "You didn't stay in one decade.",
    tone: "sky",
    component: DecadesCard,
    cards: (ctx) => {
      const dated = ctx.workData
        .map((work) => ({
          title: work.title,
          imageUrl: work.imageUrl,
          year: releaseYear(work) ?? Number.NaN,
        }))
        .filter((work) => !Number.isNaN(work.year));
      const decades = computeDecades(dated.map((work) => work.year));
      if (decades.length < 2) return [];
      const oldest = dated.reduce((first, work) => (work.year < first.year ? work : first));
      return [{ oldest, decades }];
    },
  };
}

/** The year of an ISO date; NaN when there is none. */
const isoYear = (date: string | undefined): number => Number.parseInt(date ?? "", 10);

const movieDecades = decadesCard((work) => isoYear(asMovie(work.externalData)?.release_date));
const bookDecades = decadesCard((work) => asBook(work.externalData)?.firstPublishYear);
const gameDecades = decadesCard((work) => isoYear(asVideoGame(work.externalData)?.releaseDate));
const albumDecades = decadesCard((work) => asAlbum(work.externalData)?.releaseYear);

const movieDirectors = (work: WorkStatsData): readonly string[] =>
  asMovie(work.externalData)?.directors.map((director) => director.name) ?? [];

const topDirector: WrappedCardDef = {
  key: "top-director",
  label: "Most-watched director",
  headline: () => "You kept coming back to",
  tone: "navy",
  component: PersonCard,
  cards: (ctx) =>
    personCard(ctx, computeTopDirectors(ctx.workData.filter(isMovieStats)).at(0), movieDirectors),
};

const topAuthor: WrappedCardDef = {
  key: "top-author",
  label: "Most-read author",
  headline: () => "You kept coming back to",
  tone: "navy",
  component: PersonCard,
  cards: (ctx) => personCard(ctx, computeTopNames(ctx.workData, bookAuthors).at(0), bookAuthors),
};

const topDeveloper: WrappedCardDef = {
  key: "top-developer",
  label: "Most-played developer",
  headline: () => "You kept coming back to",
  tone: "navy",
  component: PersonCard,
  cards: (ctx) =>
    personCard(ctx, computeTopNames(ctx.workData, gameDevelopers).at(0), gameDevelopers),
};

interface RecapStat {
  value: string;
  label: string;
}

/** The whole year on one card, the one to send. `volume` is how much the club got through. */
function recapCard(volume: (ctx: WrappedContext) => RecapStat | undefined): WrappedCardDef {
  return {
    key: "recap",
    label: "The recap",
    headline: (ctx) => `${ctx.year} in ${countNoun(ctx)}, wrapped.`,
    tone: "tomato",
    component: RecapCard,
    cards: (ctx) => {
      if (ctx.workData.length < MIN_WORKS_FOR_RECAP) return [];
      const spread = computeScoreSpread(ctx.workData);
      return [
        {
          works: ctx.workData,
          stats: [
            { value: String(ctx.workData.length), label: countNoun(ctx) },
            volume(ctx),
            isDefined(spread)
              ? { value: spread.average.toFixed(1), label: "average score" }
              : undefined,
          ].filter(isDefined),
          top: computePicks(ctx.workData).top,
          cast: activeMembers(ctx.workData, ctx.members),
        },
      ];
    },
  };
}

const scoresGiven = (ctx: WrappedContext): RecapStat | undefined => {
  const spread = computeScoreSpread(ctx.workData);
  return isDefined(spread) ? { value: String(spread.count), label: "scores given" } : undefined;
};

const movieRecap = recapCard((ctx) => ({
  value: String(Math.round(total(ctx, runtimeMinutes) / 60)),
  label: "hours",
}));
const bookRecap = recapCard((ctx) => ({
  value: total(ctx, pageCount).toLocaleString("en-US"),
  label: "pages",
}));
const scoresRecap = recapCard(scoresGiven);

/** What the members made of it, and of each other: the same for every club type. */
const verdicts: WrappedCardDef[] = [
  scoreSpread,
  critics,
  mostDivisive,
  hotTakes,
  tasteTwins,
  closestMatches,
  dailyGame,
  bottomPicks,
  bestPicker,
  topPicks,
];

/** The card order per club type: what the club got through, then the verdicts on it. */
const WRAPPED_DECKS: Record<ClubType, WrappedCardDef[]> = {
  [ClubType.MOVIE]: [
    intro,
    busiestMonth,
    hoursWatched,
    wall,
    movieDecades,
    topDirector,
    ...verdicts,
    movieRecap,
  ],
  [ClubType.BOOK]: [
    intro,
    busiestMonth,
    pagesRead,
    wall,
    bookDecades,
    topAuthor,
    ...verdicts,
    bookRecap,
  ],
  [ClubType.TV]: [intro, busiestMonth, wall, ...verdicts, scoresRecap],
  [ClubType.VIDEO_GAME]: [
    intro,
    busiestMonth,
    wall,
    gameDecades,
    topDeveloper,
    ...verdicts,
    scoresRecap,
  ],
  [ClubType.ALBUM]: [intro, busiestMonth, wall, albumDecades, ...verdicts, scoresRecap],
};

function buildCards(def: WrappedCardDef, ctx: WrappedContext): WrappedCard[] {
  const cards = def.cards(ctx);
  return cards.map((props, index) => ({
    id: cards.length > 1 ? `${def.key}-${index + 1}` : def.key,
    label: cards.length > 1 ? `${def.label} (${index + 1} of ${cards.length})` : def.label,
    headline: def.headline(ctx),
    tone: def.tone,
    component: def.component,
    props,
  }));
}

export function buildWrappedDeck(ctx: WrappedContext): WrappedCard[] {
  return WRAPPED_DECKS[ctx.clubType].flatMap((def) => buildCards(def, ctx));
}
