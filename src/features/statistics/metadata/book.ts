import { type WorkStatsData } from "../types";
import { asBook } from "@/common/clubType/book/data";

export const bookSubjects = (work: WorkStatsData): readonly string[] =>
  asBook(work.externalData)?.subjects ?? [];
export const bookAuthors = (work: WorkStatsData): readonly string[] =>
  asBook(work.externalData)?.authors ?? [];

export const totalPages = (works: WorkStatsData[]): number =>
  works.reduce((sum, work) => sum + (asBook(work.externalData)?.numberOfPages ?? 0), 0);
