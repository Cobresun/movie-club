import { type WorkSimilarityScorer } from "../types";
import { asVideoGame, videoGameReleaseYear } from "./data";
import { isDefined } from "@/../lib/checks/checks";
import {
  buildIdf,
  ERA_HALF_LIFE_YEARS,
  proximityDecay,
  sum,
  weightedJaccard,
} from "@/../lib/similarity";
import { type WorkDataSummary } from "@/../lib/types/lists";

// A shared studio dominates, genre is secondary, and sharing a platform or an
// era is a gentle nudge: nearly every game of a generation shares a console.
const VIDEO_GAME_FIELD_WEIGHTS = {
  developer: 5,
  genre: 3,
  platform: 1,
  era: 1,
} as const;

export const makeVideoGameSimilarity = (
  corpus: readonly (WorkDataSummary | undefined)[],
): WorkSimilarityScorer => {
  const developerIdf = buildIdf(corpus, (d) => asVideoGame(d)?.developers ?? []);
  const genreIdf = buildIdf(corpus, (d) => asVideoGame(d)?.genres ?? []);
  const platformIdf = buildIdf(corpus, (d) => asVideoGame(d)?.platforms ?? []);
  const totalWeight = sum(Object.values(VIDEO_GAME_FIELD_WEIGHTS));

  return (target, candidate) => {
    const a = asVideoGame(target);
    const b = asVideoGame(candidate);
    if (!isDefined(a) || !isDefined(b)) return 0;
    const weighted =
      VIDEO_GAME_FIELD_WEIGHTS.developer *
        weightedJaccard(a.developers, b.developers, developerIdf) +
      VIDEO_GAME_FIELD_WEIGHTS.genre * weightedJaccard(a.genres, b.genres, genreIdf) +
      VIDEO_GAME_FIELD_WEIGHTS.platform * weightedJaccard(a.platforms, b.platforms, platformIdf) +
      VIDEO_GAME_FIELD_WEIGHTS.era *
        proximityDecay(videoGameReleaseYear(a), videoGameReleaseYear(b), ERA_HALF_LIFE_YEARS);
    return weighted / totalWeight;
  };
};
