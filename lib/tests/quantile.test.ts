import { quantile } from "../quantile";

describe("quantile", () => {
  it("finds the middle value of a tallied distribution", () => {
    expect(
      quantile(
        [
          { value: 9, count: 1 },
          { value: 3, count: 2 },
          { value: 5, count: 2 },
        ],
        0.5,
      ),
    ).toBe(5);
  });

  it("averages the two middle values of an even count", () => {
    expect(
      quantile(
        [
          { value: 4, count: 1 },
          { value: 8, count: 1 },
        ],
        0.5,
      ),
    ).toBe(6);
  });

  it("interpolates the quartiles", () => {
    const tallies = [1, 2, 3, 4, 5].map((value) => ({ value, count: 1 }));
    expect(quantile(tallies, 0.25)).toBe(2);
    expect(quantile(tallies, 0.75)).toBe(4);
  });

  it("has no quantile of nothing", () => {
    expect(quantile([{ value: 3, count: 0 }], 0.5)).toBeUndefined();
  });
});
