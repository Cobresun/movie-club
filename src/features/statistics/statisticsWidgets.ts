import { type Component } from "vue";

import { hasElements } from "../../../lib/checks/checks.js";
import { type Member } from "../../../lib/types/club.js";
import { ClubType } from "../../../lib/types/generated/db";
import { CATEGORY_SOURCES } from "./categorySources";
import AuthorLeaderboardWidget from "./components/AuthorLeaderboardWidget.vue";
import CategoryWidget from "./components/CategoryWidget.vue";
import MembersWidget from "./components/MembersWidget.vue";
import OverviewWidget from "./components/OverviewWidget.vue";
import PeopleWidget from "./components/PeopleWidget.vue";
import RankingsWidget from "./components/RankingsWidget.vue";
import ScoreChartsWidget from "./components/ScoreChartsWidget.vue";
import TasteSimilarityWidget from "./components/TasteSimilarityWidget.vue";
import TmdbDeviationWidget from "./components/TmdbDeviationWidget.vue";
import { type BookData, type HistogramData, type MovieData, type WorkStatsData } from "./types";

/**
 * Everything a statistics widget might need, assembled once by InsightsView and
 * handed to each widget's `props` builder. `movieData` / `bookData` are the
 * club-type-narrowed slices; widgets that only apply to one media type read
 * from those (see {@link STAT_SECTIONS}).
 */
export interface StatWidgetContext {
  workData: WorkStatsData[];
  movieData: MovieData[];
  bookData: BookData[];
  members: Member[];
  histogramData: HistogramData[];
  clubType: ClubType;
  /** The signed-in viewer, when there is one. Widgets that offer a "you" scope
   * read it; it is undefined on the public shared page and for non-members. */
  currentUserId?: string;
}

/**
 * A single widget slot on the statistics page. `props` derives the widget's
 * props from the shared context; the optional `visible` gate handles data-driven
 * conditions (e.g. member count) that club type alone doesn't capture.
 */
export interface StatWidgetDef {
  /** Stable key for the `v-for` render. */
  key: string;
  component: Component;
  props: (ctx: StatWidgetContext) => Record<string, unknown>;
  visible?: (ctx: StatWidgetContext) => boolean;
  /** Takes a whole row on desktop, where widgets otherwise sit in pairs. */
  wide?: boolean;
}

/** A titled run of widgets answering one question about the club. */
export interface StatSection {
  key: string;
  /** Absent on the opening section, which the page title already heads. */
  title?: string;
  widgets: StatWidgetDef[];
  /** Hides the section, title included, when its widgets have nothing to show. */
  visible?: (ctx: StatWidgetContext) => boolean;
}

/** Comparison stats only make sense once the club has enough members. */
const hasMoreThan =
  (count: number) =>
  (ctx: StatWidgetContext): boolean =>
    ctx.members.length > count;

const overview: StatSection = {
  key: "overview",
  widgets: [
    {
      key: "overview",
      component: OverviewWidget,
      props: (ctx) => ({
        workData: ctx.workData,
        clubType: ctx.clubType,
        currentUserId: ctx.currentUserId,
      }),
      wide: true,
    },
  ],
};

const rankingsWidget: StatWidgetDef = {
  key: "rankings",
  component: RankingsWidget,
  props: (ctx) => ({ workData: ctx.workData, members: ctx.members, clubType: ctx.clubType }),
};

const scoring = ({ ranksPickers }: { ranksPickers: boolean }): StatSection => ({
  key: "scoring",
  title: "How we score",
  widgets: [
    {
      key: "members",
      component: MembersWidget,
      props: (ctx) => ({
        workData: ctx.workData,
        members: ctx.members,
        clubType: ctx.clubType,
        currentUserId: ctx.currentUserId,
        ranksPickers,
      }),
      visible: hasMoreThan(1),
      wide: true,
    },
    {
      key: "taste-similarity",
      component: TasteSimilarityWidget,
      props: (ctx) => ({ workData: ctx.workData, members: ctx.members }),
      visible: hasMoreThan(2),
    },
    {
      key: "score-charts",
      component: ScoreChartsWidget,
      props: (ctx) => ({
        workData: ctx.workData,
        members: ctx.members,
        histogramData: ctx.histogramData,
      }),
    },
  ],
});

const categoryWidget: StatWidgetDef = {
  key: "categories",
  component: CategoryWidget,
  props: (ctx) => ({
    workData: ctx.workData,
    source: CATEGORY_SOURCES[ctx.clubType],
    clubType: ctx.clubType,
  }),
};

/**
 * The page's sections per club type, in reading order: how much the club got
 * through, what it thought of it, how its members compare, and what kind of
 * thing it tends to pick. Adding a club type means adding one entry here
 * rather than sprinkling `v-if="isMovieClub"` branches through InsightsView.
 * Feature-local — it wires up statistics components, so it must not live in
 * `src/common/clubType/` (that would invert the common → feature dependency;
 * see code-quality.md).
 */
export const STAT_SECTIONS: Record<ClubType, StatSection[]> = {
  [ClubType.MOVIE]: [
    overview,
    {
      key: "works",
      title: "Highs and lows",
      widgets: [
        rankingsWidget,
        {
          key: "tmdb-deviation",
          component: TmdbDeviationWidget,
          props: (ctx) => ({ movieData: ctx.movieData }),
        },
      ],
    },
    scoring({ ranksPickers: true }),
    {
      key: "tastes",
      title: "Genres and people",
      widgets: [
        categoryWidget,
        {
          key: "people",
          component: PeopleWidget,
          props: (ctx) => ({ movieData: ctx.movieData }),
        },
      ],
      visible: (ctx) =>
        ctx.movieData.some(
          ({ genres, externalData }) => hasElements(genres) || hasElements(externalData.directors),
        ),
    },
  ],
  [ClubType.BOOK]: [
    overview,
    { key: "works", title: "Highs and lows", widgets: [rankingsWidget] },
    scoring({ ranksPickers: true }),
    {
      key: "tastes",
      title: "Subjects and authors",
      widgets: [
        categoryWidget,
        {
          key: "authors",
          component: AuthorLeaderboardWidget,
          props: (ctx) => ({ bookData: ctx.bookData }),
        },
      ],
      visible: (ctx) =>
        ctx.bookData.some(
          ({ externalData }) =>
            hasElements(externalData?.subjects) || hasElements(externalData?.authors),
        ),
    },
  ],
  // Score-based widgets only: every media-specific widget here reads movie or
  // book metadata. The TV equivalents (best and worst episode, score across a
  // season, guest-star leaderboards) are their own piece of work.
  [ClubType.TV]: [
    overview,
    { key: "works", title: "Highs and lows", widgets: [rankingsWidget] },
    // An episode carries whoever added its show, not a pick of its own.
    scoring({ ranksPickers: false }),
  ],
};
