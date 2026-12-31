import { type WorkStatsData } from "../types";
import { asAlbum } from "@/common/clubType/album/data";

export const albumArtists = (work: WorkStatsData): readonly string[] =>
  asAlbum(work.externalData)?.artists ?? [];
export const albumGenres = (work: WorkStatsData): readonly string[] =>
  asAlbum(work.externalData)?.genres ?? [];

export const totalListeningMinutes = (works: WorkStatsData[]): number =>
  works.reduce((sum, work) => sum + (asAlbum(work.externalData)?.runtime ?? 0), 0);
