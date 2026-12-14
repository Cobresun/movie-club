import { hasElements, hasValue } from "../../../../lib/checks/checks.js";
import {
  bestCoverUrl,
  parsePublishedYear,
  splitCategories,
  stripHtml,
} from "../../../../lib/googleBooks";
import { type DetailedBookData } from "../../../../lib/types/book";
import { WorkType } from "../../../../lib/types/generated/db";
import {
  type DetailedWorkData,
  type ListInsertDto,
  type WorkDataSummary,
} from "../../../../lib/types/lists";
import { type SimilarWork } from "../../../../lib/types/recommendations";
import { type CastMember } from "../../../../lib/types/tmdb";
import BookDetailsRepository, { type BookData } from "../../repositories/BookDetailsRepository";
import { funFactsPrompt } from "./funFactsPrompt";
import { getGoogleBooksVolume } from "./googleBooks";
import { type MediaProvider, numOrUndefined, type RefreshResult } from "./types";

/**
 * Fetch and normalize Google Books metadata for a work. Shared by the on-add
 * cache path, the refresh cron, and the books-to-Google data migration so all
 * produce identical shapes.
 */
export async function fetchBookData(externalId: string): Promise<BookData> {
  const volume = await getGoogleBooksVolume(externalId);
  const info = volume.volumeInfo;

  // Google keeps subtitles separate; OpenLibrary folded them into the title,
  // so joining preserves the display format users already have.
  const title = hasValue(info?.subtitle) ? `${info.title}: ${info.subtitle}` : info?.title;

  return {
    title,
    description: hasValue(info?.description) ? stripHtml(info.description) : undefined,
    firstPublishYear: parsePublishedYear(info?.publishedDate),
    numberOfPages: info?.pageCount,
    coverUrl: bestCoverUrl(info?.imageLinks),
    authorNames: info?.authors ?? [],
    subjects: splitCategories(info?.categories ?? []).slice(0, 25),
  };
}

class BookProvider implements MediaProvider {
  readonly type = WorkType.BOOK;
  readonly dailyGame = undefined;
  readonly defaultListTitle = "Reading List";

  async fetchAndCacheDetails(externalId: string): Promise<void> {
    // Skip the Google Books round trip when details are already cached — the
    // scheduled refresh keeps them fresh (mirrors the movie provider).
    if (await BookDetailsRepository.exists(externalId)) return;
    await BookDetailsRepository.insert(externalId, await fetchBookData(externalId));
  }

  async getExternalData(externalIds: string[]): Promise<Map<string, DetailedWorkData>> {
    const map = new Map<string, DetailedWorkData>();
    if (externalIds.length === 0) return map;

    const rows = await BookDetailsRepository.getDetails(externalIds);
    for (const row of rows) {
      const data: DetailedBookData = {
        kind: "book",
        title: row.title ?? "",
        description: row.description ?? undefined,
        authors: row.authors?.filter(Boolean) ?? [],
        subjects: row.subjects?.filter(Boolean) ?? [],
        firstPublishYear: numOrUndefined(row.first_publish_year),
        numberOfPages: numOrUndefined(row.number_of_pages),
        coverUrl: row.cover_url ?? undefined,
      };
      map.set(row.external_id, data);
    }
    return map;
  }

  // Book metadata is small enough that the summary IS the full shape.
  async getExternalDataSummary(externalIds: string[]): Promise<Map<string, WorkDataSummary>> {
    return this.getExternalData(externalIds);
  }

  // Books have no cast; the statistics equivalent (authors) already ships in
  // the summary payload.
  getCast(): Promise<Map<string, CastMember[]>> {
    return Promise.resolve(new Map<string, CastMember[]>());
  }

  resolveChild(): Promise<ListInsertDto | undefined> {
    return Promise.resolve(undefined);
  }

  async getDiscussionPrompt(work: { title: string; externalId: string | null }): Promise<string> {
    const label = await this.promptLabel(work);
    return `Generate 3 to 5 discussion prompts for a book club discussing ${label}. Every prompt must be specific to THIS book — naming its actual characters, plot points, themes, or passages — never a generic question that could apply to any book.

Order the prompts by depth: the first should be casual and easy to answer — a low-stakes entry point. Each subsequent prompt should be more thought-provoking than the last, with the final one being substantial — a real book-club-worthy question.

Whenever the book supports it, frame prompts as debates: questions with defensible answers on more than one side, designed to spark disagreement among friends rather than consensus. Keep each prompt succinct — one clear, concise question with no preamble.

If you do not recognize this book or cannot confirm it is a real book, return 0 questions.`;
  }

  async getFunFactsPrompt(work: { title: string; externalId: string | null }): Promise<string> {
    return funFactsPrompt({
      label: await this.promptLabel(work),
      unit: "book",
      club: "book club",
      finished: "read",
      spoilers: "Spoilers for this book are fine: everyone has read it.",
      trivia:
        "how the book was written, published and received — the author's inspirations and drafts, real people or places behind it, publication history, adaptations and awards.",
      revealed:
        "what the author has disclosed since about its story and characters, in interviews, essays, letters, afterwords or later books — what the ending meant, a character's backstory or fate, cut material, or an ambiguity they settled.",
    });
  }

  /** The quoted title with its authors and first publication year. */
  private async promptLabel(work: { title: string; externalId: string | null }): Promise<string> {
    if (!hasValue(work.externalId)) return `"${work.title}"`;
    const [firstPublishYear, authors] = await Promise.all([
      BookDetailsRepository.getFirstPublishYear(work.externalId),
      BookDetailsRepository.getAuthorNames(work.externalId),
    ]);
    const byline = hasElements(authors) ? ` by ${authors.join(" and ")}` : "";
    const yearSuffix = hasValue(firstPublishYear) ? ` (${firstPublishYear})` : "";
    return `"${work.title}"${byline}${yearSuffix}`;
  }

  // Google Books has no similar-volumes endpoint to draw candidates from.
  getSimilarWorks(): Promise<Map<string, SimilarWork[]>> {
    return Promise.resolve(new Map<string, SimilarWork[]>());
  }

  async refreshStaleDetails(limit: number): Promise<RefreshResult> {
    const stale = await BookDetailsRepository.getStalest(limit);

    const result: RefreshResult = { processed: 0, updated: 0, errors: [] };
    for (const external_id of stale) {
      result.processed++;
      try {
        await BookDetailsRepository.replace(external_id, await fetchBookData(external_id));
        result.updated++;
      } catch (error) {
        result.errors.push({
          externalId: external_id,
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }
    return result;
  }
}

export default new BookProvider();
