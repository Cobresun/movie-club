import { type WorkSimilarityScorer } from "../types";
import { asGame, gameReleaseYear } from "./data";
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
const GAME_FIELD_WEIGHTS = {
  developer: 5,
  genre: 3,
  platform: 1,
  era: 1,
} as const;

export const makeGameSimilarity = (
  corpus: readonly (WorkDataSummary | undefined)[],
): WorkSimilarityScorer => {
  const developerIdf = buildIdf(corpus, (d) => asGame(d)?.developers ?? []);
  const genreIdf = buildIdf(corpus, (d) => asGame(d)?.genres ?? []);
  const platformIdf = buildIdf(corpus, (d) => asGame(d)?.platforms ?? []);
  const totalWeight = sum(Object.values(GAME_FIELD_WEIGHTS));

  return (target, candidate) => {
    const a = asGame(target);
    const b = asGame(candidate);
    if (!isDefined(a) || !isDefined(b)) return 0;
    const weighted =
      GAME_FIELD_WEIGHTS.developer * weightedJaccard(a.developers, b.developers, developerIdf) +
      GAME_FIELD_WEIGHTS.genre * weightedJaccard(a.genres, b.genres, genreIdf) +
      GAME_FIELD_WEIGHTS.platform * weightedJaccard(a.platforms, b.platforms, platformIdf) +
      GAME_FIELD_WEIGHTS.era *
        proximityDecay(gameReleaseYear(a), gameReleaseYear(b), ERA_HALF_LIFE_YEARS);
    return weighted / totalWeight;
  };
};
