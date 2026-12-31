import { isDefined } from "../../../../lib/checks/checks.js";
import { type CastMember } from "../../../../lib/types/tmdb.js";
import { accumulateCategoryScores, computeTopPeople, type PersonStats } from "../statsComputers";
import {
  type GenreStats,
  type GenreWatchCount,
  type TmdbDeviationEntry,
  type WorkStatsData,
} from "../types";
import { asMovie } from "@/common/clubType/movie/data";
import { profileImageUrl } from "@/common/tmdbImages";

const MIN_GENRE_COUNT = 2;

const movieGenres = (work: WorkStatsData): readonly string[] =>
  asMovie(work.externalData)?.genres ?? [];

export const totalWatchMinutes = (movies: WorkStatsData[]): number =>
  movies.reduce((sum, movie) => sum + (asMovie(movie.externalData)?.runtime ?? 0), 0);

export function computeGenreStats(
  movies: WorkStatsData[],
  memberId?: string,
): {
  mostLoved: GenreStats[];
  leastLoved: GenreStats[];
} {
  const genreScores = accumulateCategoryScores(movies, movieGenres, memberId);

  const allGenres = Object.entries(genreScores)
    .filter(([, data]) => data.count >= MIN_GENRE_COUNT)
    .map(([genre, data]) => ({
      genre,
      averageScore: Math.round((data.totalScore / data.count) * 100) / 100,
      count: data.count,
    }));

  const sorted = [...allGenres].sort((a, b) => b.averageScore - a.averageScore);

  return {
    mostLoved: sorted.slice(0, 3),
    leastLoved: sorted.slice(-3).sort((a, b) => a.averageScore - b.averageScore),
  };
}

export function computeGenreWatchCounts(movies: WorkStatsData[]): {
  mostWatched: GenreWatchCount[];
  leastWatched: GenreWatchCount[];
} {
  const genreCounts: Record<string, number> = {};

  for (const movie of movies) {
    for (const genre of movieGenres(movie)) {
      genreCounts[genre] = (genreCounts[genre] ?? 0) + 1;
    }
  }

  const sorted = Object.entries(genreCounts)
    .map(([genre, count]) => ({ genre, count }))
    .sort((a, b) => b.count - a.count);

  return {
    mostWatched: sorted.slice(0, 5),
    leastWatched: sorted.slice(-5).sort((a, b) => a.count - b.count),
  };
}

export function computeTopDirectors(movies: WorkStatsData[]): PersonStats[] {
  return computeTopPeople(movies, (m) =>
    asMovie(m.externalData)?.directors.map((d) => ({
      name: d.name,
      profileImageUrl: profileImageUrl(d.profilePath),
    })),
  );
}

/**
 * Top-actors leaderboard. Cast lists are not part of the bulk reviews payload,
 * so the caller supplies them separately (from the `/reviews/cast` endpoint),
 * keyed by external id.
 */
export function computeTopActors(
  movies: WorkStatsData[],
  castByExternalId: Record<string, CastMember[]> | undefined,
): PersonStats[] {
  if (!isDefined(castByExternalId)) return [];
  return computeTopPeople(movies, (m) =>
    (isDefined(m.externalId) ? castByExternalId[m.externalId] : undefined)?.map((a) => ({
      name: a.name,
      profileImageUrl: profileImageUrl(a.profilePath),
    })),
  );
}

export function computeTmdbDeviation(movies: WorkStatsData[]): {
  clubRatedHigher: TmdbDeviationEntry[];
  clubRatedLower: TmdbDeviationEntry[];
} {
  const entries: TmdbDeviationEntry[] = [];

  for (const movie of movies) {
    const tmdbScore = asMovie(movie.externalData)?.vote_average;
    if (!isDefined(tmdbScore) || tmdbScore === 0) continue;

    const deviation = Math.round((movie.average - tmdbScore) * 100) / 100;

    entries.push({
      id: movie.id,
      title: movie.title,
      imageUrl: movie.imageUrl,
      clubScore: Math.round(movie.average * 100) / 100,
      tmdbScore: Math.round(tmdbScore * 100) / 100,
      deviation,
    });
  }

  const sorted = [...entries].sort((a, b) => b.deviation - a.deviation);

  return {
    clubRatedHigher: sorted.slice(0, 5).filter((e) => e.deviation > 0),
    clubRatedLower: sorted
      .slice(-5)
      .filter((e) => e.deviation < 0)
      .sort((a, b) => a.deviation - b.deviation),
  };
}
