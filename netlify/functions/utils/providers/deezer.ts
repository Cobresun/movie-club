import axios from "axios";
import { z } from "zod";

import { hasValue, isDefined } from "../../../../lib/checks/checks.js";
import {
  type DeezerAlbum,
  type DeezerAlbumSummary,
  deezerAlbumPageSchema,
  deezerAlbumSchema,
} from "../../../../lib/types/album";
import {
  type BrowsePage,
  MAX_BROWSE_PAGE,
  type WorkSearchResult,
} from "../../../../lib/types/search";

const BASE_URL = "https://api.deezer.com";

const deezerErrorSchema = z.object({
  error: z.object({ message: z.string().optional() }),
});

async function deezerGet<T>(
  path: string,
  schema: z.ZodType<T>,
  params?: Record<string, string>,
): Promise<T> {
  const { data } = await axios.get<unknown>(`${BASE_URL}${path}`, { params });
  const parsed = schema.safeParse(data);
  if (parsed.success) return parsed.data;
  const error = deezerErrorSchema.safeParse(data);
  throw new Error(
    `Deezer ${path}: ${error.success ? (error.data.error.message ?? "error") : "unexpected response"}`,
  );
}

/** An album. `albumId` is the Deezer album id stored as `work.external_id`. */
export async function getDeezerAlbum(albumId: string): Promise<DeezerAlbum> {
  return deezerGet(`/album/${encodeURIComponent(albumId)}`, deezerAlbumSchema);
}

const SEARCH_LIMIT = 24;
const BROWSE_PAGE_SIZE = 24;

/**
 * The source behind each browse tab the client offers, by tab key. The chart
 * pages by `index` through about 300 albums; the editorial selection is one
 * short list of picks. (`/editorial/0/releases` would be the natural "new
 * releases" source, but it answers an empty list.)
 */
const BROWSE_SOURCES = new Map([
  ["top", "/chart/0/albums"],
  ["picks", "/editorial/0/selection"],
]);

/** How a release that is not a full album is labelled under its title. */
const RECORD_TYPE_LABELS = new Map([
  ["ep", "EP"],
  ["single", "Single"],
  ["compile", "Compilation"],
]);

function albumToResult(album: DeezerAlbumSummary): WorkSearchResult {
  const recordType = hasValue(album.record_type)
    ? RECORD_TYPE_LABELS.get(album.record_type)
    : undefined;
  const subtitle = [album.artist?.name, recordType].filter(hasValue).join(" · ");
  const imageUrl = hasValue(album.cover_big) ? album.cover_big : album.cover_medium;
  return {
    externalId: String(album.id),
    title: album.title,
    subtitle: hasValue(subtitle) ? subtitle : undefined,
    imageUrl: hasValue(imageUrl) ? imageUrl : undefined,
  };
}

export async function searchDeezerAlbums(query: string): Promise<WorkSearchResult[]> {
  const page = await deezerGet("/search/album", deezerAlbumPageSchema, {
    q: query,
    limit: String(SEARCH_LIMIT),
  });
  return page.data.map(albumToResult);
}

export async function browseDeezerAlbums(
  tab: string,
  page: number,
): Promise<BrowsePage | undefined> {
  const source = BROWSE_SOURCES.get(tab);
  if (!isDefined(source)) return undefined;
  // Deezer's chart leaves out `next` even when more albums follow, so one
  // album past the page is asked for: its presence says there is a next page.
  const response = await deezerGet(source, deezerAlbumPageSchema, {
    index: String((page - 1) * BROWSE_PAGE_SIZE),
    limit: String(BROWSE_PAGE_SIZE + 1),
  });
  const hasMore = response.data.length > BROWSE_PAGE_SIZE && page < MAX_BROWSE_PAGE;
  return {
    results: response.data.slice(0, BROWSE_PAGE_SIZE).map(albumToResult),
    nextPage: hasMore ? page + 1 : undefined,
  };
}
