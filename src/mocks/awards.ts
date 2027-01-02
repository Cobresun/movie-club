import { http, HttpResponse } from "msw";
import { z } from "zod";

import {
  addCategory,
  addNomination,
  awardCategoryInputSchema,
  awardNomineeTypeSchema,
  type AwardsRejection,
  type AwardsState,
  castBallot,
  formatMovieCredits,
  removeCategory,
  removeNomination,
  renameCategory,
  reorderCategories,
  revealCategory,
} from "../../lib/awards";
import {
  type Award,
  type AwardNomination,
  AwardNomineeType,
  AwardsStep,
  type AwardYearPeople,
  type ClubAwards,
} from "../../lib/types/awards";
import memberData from "@/mocks/data/member.json";

const createYearPayloadSchema = z.object({
  year: z.number(),
  categories: z.array(awardCategoryInputSchema),
});

const stepPayloadSchema = z.object({
  step: z.enum(AwardsStep),
});

const addCategoryPayloadSchema = z.object({
  title: z.string(),
  nomineeType: awardNomineeTypeSchema.default(AwardNomineeType.Movie),
});

const renamePayloadSchema = z.object({
  awardTitle: z.string(),
  title: z.string(),
  nomineeType: awardNomineeTypeSchema.optional(),
});

const categoriesPayloadSchema = z.object({
  categories: z.array(z.string()),
});

const nominationPayloadSchema = z.object({
  awardTitle: z.string(),
  nomineeId: z.number(),
});

const revealPayloadSchema = z.object({
  awardTitle: z.string(),
});

const rankingPayloadSchema = z.object({
  awardTitle: z.string(),
  nominees: z.array(z.number()),
});

export const awardCategory = (title: string, overrides: Partial<Award> = {}): Award => ({
  title,
  nomineeType: AwardNomineeType.Movie,
  nominations: [],
  ...overrides,
});

export const awardNominee = (
  nomineeId: number,
  overrides: Partial<AwardNomination> = {},
): AwardNomination => ({
  nomineeId,
  title: `Movie ${nomineeId}`,
  posterUrl: `https://img.test/${nomineeId}.jpg`,
  nominatedBy: [],
  ranking: {},
  ...overrides,
});

export const awardsYear = (year: number, overrides: Partial<ClubAwards> = {}): ClubAwards => ({
  year,
  step: AwardsStep.CategorySelect,
  awards: [],
  revealed: [],
  ...overrides,
});

const badRequest = (error: string) => HttpResponse.json({ error }, { status: 400 });
const ok = () => new HttpResponse(null, { status: 200 });

/**
 * A club's awards that keep what the mutations send them, so a test can open a
 * year, edit it and move it along, then read the result back off the screen —
 * the same round trip the API gives the app. Writes are attributed to the
 * member `logIn()` signs in, the way the server attributes them to the session.
 * `reviewedYears` are the years the club reviewed movies in, which are the only
 * ones a year can be opened for.
 */
export const awardsApi = (
  initial: ClubAwards[] = [],
  reviewedYears: number[] = [],
  people: AwardYearPeople = { actors: [], directors: [] },
) => {
  const years = new Map(initial.map((entry) => [entry.year, structuredClone(entry)]));
  const base = "/api/club/:id/awards";
  const yearOf = (params: { year?: unknown }) => years.get(Number(params.year));
  const available = () =>
    [...new Set(reviewedYears)].filter((year) => !years.has(year)).sort((a, b) => b - a);
  const awardTitleOf = (request: Request) =>
    new URL(request.url).searchParams.get("awardTitle") ?? "";
  const update = (
    params: { year?: unknown },
    change: (entry: ClubAwards) => AwardsState<AwardNomination> | AwardsRejection,
  ) => {
    const entry = yearOf(params);
    if (!entry) return new HttpResponse(null, { status: 404 });
    const changed = change(entry);
    if ("rejected" in changed) return badRequest(changed.rejected);
    years.set(entry.year, { ...entry, ...changed });
    return ok();
  };

  const nomineeFor = (award: Award | undefined, nomineeId: number): AwardNomination => {
    if (award && award.nomineeType !== AwardNomineeType.Movie) {
      const pool = award.nomineeType === AwardNomineeType.Actor ? people.actors : people.directors;
      const person = pool.find((candidate) => candidate.personId === nomineeId);
      if (person) {
        return {
          nomineeId,
          title: person.name,
          subtitle: formatMovieCredits(person.credits.map((credit) => credit.movieTitle)),
          posterUrl: person.posterUrl,
          nominatedBy: [],
          ranking: {},
        };
      }
    }
    return awardNominee(nomineeId);
  };

  return [
    http.get(`${base}/years`, () => HttpResponse.json([...years.keys()].sort((a, b) => b - a))),
    http.get(`${base}/available-years`, () => HttpResponse.json(available())),
    http.get(`${base}/:year/people`, () => HttpResponse.json<AwardYearPeople>(people)),
    http.post(base, async ({ request }) => {
      const { year, categories } = createYearPayloadSchema.parse(await request.json());
      if (!available().includes(year)) return badRequest(`${year} isn't available`);
      years.set(
        year,
        awardsYear(year, {
          awards: categories.map(({ title, nomineeType }) => ({
            title,
            nomineeType,
            nominations: [],
          })),
        }),
      );
      return ok();
    }),
    http.get(`${base}/:year`, ({ params }) => {
      const entry = yearOf(params);
      return entry ? HttpResponse.json(entry) : new HttpResponse(null, { status: 404 });
    }),
    http.delete(`${base}/:year`, ({ params }) => {
      years.delete(Number(params.year));
      return ok();
    }),
    http.put(`${base}/:year/step`, async ({ request, params }) => {
      const { step } = stepPayloadSchema.parse(await request.json());
      return update(params, (entry) => ({ ...entry, step }));
    }),
    http.post(`${base}/:year/category`, async ({ request, params }) => {
      const { title, nomineeType } = addCategoryPayloadSchema.parse(await request.json());
      return update(params, (entry) => addCategory(entry, title, nomineeType));
    }),
    http.put(`${base}/:year/category`, async ({ request, params }) => {
      const { categories } = categoriesPayloadSchema.parse(await request.json());
      return update(params, (entry) => reorderCategories(entry, categories));
    }),
    http.put(`${base}/:year/category/name`, async ({ request, params }) => {
      const rename = renamePayloadSchema.parse(await request.json());
      return update(params, (entry) => renameCategory(entry, rename));
    }),
    http.delete(`${base}/:year/category`, ({ request, params }) =>
      update(params, (entry) => removeCategory(entry, awardTitleOf(request))),
    ),
    http.post(`${base}/:year/nomination`, async ({ request, params }) => {
      const { awardTitle, nomineeId } = nominationPayloadSchema.parse(await request.json());
      return update(params, (entry) => {
        const award = entry.awards.find((candidate) => candidate.title === awardTitle);
        return addNomination(entry, {
          awardTitle,
          userId: memberData.id,
          nominee: nomineeFor(award, nomineeId),
        });
      });
    }),
    http.delete(`${base}/:year/nomination/:nomineeId`, ({ request, params }) =>
      update(params, (entry) =>
        removeNomination(entry, {
          awardTitle: awardTitleOf(request),
          userId: memberData.id,
          nomineeId: Number(params.nomineeId),
        }),
      ),
    ),
    http.post(`${base}/:year/ranking`, async ({ request, params }) => {
      const ballot = rankingPayloadSchema.parse(await request.json());
      return update(params, (entry) => castBallot(entry, { ...ballot, userId: memberData.id }));
    }),
    http.post(`${base}/:year/reveal`, async ({ request, params }) => {
      const { awardTitle } = revealPayloadSchema.parse(await request.json());
      return update(params, (entry) => revealCategory(entry, awardTitle));
    }),
  ];
};
