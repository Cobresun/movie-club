import { type WorkSimilarityScorer } from "../types";
import { asMovie } from "./data";
import { isDefined } from "@/../lib/checks/checks";
import { makeMovieScorer } from "@/../lib/movie/similarity";
import { type WorkDataSummary } from "@/../lib/types/lists";

export const makeMovieSimilarity = (
  corpus: readonly (WorkDataSummary | undefined)[],
): WorkSimilarityScorer => {
  const score = makeMovieScorer(corpus.map((data) => asMovie(data)));
  return (target, candidate) => {
    const a = asMovie(target);
    const b = asMovie(candidate);
    return isDefined(a) && isDefined(b) ? score(a, b) : 0;
  };
};
