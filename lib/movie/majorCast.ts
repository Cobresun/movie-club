import { isDefined } from "../checks/checks.js";

/**
 * A movie's "major cast": the actors prominent enough that seeing them again
 * means something. An actor qualifies by billing, within the first
 * `MAJOR_CAST_SIZE`, or by being a star, with a TMDB popularity of at least
 * `STAR_POPULARITY`, because a large ensemble bills famous actors well down
 * its list (Tom Holland is 12th in Civil War).
 *
 * TMDB's popularity is a compressed score that drifts daily, not a 0-100 scale.
 * Over about 630 club movies, recognizable actors billed outside the top five
 * scored 6 and up, while 95% of ordinary supporting cast stayed under 4.
 */
export const MAJOR_CAST_SIZE = 5;
export const STAR_POPULARITY = 6;

/** Whether a cast member is "major" given their billing position and
 * popularity. `castOrder` is 0-based (0 = top-billed). */
export function isMajorCastMember(castOrder: number, popularity: number | undefined): boolean {
  return castOrder < MAJOR_CAST_SIZE || (isDefined(popularity) && popularity >= STAR_POPULARITY);
}

/** Names of a movie's major cast, preserving the given (billing) order. */
export function selectMajorCastNames(
  cast: {
    name: string;
    castOrder: number;
    popularity: number | undefined;
  }[],
): string[] {
  return cast
    .filter((member) => isMajorCastMember(member.castOrder, member.popularity))
    .map((member) => member.name);
}
