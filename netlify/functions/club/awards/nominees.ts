import { formatMovieCredits, nomineeIdOf } from "../../../../lib/awards";
import { hasValue } from "../../../../lib/checks/checks.js";
import {
  type Award,
  type AwardNomination,
  AwardNomineeType,
  type BaseAward,
} from "../../../../lib/types/awards";
import { WorkType } from "../../../../lib/types/generated/db";
import AwardsRepository from "../../repositories/AwardsRepository";
import { getProvider } from "../../utils/providers";
import { getTMDBPosterUrlBuilder } from "../../utils/tmdb";
import { getPersonNomineeCards } from "./people";

interface NomineeCard {
  title: string;
  posterUrl: string;
}

const UNKNOWN_TITLE: Record<AwardNomineeType, string> = {
  [AwardNomineeType.Movie]: "Unknown movie",
  [AwardNomineeType.Actor]: "Unknown actor",
  [AwardNomineeType.Director]: "Unknown director",
};

/**
 * Cards for the movie nominees the club no longer lists, from the cached movie
 * details. Nominating a movie caches them, so this never reaches TMDB.
 */
async function cachedMovieCards(movieIds: number[]): Promise<Map<number, NomineeCard>> {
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
 * Adds each nominee's title, subtitle (for people, their year's movies), and
 * poster/portrait from the club's own rows or cached metadata tables
 * (`movie_details`, `movie_actors`, `movie_directors`). Open pages poll the
 * year, so none of this asks TMDB. A nominee with no cached record gets a card
 * without an image, so the rest of the year still loads.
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
    getPersonNomineeCards(clubId, year, { actorIds, directorIds }),
  ]);

  const movieTitles = new Map(works.map((work) => [Number(work.external_id), work.title]));
  const clubMovieCards = new Map<number, NomineeCard>();
  for (const { external_id, title, image_url } of works) {
    if (hasValue(image_url))
      clubMovieCards.set(Number(external_id), { title, posterUrl: image_url });
  }

  const cachedMovies = await cachedMovieCards(movieIds.filter((id) => !clubMovieCards.has(id)));

  return awards.map((award) => ({
    ...award,
    nominations: award.nominations.map((nomination): AwardNomination => {
      const nomineeId = nomineeIdOf(nomination);
      if (award.nomineeType === AwardNomineeType.Movie) {
        const card = clubMovieCards.get(nomineeId) ?? cachedMovies.get(nomineeId);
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
      const subtitle = cached ? formatMovieCredits(cached.movieTitles) : undefined;
      return {
        nomineeId,
        nominatedBy: nomination.nominatedBy,
        ranking: nomination.ranking,
        title: cached?.name ?? UNKNOWN_TITLE[award.nomineeType],
        ...(hasValue(subtitle) ? { subtitle } : {}),
        posterUrl: cached?.posterUrl ?? "",
      };
    }),
  }));
}
