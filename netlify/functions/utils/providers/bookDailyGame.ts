import { type BookGameData, bookDailyGameRules } from "../../../../lib/book/dailyGame.js";
import { selectBestVolume } from "../../../../lib/bookMatching.js";
import { hasElements, isDefined } from "../../../../lib/checks/checks.js";
import { type PoolWork, rankPool } from "../../../../lib/dailyGame.js";
import { WorkType } from "../../../../lib/types/generated/db";
import { db } from "../database";
import { BOOK_LIST, type ListedBook } from "./bookDailyGameList";
import { searchGoogleBooksVolumes } from "./googleBooks";
import { type CatalogCandidate, type DailyGame } from "./types";

/**
 * Books per catalog page. Each book the catalog lacks costs a Google Books
 * search, so a page is kept small: the catalog reads several pages at once.
 */
const PAGE_SIZE = 5;

/**
 * Any listed book can be guessed, but only the best known can be the answer,
 * so most players have a chance of having read it.
 */
const ANSWER_COUNT = 250;

interface Listing {
  /** The book's place in the list, 0 for the best known. */
  position: number;
  data: BookGameData;
}

const listing = new Map<string, Listing>(
  BOOK_LIST.map(([title, author, year, genres, series], position) => [
    title,
    {
      position,
      data: { authors: typeof author === "string" ? [author] : author, genres, year, series },
    },
  ]),
);

const firstAuthor = ([, author]: ListedBook) => (typeof author === "string" ? author : author[0]);

/** The Google Books volume that is `book`, or undefined when no search result is a match. */
async function findVolumeId(book: ListedBook): Promise<string | undefined> {
  const [title] = book;
  const author = firstAuthor(book);
  const volumes = await searchGoogleBooksVolumes(`intitle:"${title}" inauthor:"${author}"`, {
    maxResults: 5,
  });
  const match = selectBestVolume(volumes, title, author);
  if (!isDefined(match)) console.log(`Book list: no Google Books match for "${title}"`);
  return match?.id;
}

/**
 * One page of the list as catalog candidates. A book already in the catalog
 * is found again by its title, so only the books it lacks are searched for.
 */
const catalogPage: DailyGame["catalogPage"] = async (page) => {
  const books = BOOK_LIST.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  if (!hasElements(books)) return [];
  const catalogued = await db
    .selectFrom("daily_game_catalog")
    .select(["external_id", "title"])
    .where("work_type", "=", WorkType.BOOK)
    .where(
      "title",
      "in",
      books.map(([title]) => title),
    )
    .execute();
  const idByTitle = new Map(catalogued.map((row) => [row.title, row.external_id]));
  const candidates = await Promise.all(
    books.map(async (book): Promise<CatalogCandidate[]> => {
      const [title] = book;
      const externalId = idByTitle.get(title) ?? (await findVolumeId(book));
      return isDefined(externalId) ? [{ externalId, title }] : [];
    }),
  );
  return candidates.flat();
};

type PooledBook = PoolWork<BookGameData> & { position: number; coverUrl?: string };

/**
 * The catalog's books whose details are cached, with what the list says of
 * them. A book whose title has left the list is left out of the pool.
 */
async function loadBooks(): Promise<PooledBook[]> {
  const rows = await db
    .selectFrom("daily_game_catalog")
    .innerJoin("book_details", "book_details.external_id", "daily_game_catalog.external_id")
    .select([
      "daily_game_catalog.external_id",
      "daily_game_catalog.title",
      "book_details.cover_url",
    ])
    .where("daily_game_catalog.work_type", "=", WorkType.BOOK)
    .execute();
  return rows.flatMap((row) => {
    const listed = listing.get(row.title);
    return isDefined(listed)
      ? [
          {
            id: row.external_id,
            title: row.title,
            data: listed.data,
            position: listed.position,
            coverUrl: row.cover_url ?? undefined,
          },
        ]
      : [];
  });
}

export const bookDailyGame: DailyGame = {
  tag: "reelated-books",
  catalogPages: Math.ceil(BOOK_LIST.length / PAGE_SIZE),
  catalogPage,
  loadPool: async () => {
    const books = await loadBooks();
    return {
      size: books.length,
      rank: (answerId) => rankPool(answerId, books, bookDailyGameRules),
      answerCandidates: () =>
        Promise.resolve(
          books
            .filter(
              (book) => book.position < ANSWER_COUNT && bookDailyGameRules.canBeAnswer(book.data),
            )
            .map((book) => book.id),
        ),
      imageUrl: (answerId) => Promise.resolve(books.find((book) => book.id === answerId)?.coverUrl),
    };
  },
};
