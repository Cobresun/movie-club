import { strFromU8, unzipSync } from "fflate";
import { z } from "zod";

import {
  type ImportedEntry,
  type ImportedHistory,
  ImportFileError,
  type ImportMatch,
  type ImportSource,
} from "../types";
import { movieToResult } from "./search";
import { hasElements, hasValue, isDefined } from "@/../lib/checks/checks";
import { releaseYear } from "@/../lib/movie/releaseYear";
import { MAX_IMPORT_NOTE_LENGTH } from "@/../lib/types/lists";
import { type TMDBMovieData } from "@/../lib/types/movie";
import { type TMDBTvSearchResult } from "@/../lib/types/tv";
import { parseCsvRecords } from "@/common/csv";
import { http } from "@/common/http";

/**
 * The files of a Letterboxd export this import reads, at the top of the zip.
 * The same names under `deleted/` or `orphaned/` are entries the member
 * removed, and are left out.
 */
const EXPORT_FILES = ["watched.csv", "ratings.csv", "diary.csv", "reviews.csv", "watchlist.csv"];

type ExportFiles = Map<string, string>;

const rowSchema = z.object({
  Name: z.string().min(1),
  Year: z.string(),
  Date: z.iso.date(),
  Rating: z.string().optional(),
  "Watched Date": z.string().optional(),
  Review: z.string().optional(),
});

type ExportRow = z.infer<typeof rowSchema>;

function rowsOf(files: ExportFiles, name: string): ExportRow[] {
  return parseCsvRecords(files.get(name) ?? "").flatMap((record) => {
    const row = rowSchema.safeParse(record);
    return row.success ? [row.data] : [];
  });
}

async function readExportFiles(files: readonly File[]): Promise<ExportFiles> {
  const texts: ExportFiles = new Map();
  for (const file of files) {
    if (file.name.toLowerCase().endsWith(".zip")) {
      const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
        filter: (entry) => EXPORT_FILES.includes(entry.name),
      });
      for (const [name, bytes] of Object.entries(entries)) texts.set(name, strFromU8(bytes));
    } else if (EXPORT_FILES.includes(file.name)) {
      texts.set(file.name, await file.text());
    }
  }
  return texts;
}

/** Letterboxd's half stars, 0.5 to 5, are this app's 1 to 10. */
function scoreOf(row: ExportRow): number | undefined {
  const stars = Number.parseFloat(row.Rating ?? "");
  return Number.isFinite(stars) ? stars * 2 : undefined;
}

/** The day it was watched: the diary's watched date, else when it was logged. */
function watchedOn(row: ExportRow): string {
  const watched = z.iso.date().safeParse(row["Watched Date"]);
  return watched.success ? watched.data : row.Date;
}

/** Midday, so the day reads the same in every time zone the member opens it in. */
const toDateTime = (day: string) => `${day}T12:00:00.000Z`;

const filmKey = (row: ExportRow) => `${row.Name}\n${row.Year}`;

/**
 * Review text, without the few formatting tags Letterboxd allows in it, cut
 * to what a note holds.
 */
function noteOf(review: string | undefined): string | undefined {
  const text = (review ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:i|b|em|strong|u|p|blockquote|a)(?:\s[^>]*)?>/gi, "")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
  if (!hasValue(text)) return undefined;
  return text.length > MAX_IMPORT_NOTE_LENGTH
    ? `${text.slice(0, MAX_IMPORT_NOTE_LENGTH - 1)}…`
    : text;
}

interface Film {
  title: string;
  year?: number;
  /** The day it was last watched. */
  day: string;
  score?: number;
  note?: string;
  /** The day the note was written about, so the latest review wins. */
  noteDay?: string;
}

/**
 * Every film the member has watched, from whichever files the export has. A
 * film's current rating is in `ratings.csv`; a film rated only in its diary
 * takes the rating of its latest diary entry.
 */
export function historyFromExport(files: ExportFiles): ImportedHistory {
  const films = new Map<string, Film>();
  const film = (row: ExportRow, day: string): Film => {
    const key = filmKey(row);
    const existing = films.get(key);
    if (isDefined(existing)) return existing;
    const year = Number.parseInt(row.Year, 10);
    const created: Film = { title: row.Name, year: Number.isFinite(year) ? year : undefined, day };
    films.set(key, created);
    return created;
  };

  for (const row of rowsOf(files, "watched.csv")) film(row, row.Date);

  const diaryScores = new Map<string, { day: string; score: number }>();
  for (const row of rowsOf(files, "diary.csv")) {
    const day = watchedOn(row);
    const entry = film(row, day);
    if (day > entry.day) entry.day = day;
    const score = scoreOf(row);
    const latest = diaryScores.get(filmKey(row));
    if (isDefined(score) && (!isDefined(latest) || day >= latest.day)) {
      diaryScores.set(filmKey(row), { day, score });
    }
  }

  for (const row of rowsOf(files, "ratings.csv")) {
    const entry = film(row, row.Date);
    entry.score = scoreOf(row);
  }
  for (const [key, { score }] of diaryScores) {
    const entry = films.get(key);
    if (isDefined(entry) && !isDefined(entry.score)) entry.score = score;
  }

  for (const row of rowsOf(files, "reviews.csv")) {
    const day = watchedOn(row);
    const entry = film(row, day);
    const note = noteOf(row.Review);
    if (isDefined(note) && (!hasValue(entry.noteDay) || day >= entry.noteDay)) {
      entry.note = note;
      entry.noteDay = day;
    }
  }

  const finished: ImportedEntry[] = [...films.values()]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((entry) => ({
      title: entry.title,
      year: entry.year,
      score: entry.score,
      date: toDateTime(entry.day),
      note: entry.note,
    }));

  const wanted: ImportedEntry[] = rowsOf(files, "watchlist.csv")
    .filter((row) => !films.has(filmKey(row)))
    .map((row) => {
      const year = Number.parseInt(row.Year, 10);
      return {
        title: row.Name,
        year: Number.isFinite(year) ? year : undefined,
        date: toDateTime(row.Date),
      };
    });

  return { finished, wanted };
}

async function readLetterboxdExport(files: readonly File[]): Promise<ImportedHistory> {
  const history = historyFromExport(await readExportFiles(files));
  if (!hasElements(history.finished) && !hasElements(history.wanted)) {
    throw new ImportFileError(
      "There are no films in that. Choose the .zip Letterboxd emails you, or the CSV files inside it.",
    );
  }
  return history;
}

/** Letters and digits only, without accents, so punctuation never stops a match. */
const normalizedTitle = (title: string) =>
  title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

/**
 * The search result that is this film: within a year of `year`, when one is
 * given (release dates differ by country), its title before any other's, then
 * TMDB's order, which puts the best-known film first.
 */
function bestMatch(
  results: TMDBMovieData[],
  title: string,
  year: number | undefined,
): TMDBMovieData | undefined {
  const candidates = isDefined(year)
    ? results.filter((movie) => {
        const released = releaseYear(movie);
        return isDefined(released) && Math.abs(released - year) <= 1;
      })
    : results;
  const normalized = normalizedTitle(title);
  return (
    candidates.find(
      (movie) =>
        normalizedTitle(movie.title) === normalized ||
        normalizedTitle(movie.original_title) === normalized,
    ) ?? candidates.at(0)
  );
}

async function searchTmdb<T>(
  kind: "movie" | "tv",
  query: string,
  filter: Record<string, string>,
  signal?: AbortSignal,
): Promise<T[]> {
  const { data } = await http.get<{ results: T[] }>(`https://api.themoviedb.org/3/search/${kind}`, {
    params: {
      api_key: import.meta.env.VITE_TMDB_API_KEY,
      query,
      include_adult: "false",
      language: "en-US",
      ...filter,
    },
    signal,
  });
  return data.results;
}

interface TmdbSearch {
  filter: Record<string, string>;
  /** Only results released within a year of this, for a search `filter` leaves open. */
  year?: number;
}

/**
 * The TMDB film a Letterboxd entry names. Letterboxd's year is the film's
 * first release, which is TMDB's primary release year; a film TMDB dates by a
 * later release is found by any of its release dates, such as a festival
 * screening, and then by title alone. Letterboxd also lists specials and
 * miniseries that TMDB has only as TV shows, which a movie club can't hold.
 */
async function matchLetterboxdFilm(
  entry: ImportedEntry,
  signal?: AbortSignal,
): Promise<ImportMatch | undefined> {
  const { year } = entry;
  const searches: TmdbSearch[] = isDefined(year)
    ? [
        { filter: { primary_release_year: String(year) } },
        { filter: { year: String(year) } },
        { filter: {}, year },
      ]
    : [{ filter: {} }];
  for (const search of searches) {
    const results = await searchTmdb<TMDBMovieData>("movie", entry.title, search.filter, signal);
    const match = bestMatch(results, entry.title, search.year);
    if (isDefined(match)) return { work: movieToResult(match) };
  }
  const shows = await searchTmdb<TMDBTvSearchResult>("tv", entry.title, {}, signal);
  return hasElements(shows) ? { otherKind: "TV show" } : undefined;
}

export const letterboxdImport: ImportSource = {
  name: "Letterboxd",
  exportUrl: "https://letterboxd.com/settings/data/",
  exportHelp:
    "On Letterboxd, open Settings, then Data, and choose Export your data. Letterboxd gives you a .zip file; choose it here as it is.",
  accept: ".zip,.csv",
  read: readLetterboxdExport,
  match: matchLetterboxdFilm,
};
