import { formatMovieCredits, nomineeIdOf } from "../../../../lib/awards";
import { hasValue } from "../../../../lib/checks/checks.js";
import {
  type Award,
  type AwardNomination,
  AwardNomineeType,
  type BaseAward,
} from "../../../../lib/types/awards";
import AwardsRepository from "../../repositories/AwardsRepository";
import { getTMDBMovieCard, getTMDBPersonCard } from "../../utils/tmdb";

interface NomineeCard {
  title: string;
  posterUrl: string;
}

/** Records looked up on TMDB at a time. */
const CONCURRENCY = 10;

const UNKNOWN_TITLE: Record<AwardNomineeType, string> = {
  [AwardNomineeType.Movie]: "Unknown movie",
  [AwardNomineeType.Actor]: "Unknown actor",
  [AwardNomineeType.Director]: "Unknown director",
};

/**
 * Cards for `ids` from TMDB, a few at a time. A record TMDB fails to
 * return is logged and left out.
 */
async function lookUpCards(
  ids: number[],
  fetchCard: (id: number) => Promise<NomineeCard>,
  label: string,
): Promise<Map<number, NomineeCard>> {
  const cards = new Map<number, NomineeCard>();
  for (let i = 0; i < ids.length; i += CONCURRENCY) {
    const batch = ids.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(batch.map((id) => fetchCard(id)));
    batch.forEach((id, index) => {
      const result = results[index];
      if (result.status === "fulfilled") cards.set(id, result.value);
      else console.error(`Awards: no TMDB details for ${label} nominee ${id}`, result.reason);
    });
  }
  return cards;
}

/**
 * Adds each nominee's title, subtitle (for people, their year's movies), and
 * poster/portrait from the club's own cached data. Only a nominee no longer
 * cached in the database is looked up on TMDB, because open pages poll the
 * year. One TMDB can't describe either gets a card without an image, so the
 * rest of the year still loads.
 */
export async function describeNominees(
  clubId: string,
  year: number,
  awards: BaseAward[],
): Promise<Award[]> {
  const idsFor = (type: AwardNomineeType) => [
    ...new Set(
      awards
        .filter((award) => award.nomineeType === type)
        .flatMap((award) => award.nominations)
        .map(nomineeIdOf),
    ),
  ];

  const movieIds = idsFor(AwardNomineeType.Movie);
  const actorIds = idsFor(AwardNomineeType.Actor);
  const directorIds = idsFor(AwardNomineeType.Director);

  const [works, people] = await Promise.all([
    AwardsRepository.getNomineeCards(clubId, movieIds.map(String)),
    AwardsRepository.getPersonNomineeCards(clubId, year, { actorIds, directorIds }),
  ]);

  const movieTitles = new Map(works.map((work) => [Number(work.external_id), work.title]));
  const clubMovieCards = new Map<number, NomineeCard>();
  for (const { external_id, title, image_url } of works) {
    if (hasValue(image_url))
      clubMovieCards.set(Number(external_id), { title, posterUrl: image_url });
  }

  const missingMovieIds = movieIds.filter((id) => !clubMovieCards.has(id));
  const missingPersonIds = [
    ...new Set([
      ...actorIds.filter((id) => !people.actors.has(id)),
      ...directorIds.filter((id) => !people.directors.has(id)),
    ]),
  ];

  const [tmdbMovieCards, tmdbPersonCards] = await Promise.all([
    lookUpCards(missingMovieIds, getTMDBMovieCard, "movie"),
    lookUpCards(missingPersonIds, getTMDBPersonCard, "person"),
  ]);

  return awards.map((award) => ({
    ...award,
    nominations: award.nominations.map((nomination): AwardNomination => {
      const nomineeId = nomineeIdOf(nomination);
      if (award.nomineeType === AwardNomineeType.Movie) {
        const card = clubMovieCards.get(nomineeId) ?? tmdbMovieCards.get(nomineeId);
        return {
          nomineeId,
          nominatedBy: nomination.nominatedBy,
          ranking: nomination.ranking,
          title: card?.title ?? movieTitles.get(nomineeId) ?? UNKNOWN_TITLE[award.nomineeType],
          posterUrl: card?.posterUrl ?? "",
        };
      }

      const cached =
        award.nomineeType === AwardNomineeType.Actor
          ? people.actors.get(nomineeId)
          : people.directors.get(nomineeId);
      const fallback = tmdbPersonCards.get(nomineeId);
      const subtitle = cached ? formatMovieCredits(cached.movieTitles) : undefined;
      return {
        nomineeId,
        nominatedBy: nomination.nominatedBy,
        ranking: nomination.ranking,
        title: cached?.name ?? fallback?.title ?? UNKNOWN_TITLE[award.nomineeType],
        ...(hasValue(subtitle) ? { subtitle } : {}),
        posterUrl: cached?.posterUrl ?? fallback?.posterUrl ?? "",
      };
    }),
  }));
}
