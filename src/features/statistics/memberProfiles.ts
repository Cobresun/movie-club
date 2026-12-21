import { isDefined } from "../../../lib/checks/checks.js";
import { type Member } from "../../../lib/types/club";
import { type CategorySource } from "./categorySources";
import {
  computeCategoryStats,
  computeClubCurmudgeons,
  computeGuiltyPleasures,
  computeMemberLeaderboard,
  computePickerLeaderboard,
  computeTasteSimilarity,
  rankCategoriesByScore,
} from "./statsComputers";
import {
  type CategoryStats,
  type MemberLeaderboardEntry,
  type MemberPairSimilarity,
  type PickerLeaderboardEntry,
  type ScoreOutlier,
  type WorkStatsData,
} from "./types";

export interface MemberProfile extends MemberLeaderboardEntry {
  badges: { label: string; positive: boolean }[];
  picks?: PickerLeaderboardEntry;
  favoriteCategory?: CategoryStats;
  leastFavoriteCategory?: CategoryStats;
  /** The other members this one scores most and least like. They differ. */
  closest?: MemberPairSimilarity;
  furthest?: MemberPairSimilarity;
  /** Works only this member loved. */
  guiltyPleasures: ScoreOutlier[];
  /** Works only this member disliked. */
  curmudgeonMoments: ScoreOutlier[];
}

/** Everything the page says about each member who has scored, highest scorer first. */
export function computeMemberProfiles(
  workData: WorkStatsData[],
  members: Member[],
  {
    categorySource,
    ranksPickers,
  }: { categorySource: CategorySource | undefined; ranksPickers: boolean },
): MemberProfile[] {
  const leaderboard = computeMemberLeaderboard(workData, members);
  const pickers = ranksPickers ? computePickerLeaderboard(workData, members) : [];
  const guiltyPleasures = computeGuiltyPleasures(workData, members);
  const curmudgeons = computeClubCurmudgeons(workData, members);

  return leaderboard.map((entry, index) => {
    const { id } = entry.member;
    const badges: MemberProfile["badges"] = [];
    if (leaderboard.length > 1) {
      if (index === 0) badges.push({ label: "The Softie", positive: true });
      if (index === leaderboard.length - 1) badges.push({ label: "The Hater", positive: false });
    }
    if (pickers.length > 1) {
      if (pickers[0].member.id === id) badges.push({ label: "Best Taste", positive: true });
      if (pickers[pickers.length - 1].member.id === id) {
        badges.push({ label: "Worst Taste", positive: false });
      }
    }

    const categories = isDefined(categorySource)
      ? rankCategoriesByScore(computeCategoryStats(workData, categorySource.of, id))
      : [];
    const { mostSimilar, leastSimilar } = computeTasteSimilarity(workData, members, id);

    return {
      ...entry,
      badges,
      picks: pickers.find((picker) => picker.member.id === id),
      favoriteCategory: categories.at(0),
      leastFavoriteCategory: categories.length > 1 ? categories.at(-1) : undefined,
      closest: mostSimilar ?? undefined,
      furthest:
        isDefined(leastSimilar) && leastSimilar.memberB.id !== mostSimilar?.memberB.id
          ? leastSimilar
          : undefined,
      guiltyPleasures: guiltyPleasures.find((one) => one.member.id === id)?.movies ?? [],
      curmudgeonMoments: curmudgeons.find((one) => one.member.id === id)?.movies ?? [],
    };
  });
}
