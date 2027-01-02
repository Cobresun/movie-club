import { hasValue } from "../../../../lib/checks/checks.js";
import { type Award, type BaseAward } from "../../../../lib/types/awards";
import { WorkType } from "../../../../lib/types/generated/db";
import AwardsRepository from "../../repositories/AwardsRepository";
import { getProvider } from "../../utils/providers";
import { getTMDBPosterUrlBuilder } from "../../utils/tmdb";

interface NomineeCard {
  title: string;
  posterUrl: string;
}

/**
 * Cards for the nominees the club no longer lists, from the cached movie
 * details. Nominating a movie caches them, so this never reaches TMDB.
 */
async function cachedCards(movieIds: number[]): Promise<Map<number, NomineeCard>> {
  const cards = new Map<number, NomineeCard>();
  const details = await getProvider(WorkType.MOVIE).getExternalDataSummary(movieIds.map(String));
  const posterUrl = details.size > 0 ? await getTMDBPosterUrlBuilder() : undefined;
  for (const [externalId, data] of details) {
    if (data.kind !== "movie" || !hasValue(data.title)) continue;
    cards.set(Number(externalId), {
      title: data.title,
      posterUrl: hasValue(data.poster_path) && posterUrl ? posterUrl(data.poster_path) : "",
    });
  }
  return cards;
}

/**
 * Adds each nominee's title and poster, from the club's own copy of the movie,
 * or the cached movie details once the club has removed it from every list.
 * Open pages poll the year, so none of this asks TMDB. A nominee with neither
 * gets a card without a poster, so the rest of the year still loads.
 */
export async function describeNominees(clubId: string, awards: BaseAward[]): Promise<Award[]> {
  const movieIds = [...new Set(awards.flatMap((award) => award.nominations).map((n) => n.movieId))];
  const works = await AwardsRepository.getNomineeCards(clubId, movieIds.map(String));

  const titles = new Map(works.map((work) => [Number(work.external_id), work.title]));
  const clubCards = new Map<number, NomineeCard>();
  for (const { external_id, title, image_url } of works) {
    if (hasValue(image_url)) clubCards.set(Number(external_id), { title, posterUrl: image_url });
  }
  const cached = await cachedCards(movieIds.filter((movieId) => !clubCards.has(movieId)));

  return awards.map((award) => ({
    ...award,
    nominations: award.nominations.map((nomination) => {
      const { movieId } = nomination;
      const card = clubCards.get(movieId) ?? cached.get(movieId);
      return {
        ...nomination,
        movieTitle: card?.title ?? titles.get(movieId) ?? "Unknown movie",
        posterUrl: card?.posterUrl ?? "",
      };
    }),
  }));
}
