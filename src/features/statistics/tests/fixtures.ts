import { type DetailedAlbumData } from "../../../../lib/types/album";
import { type DetailedBookData } from "../../../../lib/types/book";
import { type Member } from "../../../../lib/types/club";
import { WorkType } from "../../../../lib/types/generated/db";
import { type DetailedReviewListItem } from "../../../../lib/types/lists";
import { type DetailedMovieData } from "../../../../lib/types/movie";
import { type CastMember } from "../../../../lib/types/tmdb";
import { type VideoGameDataSummary } from "../../../../lib/types/videoGame";
import { type WorkStatsData } from "../types";

/** A cast or crew member with no headshot. */
export function person(name: string): CastMember {
  return { name };
}

export function makeExternalMovie(overrides: Partial<DetailedMovieData> = {}): DetailedMovieData {
  return {
    kind: "movie",
    actors: [],
    majorCastNames: [],
    adult: false,
    backdrop_path: "",
    budget: 0,
    directors: [],
    genres: [],
    homepage: "",
    id: 1,
    imdb_id: "",
    original_language: "en",
    original_title: "",
    overview: "",
    popularity: 0,
    poster_path: "",
    production_companies: [],
    production_countries: [],
    release_date: "2024-01-01",
    revenue: 0,
    runtime: 120,
    spoken_languages: [],
    status: "Released",
    tagline: "",
    title: "",
    video: false,
    vote_average: 7,
    vote_count: 100,
    ...overrides,
  };
}

export function makeExternalBook(overrides: Partial<DetailedBookData> = {}): DetailedBookData {
  return {
    kind: "book",
    title: "Test Book",
    authors: [],
    subjects: [],
    ...overrides,
  };
}

export function makeMovie({
  genres = [],
  ...overrides
}: Partial<WorkStatsData> & { genres?: string[] } = {}): WorkStatsData {
  return {
    id: "1",
    title: "Test Movie",
    createdDate: "2024-01-01T00:00:00.000Z",
    externalId: undefined,
    imageUrl: undefined,
    average: 7,
    userScores: {},
    scores: {},
    externalData: makeExternalMovie({ genres }),
    ...overrides,
  };
}

// No externalData by default: book statistics are score-only, so a book
// review without Google Books metadata still counts.
export function makeBook(overrides: Partial<WorkStatsData> = {}): WorkStatsData {
  return {
    id: "b1",
    title: "Test Book",
    createdDate: "2024-01-01T00:00:00.000Z",
    externalId: undefined,
    imageUrl: undefined,
    average: 7,
    userScores: {},
    scores: {},
    ...overrides,
  };
}

export function makeExternalGame(
  overrides: Partial<VideoGameDataSummary> = {},
): VideoGameDataSummary {
  return {
    kind: "videoGame",
    title: "Test Game",
    genres: [],
    platforms: [],
    developers: [],
    publishers: [],
    ...overrides,
  };
}

export function makeGame(overrides: Partial<WorkStatsData> = {}): WorkStatsData {
  return {
    id: "g1",
    title: "Test Game",
    createdDate: "2024-01-01T00:00:00.000Z",
    externalId: undefined,
    imageUrl: undefined,
    average: 7,
    userScores: {},
    scores: {},
    ...overrides,
  };
}

export function makeExternalAlbum(overrides: Partial<DetailedAlbumData> = {}): DetailedAlbumData {
  return { kind: "album", title: "Test Album", artists: [], genres: [], ...overrides };
}

export function makeAlbum(overrides: Partial<WorkStatsData> = {}): WorkStatsData {
  return {
    id: "a1",
    title: "Test Album",
    createdDate: "2024-01-01T00:00:00.000Z",
    externalId: undefined,
    imageUrl: undefined,
    average: 7,
    userScores: {},
    scores: {},
    ...overrides,
  };
}

export function makeMember(overrides: Partial<Member> = {}): Member {
  return {
    id: "m1",
    email: "test@test.com",
    name: "Test User",
    image: "",
    role: "member",
    ...overrides,
  };
}

/** One scored movie review, in the shape `/api/club/:id/list/reviews` returns. */
export const SCORED_MOVIE_REVIEW: DetailedReviewListItem = {
  id: "1",
  title: "Dune",
  type: WorkType.MOVIE,
  createdDate: "2024-05-28T04:46:37.751Z",
  imageUrl: "https://image.tmdb.org/dune.jpg",
  externalId: "438631",
  scores: {
    "2": { id: "s1", created_date: "2024-05-28T04:46:37.751Z", score: 9 },
    average: { id: "avg", created_date: "2024-05-28T04:46:37.751Z", score: 9 },
  },
  externalData: {
    kind: "movie",
    majorCastNames: [],
    directors: [],
    genres: ["Sci-Fi"],
    production_companies: [],
    production_countries: [],
    release_date: "2021-10-22",
    runtime: 155,
    vote_average: 8,
  },
};
