import { http, HttpResponse } from "msw";
import { ref } from "vue";

import { AwardNomineeType, AwardsStep } from "../../../lib/types/awards";
import {
  useAddCategory,
  useAddNomination,
  useAwards,
  useDeleteCategory,
  useDeleteNomination,
  useSubmitRanking,
  useUpdateStep,
} from "../useAwards";
import { awardCategory, awardNominee, awardsApi, awardsYear } from "@/mocks/awards";
import memberData from "@/mocks/data/member.json";
import { server } from "@/mocks/server";
import { withSetup } from "@/tests/utils";

/** Runs the year query alongside the mutation under test. */
function withYear<T>(mutation: () => T) {
  return () => ({ year: useAwards(ref("test-club"), ref("2024")), mutation: mutation() });
}

/** The year's categories as `title:nomineeId+nomineeId`. */
function categories(year: ReturnType<typeof useAwards>) {
  return year.data.value?.awards.map(
    (award) => `${award.title}:${award.nominations.map((n) => n.nomineeId).join("+")}`,
  );
}

// ---------------------------------------------------------------------------
// useAwards
// ---------------------------------------------------------------------------

describe("useAwards", () => {
  it("swaps to the other year when the year ref changes", async () => {
    server.use(
      http.get("/api/club/:id/awards/:year", ({ params }) =>
        HttpResponse.json({ year: params.year, step: "nominations", awards: [] }),
      ),
    );

    const year = ref("2023");
    const { result } = withSetup(() => useAwards(ref("test-club"), year));

    await vi.waitFor(() => {
      expect(result.data.value?.year).toBe("2023");
    });

    year.value = "2024";

    await vi.waitFor(() => {
      expect(result.data.value?.year).toBe("2024");
    });
  });
});

// ---------------------------------------------------------------------------
// useUpdateStep
// ---------------------------------------------------------------------------

describe("useUpdateStep", () => {
  it("moves the year to the given step", async () => {
    server.use(...awardsApi([awardsYear(2024, { step: AwardsStep.Nominations })]));

    const { result } = withSetup(withYear(() => useUpdateStep("test-club", "2024")));

    await vi.waitFor(() => {
      expect(result.year.data.value?.step).toBe(AwardsStep.Nominations);
    });

    result.mutation.mutate(AwardsStep.Ratings);

    await vi.waitFor(() => {
      expect(result.year.data.value?.step).toBe(AwardsStep.Ratings);
    });
  });
});

// ---------------------------------------------------------------------------
// useAddCategory (optimistic)
// ---------------------------------------------------------------------------

describe("useAddCategory", () => {
  it("adds the category to the year with its nominee type", async () => {
    server.use(...awardsApi([awardsYear(2024)]));

    const { result } = withSetup(withYear(() => useAddCategory("test-club", "2024")));

    await vi.waitFor(() => {
      expect(categories(result.year)).toStrictEqual([]);
    });

    result.mutation.mutate({ title: "Best Actor", nomineeType: AwardNomineeType.Actor });

    await vi.waitFor(() => {
      expect(categories(result.year)).toStrictEqual(["Best Actor:"]);
      expect(result.year.data.value?.awards[0]?.nomineeType).toBe(AwardNomineeType.Actor);
    });
  });
});

// ---------------------------------------------------------------------------
// useDeleteCategory (optimistic)
// ---------------------------------------------------------------------------

describe("useDeleteCategory", () => {
  it("removes a category whose title needs escaping in the url", async () => {
    server.use(...awardsApi([awardsYear(2024, { awards: [awardCategory("Best Picture")] })]));

    const { result } = withSetup(withYear(() => useDeleteCategory("test-club", "2024")));

    await vi.waitFor(() => {
      expect(categories(result.year)).toStrictEqual(["Best Picture:"]);
    });

    result.mutation.mutate("Best Picture");

    await vi.waitFor(() => {
      expect(categories(result.year)).toStrictEqual([]);
    });
  });
});

// ---------------------------------------------------------------------------
// useAddNomination (optimistic)
// ---------------------------------------------------------------------------

describe("useAddNomination", () => {
  it("nominates the candidate for the category", async () => {
    server.use(
      ...awardsApi([
        awardsYear(2024, {
          step: AwardsStep.Nominations,
          awards: [awardCategory("Best Picture")],
        }),
      ]),
    );

    const { result } = withSetup(withYear(() => useAddNomination("test-club", "2024")));

    await vi.waitFor(() => {
      expect(categories(result.year)).toStrictEqual(["Best Picture:"]);
    });

    result.mutation.mutate({
      awardTitle: "Best Picture",
      candidate: {
        nomineeId: 278,
        title: "The Shawshank Redemption",
        posterUrl: "https://img.test/poster.jpg",
      },
    });

    await vi.waitFor(() => {
      expect(categories(result.year)).toStrictEqual(["Best Picture:278"]);
    });
  });
});

// ---------------------------------------------------------------------------
// useDeleteNomination (optimistic)
// ---------------------------------------------------------------------------

describe("useDeleteNomination", () => {
  it("takes the nomination off the category", async () => {
    server.use(
      ...awardsApi([
        awardsYear(2024, {
          step: AwardsStep.Nominations,
          awards: [
            awardCategory("Best Picture", {
              nominations: [
                awardNominee(278, { nominatedBy: [memberData.id] }),
                awardNominee(389, { nominatedBy: ["999"] }),
              ],
            }),
          ],
        }),
      ]),
    );

    const { result } = withSetup(withYear(() => useDeleteNomination("test-club", "2024")));

    await vi.waitFor(() => {
      expect(categories(result.year)).toStrictEqual(["Best Picture:278+389"]);
    });

    result.mutation.mutate({ awardTitle: "Best Picture", nomineeId: 278 });

    await vi.waitFor(() => {
      expect(categories(result.year)).toStrictEqual(["Best Picture:389"]);
    });
  });
});

// ---------------------------------------------------------------------------
// useSubmitRanking
// ---------------------------------------------------------------------------

describe("useSubmitRanking", () => {
  it("records the ranking in the order the caller gave", async () => {
    server.use(
      ...awardsApi([
        awardsYear(2024, {
          step: AwardsStep.Ratings,
          awards: [
            awardCategory("Best Picture", {
              nominations: [
                awardNominee(278, { nominatedBy: [memberData.id] }),
                awardNominee(389, { nominatedBy: ["999"] }),
              ],
            }),
          ],
        }),
      ]),
    );

    const rankings = () =>
      result.year.data.value?.awards[0]?.nominations.map(
        (n) => [n.nomineeId, Object.values(n.ranking)] as const,
      );

    const { result } = withSetup(withYear(() => useSubmitRanking("test-club", "2024")));

    await vi.waitFor(() => {
      expect(rankings()).toStrictEqual([
        [278, []],
        [389, []],
      ]);
    });

    result.mutation.mutate({ awardTitle: "Best Picture", nominees: [389, 278] });

    await vi.waitFor(() => {
      expect(rankings()).toStrictEqual([
        [278, [2]],
        [389, [1]],
      ]);
    });
  });
});
