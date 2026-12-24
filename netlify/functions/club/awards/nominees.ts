import { hasValue } from "../../../../lib/checks/checks.js";
import { type Award, type BaseAward } from "../../../../lib/types/awards";
import AwardsRepository from "../../repositories/AwardsRepository";
import { getTMDBMovieCard } from "../../utils/tmdb";

interface NomineeCard {
  title: string;
  posterUrl: string;
}

/** Movies looked up on TMDB at a time. */
const CONCURRENCY = 10;

/**
 * Cards for `movieIds` from TMDB, a few at a time. A movie TMDB fails to
 * return is logged and left out.
 */
async function lookUpCards(movieIds: number[]): Promise<Map<number, NomineeCard>> {
  const cards = new Map<number, NomineeCard>();
  for (let i = 0; i < movieIds.length; i += CONCURRENCY) {
    const batch = movieIds.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(batch.map((movieId) => getTMDBMovieCard(movieId)));
    batch.forEach((movieId, index) => {
      const result = results[index];
      if (result.status === "fulfilled") cards.set(movieId, result.value);
      else console.error(`Awards: no TMDB details for nominee ${movieId}`, result.reason);
    });
  }
  return cards;
}

/**
 * Adds each nominee's title and poster, from the club's own copy of the movie.
 * Only a nominee the club has since removed from every list is looked up on
 * TMDB, because open pages poll the year. One TMDB can't describe either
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
  const tmdbCards = await lookUpCards(movieIds.filter((movieId) => !clubCards.has(movieId)));

  return awards.map((award) => ({
    ...award,
    nominations: award.nominations.map((nomination) => {
      const { movieId } = nomination;
      const card = clubCards.get(movieId) ?? tmdbCards.get(movieId);
      return {
        ...nomination,
        movieTitle: card?.title ?? titles.get(movieId) ?? "Unknown movie",
        posterUrl: card?.posterUrl ?? "",
      };
    }),
  }));
}
