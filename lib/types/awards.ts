import { z } from "zod";

export enum AwardsStep {
  CategorySelect = 0,
  Nominations = 1,
  Ratings = 2,
  Presentation = 3,
  Completed = 4,
}

export enum AwardNomineeType {
  Movie = "movie",
  Actor = "actor",
  Director = "director",
}

const nominationVotesSchema = z.object({
  nominatedBy: z.array(z.string()),
  ranking: z.record(z.string(), z.number()),
});

export const baseMovieNominationSchema = nominationVotesSchema.extend({
  movieId: z.number(),
});

export const basePersonNominationSchema = nominationVotesSchema.extend({
  personId: z.number(),
});

// Stored nominations keep `movieId` for movie categories (matching existing
// years in `awards_temp`) and store `personId` for actor/director categories.
export const baseAwardNominationSchema = z.union([
  baseMovieNominationSchema,
  basePersonNominationSchema,
]);

export const baseAwardSchema = z.object({
  title: z.string(),
  nomineeType: z.enum(AwardNomineeType).default(AwardNomineeType.Movie),
  nominations: z.array(baseAwardNominationSchema),
});

export const awardsDataSchema = z.object({
  step: z.enum(AwardsStep),
  awards: z.array(baseAwardSchema),
  // The categories whose winner is out, in the order the ceremony revealed
  // them. Years stored before reveals were shared don't have it.
  revealed: z.array(z.string()).default([]),
});

export const baseClubAwardsSchema = awardsDataSchema.extend({
  year: z.number(),
});

// Inferred types from Zod schemas
export type BaseAwardNomination = z.infer<typeof baseAwardNominationSchema>;
export type BaseAward = z.infer<typeof baseAwardSchema>;
export type AwardsData = z.infer<typeof awardsDataSchema>;
export type BaseClubAwards = z.infer<typeof baseClubAwardsSchema>;

export interface AwardNomination {
  nomineeId: number;
  nominatedBy: string[];
  ranking: Record<string, number>;
  /** Movie title or person's name. */
  title: string;
  /** For people, the club's reviewed movies from that year they worked on. */
  subtitle?: string;
  /** Poster URL for movies, or profile photo URL for people (empty if none). */
  posterUrl: string;
}

export interface Award extends Omit<BaseAward, "nominations"> {
  nominations: AwardNomination[];
}

export interface ClubAwards extends Omit<BaseClubAwards, "awards"> {
  awards: Award[];
}

export interface AwardPersonCredit {
  movieId: number;
  movieTitle: string;
  character?: string;
}

export interface AwardPersonCandidate {
  personId: number;
  name: string;
  posterUrl: string;
  isMajor: boolean;
  /** Best (lowest) billing order across the year's movies, used as a tie-breaker. */
  bestOrder?: number;
  credits: AwardPersonCredit[];
}

export interface AwardYearPeople {
  actors: AwardPersonCandidate[];
  directors: AwardPersonCandidate[];
}
