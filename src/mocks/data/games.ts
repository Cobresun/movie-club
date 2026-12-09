import { type ClubPreview } from "../../../lib/types/club";
import {
  type DetailedGameData,
  type GameBrowsePage,
  type GameDataSummary,
  type GameSearchResult,
} from "../../../lib/types/game";
import { ClubType, WorkType } from "../../../lib/types/generated/db";
import { type DetailedReviewListItem } from "../../../lib/types/lists";
import club from "./club";

export const gameClub: ClubPreview = { ...club, clubName: "Save Point", type: ClubType.GAME };

const COVER_BASE = "https://images.igdb.com/igdb/image/upload/t_cover_big";

function gameReview(
  id: string,
  createdDate: string,
  scores: Record<string, number>,
  game: Omit<GameDataSummary, "kind">,
): DetailedReviewListItem {
  const values = Object.values(scores);
  const average = values.reduce((sum, score) => sum + score, 0) / values.length;
  return {
    id,
    type: WorkType.GAME,
    title: game.title,
    createdDate,
    externalId: id,
    imageUrl: game.coverUrl,
    scores: {
      ...Object.fromEntries(
        Object.entries(scores).map(([userId, score]) => [
          userId,
          { id: `${id}-${userId}`, created_date: createdDate, score },
        ]),
      ),
      average: { id: "average", created_date: createdDate, score: average },
    },
    externalData: { kind: "game", ...game },
  };
}

/** A game club's reviews, oldest first: two FromSoftware games, two indies. */
export const gameReviews: DetailedReviewListItem[] = [
  gameReview(
    "119277",
    "2024-02-10T00:00:00.000Z",
    { "1": 8, "2": 7 },
    {
      title: "Sekiro: Shadows Die Twice",
      releaseDate: "2019-03-22",
      releaseYear: 2019,
      coverUrl: `${COVER_BASE}/co2a23.jpg`,
      genres: ["Adventure"],
      platforms: ["PC (Microsoft Windows)", "PlayStation 4", "Xbox One"],
      developers: ["FromSoftware"],
      publishers: ["Activision"],
      criticRating: 89,
    },
  ),
  gameReview(
    "119133",
    "2024-06-01T00:00:00.000Z",
    { "1": 10, "2": 9 },
    {
      title: "Elden Ring",
      releaseDate: "2022-02-25",
      releaseYear: 2022,
      coverUrl: `${COVER_BASE}/co4jni.jpg`,
      genres: ["Role-playing (RPG)", "Adventure"],
      platforms: ["PC (Microsoft Windows)", "PlayStation 5", "Xbox Series X|S"],
      developers: ["FromSoftware"],
      publishers: ["Bandai Namco Entertainment", "FromSoftware"],
      criticRating: 95,
    },
  ),
  gameReview(
    "251833",
    "2025-01-15T00:00:00.000Z",
    { "1": 9, "2": 6 },
    {
      title: "Balatro",
      releaseDate: "2024-02-20",
      releaseYear: 2024,
      coverUrl: `${COVER_BASE}/co7ejt.jpg`,
      genres: ["Card & Board Game", "Strategy", "Indie"],
      platforms: ["PC (Microsoft Windows)", "Nintendo Switch", "iOS"],
      developers: ["LocalThunk"],
      publishers: ["Playstack"],
      criticRating: 90,
    },
  ),
  gameReview(
    "11737",
    "2025-05-20T00:00:00.000Z",
    { "1": 6, "2": 5 },
    {
      title: "Outer Wilds",
      releaseDate: "2019-05-28",
      releaseYear: 2019,
      coverUrl: `${COVER_BASE}/co65ac.jpg`,
      genres: ["Adventure", "Puzzle", "Indie"],
      platforms: ["PC (Microsoft Windows)", "Nintendo Switch"],
      developers: ["Mobius Digital"],
      publishers: ["Annapurna Interactive"],
      criticRating: 85,
    },
  ),
];

/** Elden Ring as the per-work details endpoint returns it, summary included. */
export const eldenRingDetails: DetailedGameData = {
  kind: "game",
  title: "Elden Ring",
  summary: "Rise, Tarnished, and be guided by grace to brandish the power of the Elden Ring.",
  releaseDate: "2022-02-25",
  releaseYear: 2022,
  coverUrl: `${COVER_BASE}/co4jni.jpg`,
  genres: ["Role-playing (RPG)", "Adventure"],
  platforms: ["PC (Microsoft Windows)", "PlayStation 5", "Xbox Series X|S"],
  developers: ["FromSoftware"],
  publishers: ["Bandai Namco Entertainment", "FromSoftware"],
  criticRating: 95,
};

/** What `GET /api/game/search` answers for any query. */
export const gameSearchResults: GameSearchResult[] = [
  {
    externalId: "119388",
    title: "The Legend of Zelda: Tears of the Kingdom",
    subtitle: "2023 · Switch",
    coverUrl: `${COVER_BASE}/co5vmg.jpg`,
  },
  { externalId: "7346", title: "The Legend of Zelda: Breath of the Wild", subtitle: "2017" },
];

/** One page of a browse tab, with a title naming the tab so a switch shows. */
export function gameBrowsePage(tab: string, page: number): GameBrowsePage {
  return {
    results: [
      {
        externalId: `${tab}-${page}`,
        title: `${tab} game ${page}`,
        coverUrl: `${COVER_BASE}/${tab}.jpg`,
      },
    ],
    nextPage: page < 2 ? page + 1 : undefined,
  };
}
