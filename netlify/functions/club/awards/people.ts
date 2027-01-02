import { hasElements, hasValue, isDefined } from "../../../../lib/checks/checks.js";
import { isMajorCastMember } from "../../../../lib/movie/majorCast.js";
import { profileImageUrl } from "../../../../lib/movie/tmdbImages.js";
import { type AwardPersonCandidate, type AwardYearPeople } from "../../../../lib/types/awards";
import AwardsRepository from "../../repositories/AwardsRepository";
import MovieDetailsRepository from "../../repositories/MovieDetailsRepository";

export interface PersonNomineeRecord {
  personId: number;
  name: string;
  posterUrl: string;
  movieTitles: string[];
}

function yearMovieMap(rows: { external_id: string; title: string }[]): Map<string, string> {
  const movies = new Map<string, string>();
  for (const row of rows) {
    if (!movies.has(row.external_id)) movies.set(row.external_id, row.title);
  }
  return movies;
}

/**
 * Every actor and director from the movies the club reviewed in `year`,
 * aggregated per TMDB person id with their year's credits and major-cast flag.
 */
export async function getYearPeople(clubId: string, year: number): Promise<AwardYearPeople> {
  const movies = yearMovieMap(await AwardsRepository.getYearReviewedMovies(clubId, year));
  const externalIds = [...movies.keys()];
  if (!hasElements(externalIds)) return { actors: [], directors: [] };

  const [actorRows, directorRows] = await Promise.all([
    MovieDetailsRepository.getCast(externalIds),
    MovieDetailsRepository.getDirectors(externalIds),
  ]);

  const actors = new Map<number, AwardPersonCandidate>();
  for (const row of actorRows) {
    const personId = Number(row.actor_id);
    const movieId = Number(row.external_id);
    const movieTitle = movies.get(row.external_id);
    if (!Number.isFinite(personId) || !Number.isFinite(movieId) || !hasValue(movieTitle)) {
      continue;
    }
    const order = Number(row.cast_order);
    const popularity = hasValue(row.popularity) ? Number(row.popularity) : undefined;
    const major = isMajorCastMember(order, popularity);
    const posterUrl = profileImageUrl(row.profile_path) ?? "";
    const character = hasValue(row.character_name) ? row.character_name : undefined;

    const existing = actors.get(personId);
    if (existing) {
      if (!hasValue(existing.posterUrl) && hasValue(posterUrl)) existing.posterUrl = posterUrl;
      if (major) existing.isMajor = true;
      if (!isDefined(existing.bestOrder) || order < existing.bestOrder) {
        existing.bestOrder = order;
      }
      if (!existing.credits.some((credit) => credit.movieId === movieId)) {
        existing.credits.push({ movieId, movieTitle, character });
      }
    } else {
      actors.set(personId, {
        personId,
        name: row.actor_name,
        posterUrl,
        isMajor: major,
        bestOrder: order,
        credits: [{ movieId, movieTitle, character }],
      });
    }
  }

  const directors = new Map<number, AwardPersonCandidate>();
  for (const row of directorRows) {
    const personId = Number(row.director_id);
    const movieId = Number(row.external_id);
    const movieTitle = movies.get(row.external_id);
    if (!Number.isFinite(personId) || !Number.isFinite(movieId) || !hasValue(movieTitle)) {
      continue;
    }
    const posterUrl = profileImageUrl(row.profile_path) ?? "";

    const existing = directors.get(personId);
    if (existing) {
      if (!hasValue(existing.posterUrl) && hasValue(posterUrl)) existing.posterUrl = posterUrl;
      if (!existing.credits.some((credit) => credit.movieId === movieId)) {
        existing.credits.push({ movieId, movieTitle });
      }
    } else {
      directors.set(personId, {
        personId,
        name: row.director_name,
        posterUrl,
        isMajor: true,
        credits: [{ movieId, movieTitle }],
      });
    }
  }

  return {
    actors: [...actors.values()],
    directors: [...directors.values()],
  };
}

/**
 * Name, portrait, and that year's movie titles for nominated actors or
 * directors, hydrated from cached movie credits so polling never hits TMDB.
 */
export async function getPersonNomineeCards(
  clubId: string,
  year: number,
  { actorIds, directorIds }: { actorIds: number[]; directorIds: number[] },
): Promise<{
  actors: Map<number, PersonNomineeRecord>;
  directors: Map<number, PersonNomineeRecord>;
}> {
  const actors = new Map<number, PersonNomineeRecord>();
  const directors = new Map<number, PersonNomineeRecord>();
  if (!hasElements(actorIds) && !hasElements(directorIds)) return { actors, directors };

  const movies = yearMovieMap(await AwardsRepository.getYearReviewedMovies(clubId, year));
  const externalIds = [...movies.keys()];
  if (!hasElements(externalIds)) return { actors, directors };

  const [actorRows, directorRows] = await Promise.all([
    MovieDetailsRepository.getActorsForMovies(externalIds, actorIds.map(String)),
    MovieDetailsRepository.getDirectorsForMovies(externalIds, directorIds.map(String)),
  ]);

  for (const row of actorRows) {
    const personId = Number(row.actor_id);
    const posterUrl = profileImageUrl(row.profile_path) ?? "";
    const movieTitle = movies.get(row.external_id);
    const existing = actors.get(personId);
    if (existing) {
      if (!hasValue(existing.posterUrl) && hasValue(posterUrl)) existing.posterUrl = posterUrl;
      if (hasValue(movieTitle) && !existing.movieTitles.includes(movieTitle)) {
        existing.movieTitles.push(movieTitle);
      }
    } else {
      actors.set(personId, {
        personId,
        name: row.actor_name,
        posterUrl,
        movieTitles: hasValue(movieTitle) ? [movieTitle] : [],
      });
    }
  }

  for (const row of directorRows) {
    const personId = Number(row.director_id);
    const posterUrl = profileImageUrl(row.profile_path) ?? "";
    const movieTitle = movies.get(row.external_id);
    const existing = directors.get(personId);
    if (existing) {
      if (!hasValue(existing.posterUrl) && hasValue(posterUrl)) existing.posterUrl = posterUrl;
      if (hasValue(movieTitle) && !existing.movieTitles.includes(movieTitle)) {
        existing.movieTitles.push(movieTitle);
      }
    } else {
      directors.set(personId, {
        personId,
        name: row.director_name,
        posterUrl,
        movieTitles: hasValue(movieTitle) ? [movieTitle] : [],
      });
    }
  }

  return { actors, directors };
}
