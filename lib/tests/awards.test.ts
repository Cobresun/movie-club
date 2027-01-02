import {
  addCategory,
  addNomination,
  castBallot,
  createAwardsYearSchema,
  formatMovieCredits,
  makeBaseNomination,
  nomineeIdOf,
  removeNomination,
  renameCategory,
  scoreAward,
  stepChangeError,
} from "../awards";
import {
  AwardNomineeType,
  AwardsStep,
  type BaseAward,
  type BaseAwardNomination,
} from "../types/awards";

const nominee = (movieId: number, ranking: Record<string, number>): BaseAwardNomination => ({
  movieId,
  nominatedBy: ["1"],
  ranking,
});

const personNominee = (personId: number, ranking: Record<string, number>): BaseAwardNomination => ({
  personId,
  nominatedBy: ["1"],
  ranking,
});

const category = (
  title: string,
  nominations: BaseAwardNomination[] = [],
  nomineeType: AwardNomineeType = AwardNomineeType.Movie,
): BaseAward => ({ title, nomineeType, nominations });

const winners = (nominations: BaseAwardNomination[]) =>
  scoreAward(nominations)
    .results.filter((result) => result.winner)
    .map((result) => nomineeIdOf(result.nomination));

describe("scoreAward", () => {
  it("crowns the nominee with the lowest total rank", () => {
    const { results } = scoreAward([
      nominee(1, { a: 2, b: 2 }),
      nominee(2, { a: 1, b: 1 }),
      nominee(3, { a: 3, b: 3 }),
    ]);

    expect(results.map((result) => [nomineeIdOf(result.nomination), result.score])).toStrictEqual([
      [2, 2],
      [1, 4],
      [3, 6],
    ]);
    expect(results.map((result) => result.winner)).toStrictEqual([true, false, false]);
  });

  it("counts a nominee a voter never ranked as their last place, not as zero", () => {
    // `b` voted before nominee 3 existed; it must not win on b's empty column.
    expect(
      winners([nominee(1, { a: 2, b: 1 }), nominee(2, { a: 3, b: 2 }), nominee(3, { a: 1 })]),
    ).toStrictEqual([1]);
  });

  it("shares the win on a tie", () => {
    expect(winners([nominee(1, { a: 1, b: 2 }), nominee(2, { a: 2, b: 1 })])).toStrictEqual([1, 2]);
  });

  it("gives nominees on the same score the same place", () => {
    const { results } = scoreAward([
      nominee(1, { a: 1, b: 1 }),
      nominee(2, { a: 2, b: 3 }),
      nominee(3, { a: 3, b: 2 }),
      nominee(4, { a: 4, b: 4 }),
    ]);

    expect(results.map((result) => result.place)).toStrictEqual([1, 2, 2, 4]);
  });

  it("only counts the members who voted in the category", () => {
    expect(scoreAward([nominee(1, { a: 1 }), nominee(2, { a: 2 })]).voters).toStrictEqual(["a"]);
  });

  it("declares no winner when nobody voted, unless there was only one nominee", () => {
    expect(winners([nominee(1, {}), nominee(2, {})])).toStrictEqual([]);
    expect(winners([nominee(1, {})])).toStrictEqual([1]);
  });

  it("scores person nominees identically to movie nominees", () => {
    expect(
      winners([personNominee(101, { a: 2, b: 2 }), personNominee(202, { a: 1, b: 1 })]),
    ).toStrictEqual([202]);
  });
});

describe("stepChangeError", () => {
  const year = (step: AwardsStep, awards: BaseAward[] = [category("C")]) => ({
    step,
    awards,
    revealed: [],
  });

  it("steps back from nominations or voting even while members are still working", () => {
    const unfinished = [category("C", [nominee(1, {})])];
    expect(
      stepChangeError(year(AwardsStep.Nominations, unfinished), AwardsStep.CategorySelect, ["2"]),
    ).toBeUndefined();
    expect(
      stepChangeError(year(AwardsStep.Ratings, unfinished), AwardsStep.Nominations, ["2"]),
    ).toBeUndefined();
  });

  it("never steps back out of the ceremony", () => {
    expect(stepChangeError(year(AwardsStep.Presentation), AwardsStep.Ratings, [])).toBe(
      "The ceremony can't be undone",
    );
    expect(stepChangeError(year(AwardsStep.Completed), AwardsStep.Presentation, [])).toBe(
      "The ceremony can't be undone",
    );
  });

  it("refuses to jump back more than one step", () => {
    expect(stepChangeError(year(AwardsStep.Ratings), AwardsStep.CategorySelect, [])).toBeDefined();
  });

  it("refuses to skip a step", () => {
    expect(stepChangeError(year(AwardsStep.CategorySelect), AwardsStep.Ratings, [])).toBeDefined();
  });

  it("lets a second member make the move another just made", () => {
    expect(stepChangeError(year(AwardsStep.Ratings), AwardsStep.Ratings, ["1"])).toBeUndefined();
  });

  it("holds the ceremony open until every winner is out", () => {
    const ceremony = year(AwardsStep.Presentation, [
      category("A", [nominee(1, {})]),
      category("Nobody nominated"),
    ]);
    expect(stepChangeError(ceremony, AwardsStep.Completed, [])).toBe(
      "Reveal every winner before ending the ceremony",
    );
    expect(
      stepChangeError({ ...ceremony, revealed: ["A"] }, AwardsStep.Completed, []),
    ).toBeUndefined();
  });

  it("refuses to open nominations without a category", () => {
    expect(stepChangeError(year(AwardsStep.CategorySelect, []), AwardsStep.Nominations, [])).toBe(
      "Add at least one category before opening nominations",
    );
  });

  it("holds nominations open until every member has a nominee in every category", () => {
    const awards = [
      category("A", [nominee(1, {})]),
      category("B", [{ ...nominee(2, {}), nominatedBy: ["2"] }]),
    ];
    // Member 1 nominated in A only; member 2 in B only.
    expect(
      stepChangeError(year(AwardsStep.Nominations, awards), AwardsStep.Ratings, ["1", "2"]),
    ).toBe("Everyone has to finish nominating first (2 still to go)");

    // Backing an existing nominee counts.
    const backed = [
      category("A", [{ ...nominee(1, {}), nominatedBy: ["1", "2"] }]),
      category("B", [{ ...nominee(2, {}), nominatedBy: ["2", "1"] }]),
    ];
    expect(
      stepChangeError(year(AwardsStep.Nominations, backed), AwardsStep.Ratings, ["1", "2"]),
    ).toBeUndefined();
  });

  it("holds voting open until every member has ranked every contested category", () => {
    const awards = [
      category("A", [nominee(1, { a: 1, b: 2 }), nominee(2, { a: 2 })]),
      // A lone nominee needs no ballot.
      category("B", [nominee(3, {})]),
    ];
    expect(
      stepChangeError(year(AwardsStep.Ratings, awards), AwardsStep.Presentation, ["a", "b"]),
    ).toBe("Everyone has to finish voting first (1 still to go)");
    expect(
      stepChangeError(year(AwardsStep.Ratings, awards), AwardsStep.Presentation, ["a"]),
    ).toBeUndefined();
  });
});

function accepted<T>(result: T | { rejected: string }): T {
  if (typeof result === "object" && result !== null && "rejected" in result) {
    throw new Error(`Expected accepted awards change, got rejected: ${result.rejected}`);
  }
  return result;
}

describe("actor and director categories", () => {
  it("parses both legacy string categories and typed category inputs", () => {
    const parsed = createAwardsYearSchema.parse({
      year: 2026,
      categories: [
        "Best Picture",
        { title: "Best Actor", nomineeType: AwardNomineeType.Actor },
        { title: "Best Director", nomineeType: AwardNomineeType.Director },
      ],
    });

    expect(parsed.categories).toStrictEqual([
      { title: "Best Picture", nomineeType: AwardNomineeType.Movie },
      { title: "Best Actor", nomineeType: AwardNomineeType.Actor },
      { title: "Best Director", nomineeType: AwardNomineeType.Director },
    ]);
  });

  it("lets an empty category change its type, but locks it once nominations exist", () => {
    const empty = {
      step: AwardsStep.CategorySelect,
      awards: [category("Best Lead", [], AwardNomineeType.Movie)],
      revealed: [],
    };
    const changed = accepted(
      renameCategory(empty, {
        awardTitle: "Best Lead",
        title: "Best Actor",
        nomineeType: AwardNomineeType.Actor,
      }),
    );
    expect(changed.awards[0].nomineeType).toBe(AwardNomineeType.Actor);

    const withNominees = {
      step: AwardsStep.CategorySelect,
      awards: [category("Best Actor", [personNominee(7, {})], AwardNomineeType.Actor)],
      revealed: [],
    };
    expect(
      renameCategory(withNominees, {
        awardTitle: "Best Actor",
        title: "Best Actor",
        nomineeType: AwardNomineeType.Director,
      }),
    ).toStrictEqual({ rejected: "You can't change the type once nominations exist" });
  });

  it("uses person-specific wording and personId for actor and director nominations", () => {
    const added = accepted(
      addCategory(
        { step: AwardsStep.CategorySelect, awards: [], revealed: [] },
        "Best Actor",
        AwardNomineeType.Actor,
      ),
    );

    const nominating = { ...added, step: AwardsStep.Nominations };
    const first = accepted(
      addNomination(nominating, {
        awardTitle: "Best Actor",
        userId: "u1",
        nominee: makeBaseNomination(AwardNomineeType.Actor, 500),
      }),
    );

    expect(
      addNomination(first, {
        awardTitle: "Best Actor",
        userId: "u1",
        nominee: makeBaseNomination(AwardNomineeType.Actor, 500),
      }),
    ).toStrictEqual({ rejected: "You already nominated that actor" });

    const second = accepted(
      addNomination(first, {
        awardTitle: "Best Actor",
        userId: "u1",
        nominee: makeBaseNomination(AwardNomineeType.Actor, 501),
      }),
    );

    expect(
      addNomination(second, {
        awardTitle: "Best Actor",
        userId: "u1",
        nominee: makeBaseNomination(AwardNomineeType.Actor, 502),
      }),
    ).toStrictEqual({ rejected: "You can nominate up to 2 actors per category" });

    const voted = accepted(
      castBallot(
        { ...second, step: AwardsStep.Ratings },
        { awardTitle: "Best Actor", userId: "u1", nominees: [501, 500] },
      ),
    );
    expect(voted.awards[0].nominations.map((n) => [nomineeIdOf(n), n.ranking.u1])).toStrictEqual([
      [500, 2],
      [501, 1],
    ]);

    const withdrawn = accepted(
      removeNomination(second, {
        awardTitle: "Best Actor",
        userId: "u1",
        nomineeId: 500,
      }),
    );
    expect(withdrawn.awards[0].nominations.map(nomineeIdOf)).toStrictEqual([501]);
  });

  it("formats a person's year movie credits compactly", () => {
    expect(formatMovieCredits([])).toBeUndefined();
    expect(formatMovieCredits(["Moneyball"])).toBe("Moneyball");
    expect(formatMovieCredits(["Before Sunrise", "Before Sunrise"])).toBe("Before Sunrise");
    expect(formatMovieCredits(["Before Sunrise", "Before Sunset"])).toBe(
      "Before Sunrise, Before Sunset",
    );
    expect(formatMovieCredits(["Before Sunrise", "Before Sunset", "Before Midnight"])).toBe(
      "Before Sunrise, Before Sunset +1 more",
    );
  });
});
