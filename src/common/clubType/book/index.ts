import { DAILY_GAME_NAME } from "../dailyGame";
import { clubScoreFilter, reviewedInFilter } from "../filterOptions";
import { type ClubTypeConfig } from "../types";
import { bookDisplay } from "./display";
import { bookLandingPreview } from "./landingPreview";
import { browseBooks, searchBooks } from "./search";
import { makeBookSimilarity } from "./similarity";
import { ClubType, WorkType } from "@/../lib/types/generated/db";
import { asBook } from "@/common/workDisplay";

export const bookClubConfig: ClubTypeConfig = {
  clubType: ClubType.BOOK,
  workType: WorkType.BOOK,
  icon: "book-open-page-variant-outline",
  label: "Book club",
  pluralLabel: "Books",
  noun: "book",
  finishedVerb: "read",
  searchHint: "Search for a book to add.",
  searchableFieldsHint: "title, author, subject, or published year",
  filterOptions: [
    {
      kind: "choice",
      key: "author",
      label: "Author",
      icon: "feather",
      values: (work) => asBook(work.externalData)?.authors ?? [],
      searchPlaceholder: "Find an author",
      order: "popular",
    },
    {
      kind: "choice",
      key: "subject",
      label: "Subject",
      icon: "tag-outline",
      values: (work) => asBook(work.externalData)?.subjects ?? [],
      searchPlaceholder: "Find a subject",
      order: "popular",
    },
    clubScoreFilter,
    {
      kind: "range",
      key: "first_publish_year",
      label: "First published",
      icon: "calendar-range",
      value: (work) => asBook(work.externalData)?.firstPublishYear,
      step: 1,
      bucket: 10,
      format: String,
      presets: () => [
        { label: "Classics", detail: "before 1950", to: 1949 },
        { label: "Modern", detail: "1950 – 1999", from: 1950, to: 1999 },
        { label: "This century", detail: "2000+", from: 2000 },
      ],
    },
    {
      kind: "range",
      key: "pages",
      label: "Length",
      icon: "book-open-page-variant-outline",
      value: (work) => asBook(work.externalData)?.numberOfPages,
      step: 10,
      bucket: 50,
      format: (pages) => `${pages} pages`,
      presets: () => [
        { label: "Quick read", detail: "under 200 pages", to: 200 },
        { label: "Doorstopper", detail: "500+ pages", from: 500 },
      ],
    },
    reviewedInFilter,
  ],
  search: searchBooks,
  browseTabs: [
    { key: "fiction", label: "Fiction" },
    { key: "mystery", label: "Mystery" },
    { key: "science fiction", label: "Sci-Fi" },
    { key: "biography", label: "Biography" },
    { key: "history", label: "History" },
  ],
  browse: browseBooks,
  stats: {
    pluralNoun: "Books",
    countLabel: "books read",
    countIcon: "book-open-page-variant-outline",
    shareTitle: "Book Club Statistics",
  },
  supportsAwards: false,
  watchProvidersPath: () => undefined,
  supportsRecommendations: false,
  invite: {
    shareText: "Join my club and score the books we read together.",
  },
  display: bookDisplay,
  isScoredUnit: () => true,
  makeSimilarity: makeBookSimilarity,
  dailyGame: {
    name: `${DAILY_GAME_NAME} Books`,
    mode: "Books",
    noun: "book",
    path: "/reelated/books",
    headline: "The daily book guessing game",
    description:
      "Guess the mystery book of the day. Every guess shows how related it is through shared series, authors, genres and era. Free, no account needed.",
    tagline: "One mystery book a day. Every guess tells you how related it is. No account needed.",
    similarityRule:
      "A guess ranks by its clues: a shared series counts most, then a shared author, then a shared genre or the decade it was first published in, the rarer the more. Between guesses that share as much, each genre the guess has that the answer doesn't counts against it. When two guesses still tie, the one published nearer the answer ranks higher.",
    clubPitch: {
      heading: "Your friends have opinions about books too",
      body: "Reelated is made by Movie Club, where friends score the books they read together and see whose taste lines up. Start a club and invite them with one link.",
    },
    preview: {
      poolSize: 580,
      answerYear: 2008,
      guesses: [
        {
          id: "catching-fire",
          title: "Catching Fire",
          year: 2009,
          rank: 2,
          clues: [
            { text: "Same series: The Hunger Games", shared: true },
            { text: "Same author: Suzanne Collins", shared: true },
            { text: "Dystopian", shared: true },
            { text: "Young adult", shared: true },
            { text: "Science fiction", shared: true },
            { text: "Also published in the 2000s", shared: true, era: true },
          ],
        },
        {
          id: "the-giver",
          title: "The Giver",
          year: 1993,
          rank: 8,
          clues: [
            { text: "Dystopian", shared: true },
            { text: "Young adult", shared: true },
            { text: "Science fiction", shared: true },
          ],
        },
        {
          id: "1984",
          title: "1984",
          year: 1949,
          rank: 20,
          clues: [
            { text: "Dystopian", shared: true },
            { text: "Science fiction", shared: true },
          ],
        },
        {
          id: "pride-and-prejudice",
          title: "Pride and Prejudice",
          year: 1813,
          rank: 526,
          clues: [{ text: "Not Romance, Literary fiction", shared: false }],
        },
      ],
    },
  },
  landingPreview: bookLandingPreview,
};
