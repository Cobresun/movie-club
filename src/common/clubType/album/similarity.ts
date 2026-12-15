import { type WorkSimilarityScorer } from "../types";
import { asAlbum } from "./data";
import { isDefined } from "@/../lib/checks/checks";
import {
  buildIdf,
  ERA_HALF_LIFE_YEARS,
  proximityDecay,
  sum,
  weightedJaccard,
} from "@/../lib/similarity";
import { type WorkDataSummary } from "@/../lib/types/lists";

/** Running-time difference, in minutes, at which the length signal halves. */
const RUNTIME_HALF_LIFE = 30;

// A shared artist dominates, genre is secondary, era and length are nudges.
const ALBUM_FIELD_WEIGHTS = {
  artist: 5,
  genre: 2.5,
  era: 1,
  length: 0.5,
} as const;

export const makeAlbumSimilarity = (
  corpus: readonly (WorkDataSummary | undefined)[],
): WorkSimilarityScorer => {
  const artistIdf = buildIdf(corpus, (d) => asAlbum(d)?.artists ?? []);
  const genreIdf = buildIdf(corpus, (d) => asAlbum(d)?.genres ?? []);
  const totalWeight = sum(Object.values(ALBUM_FIELD_WEIGHTS));

  return (target, candidate) => {
    const a = asAlbum(target);
    const b = asAlbum(candidate);
    if (!isDefined(a) || !isDefined(b)) return 0;
    const weighted =
      ALBUM_FIELD_WEIGHTS.artist * weightedJaccard(a.artists, b.artists, artistIdf) +
      ALBUM_FIELD_WEIGHTS.genre * weightedJaccard(a.genres, b.genres, genreIdf) +
      ALBUM_FIELD_WEIGHTS.era * proximityDecay(a.releaseYear, b.releaseYear, ERA_HALF_LIFE_YEARS) +
      ALBUM_FIELD_WEIGHTS.length * proximityDecay(a.runtime, b.runtime, RUNTIME_HALF_LIFE);
    return weighted / totalWeight;
  };
};
