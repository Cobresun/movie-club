import { createAwardsYearSchema } from "../../../../lib/awards";
import { AwardsStep, type AwardYearPeople, type ClubAwards } from "../../../../lib/types/awards";
import AwardsRepository from "../../repositories/AwardsRepository";
import { parseBody } from "../../utils/parseBody";
import { badRequest, notFound, ok } from "../../utils/responses";
import { isRouterResponse, Router } from "../../utils/router";
import { secured } from "../../utils/session";
import { type ClubRequest } from "../../utils/validation";
import categoryRouter from "./category";
import nominationRouter from "./nomination";
import { describeNominees } from "./nominees";
import { getYearPeople } from "./people";
import rankingRouter from "./ranking";
import revealRouter from "./reveal";
import stepHandler from "./step";
import { type ClubAwardRequest, validYear } from "./utils";

const router = new Router<ClubRequest>("/api/club/:clubSlug/awards");
router.use("/:year<\\d+>/category", validYear, categoryRouter);
router.use("/:year<\\d+>/step", validYear, stepHandler);
router.use("/:year<\\d+>/nomination", validYear, nominationRouter);
router.use("/:year<\\d+>/ranking", validYear, rankingRouter);
router.use("/:year<\\d+>/reveal", validYear, revealRouter);

router.get(
  "/:year<\\d+>/people",
  validYear,
  secured<ClubAwardRequest>,
  async ({ clubId, year }, res) => {
    const people = await getYearPeople(clubId, year);
    return res(ok<AwardYearPeople>(people));
  },
);

router.get("/:year<\\d+>", validYear, async ({ clubId, year }, res) => {
  const awardsData = await AwardsRepository.getByYear(clubId, year);
  if (!awardsData) {
    return res(notFound("Awards not found"));
  }

  const retObj: ClubAwards = {
    ...awardsData,
    year,
    awards: await describeNominees(clubId, year, awardsData.awards),
  };
  return res(ok<ClubAwards>(retObj));
});

router.delete(
  "/:year<\\d+>",
  validYear,
  secured<ClubAwardRequest>,
  async ({ clubId, year }, res) => {
    await AwardsRepository.deleteByYear(clubId, year);
    return res(ok());
  },
);

router.post("/", secured<ClubRequest>, async ({ event, clubId }, res) => {
  const body = parseBody(event, createAwardsYearSchema, res);
  if (isRouterResponse(body)) return body;
  const { year, categories } = body;

  const available = await AwardsRepository.getAvailableYears(clubId);
  if (!available.includes(year)) {
    return res(
      badRequest(
        `${year} isn't available: the club has no reviewed movies from it, or it already has awards`,
      ),
    );
  }

  const created = await AwardsRepository.create(clubId, year, {
    step: AwardsStep.CategorySelect,
    awards: categories.map(({ title, nomineeType }) => ({ title, nomineeType, nominations: [] })),
    revealed: [],
  });
  if (!created) return res(badRequest(`This club already has ${year} awards`));

  return res(ok());
});

router.get("/available-years", async ({ clubId }, res) => {
  const years = await AwardsRepository.getAvailableYears(clubId);
  return res(ok<number[]>(years));
});

router.get("/years", async ({ clubId }, res) => {
  const years = await AwardsRepository.getYears(clubId);
  return res(ok<number[]>(years));
});

export default router;
