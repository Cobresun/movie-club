import { type WorkStatsData } from "../types";
import { asVideoGame } from "@/common/clubType/videoGame/data";

export const gameGenres = (work: WorkStatsData): readonly string[] =>
  asVideoGame(work.externalData)?.genres ?? [];
export const gamePlatforms = (work: WorkStatsData): readonly string[] =>
  asVideoGame(work.externalData)?.platforms ?? [];
export const gameDevelopers = (work: WorkStatsData): readonly string[] =>
  asVideoGame(work.externalData)?.developers ?? [];
