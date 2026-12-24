import { hasValue } from "../../../../lib/checks/checks.js";
import { type Award, type BaseAward } from "../../../../lib/types/awards";
import AwardsRepository from "../../repositories/AwardsRepository";
import { getTMDBMovieCard } from "../../utils/tmdb";

/**
 * Adds each nominee's title and poster, from the club's own copy of the movie.
 * Only a nominee the club has since removed from every list is looked up on
 * TMDB, because open pages poll the year.
 */
export async function describeNominees(clubId: string, awards: BaseAward[]): Promise<Award[]> {
  const movieIds = new Set(awards.flatMap((award) => award.nominations).map((n) => n.movieId));
  const works = await AwardsRepository.getNomineeCards(clubId, [...movieIds].map(String));

  const cards = new Map<number, { title: string; posterUrl: string }>();
  for (const { external_id, title, image_url } of works) {
    if (hasValue(image_url)) cards.set(Number(external_id), { title, posterUrl: image_url });
  }

  return Promise.all(
    awards.map(async (award) => ({
      ...award,
      nominations: await Promise.all(
        award.nominations.map(async (nomination) => {
          const { title, posterUrl } =
            cards.get(nomination.movieId) ?? (await getTMDBMovieCard(nomination.movieId));
          return { ...nomination, movieTitle: title, posterUrl };
        }),
      ),
    })),
  );
}
