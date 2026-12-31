import {
  createCumulativeCountChartOptions,
  createHistogramOptions,
  createMonthlyActivityChartOptions,
} from "../scoring";
import { makeMovie } from "./fixtures";

// ─── fixtures ─────────────────────────────────────────────────────────────────

const members = [
  { id: "1", email: "dev@test.com", name: "dev" },
  { id: "2", email: "user@test.com", name: "user" },
];

// ─── createHistogramOptions ───────────────────────────────────────────────────

describe("createHistogramOptions", () => {
  const params = {
    workData: [
      makeMovie({ id: "a", userScores: { "1": 8, "2": 6 } }),
      makeMovie({ id: "b", userScores: { "1": 8.6 } }),
    ],
    members,
    compact: false,
  };

  it("draws one stacked series per member, named for the legend", () => {
    expect(createHistogramOptions(params).series).toMatchObject([
      { yName: "dev", stacked: true },
      { yName: "user", stacked: true },
    ]);
  });

  it("counts each member's scores into eleven whole-number bins", () => {
    const options = createHistogramOptions(params);
    const data = options.data ?? [];

    expect(data).toMatchObject([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((bin) => ({ bin })));
    // dev scored 8 and 8.6 — both floor into bin 8; user scored a single 6.
    expect(data[8]).toMatchObject({ "1": 2, "2": 0 });
    expect(data[6]).toMatchObject({ "1": 0, "2": 1 });
  });

  it("zeroes every bin for a club with no works", () => {
    const options = createHistogramOptions({ ...params, workData: [] });
    const data = options.data ?? [];

    expect(data.every((bin: Record<string, number>) => bin["1"] === 0 && bin["2"] === 0)).toBe(
      true,
    );
  });

  it("names both axes for what they plot", () => {
    const options = createHistogramOptions(params);

    expect(options.axes).toMatchObject({
      x: { position: "bottom", title: { enabled: true, text: "Score" } },
      y: { position: "left", title: { enabled: true, text: "Reviews" } },
    });
  });

  it("drops the axis titles in compact mode, where there is no room for them", () => {
    const options = createHistogramOptions({ ...params, compact: true });

    expect(options.axes).toMatchObject({
      x: { title: { enabled: false } },
      y: { title: { enabled: false } },
    });
  });
});

// ─── activity charts ──────────────────────────────────────────────────────────

describe("createMonthlyActivityChartOptions", () => {
  const points = [{ month: new Date("2024-03-01T00:00:00Z"), label: "Mar 2024", count: 3 }];

  it("names the series with the club's own count label", () => {
    const options = createMonthlyActivityChartOptions(points, "Books read");

    expect(options.series).toMatchObject([{ yName: "Books read" }]);
  });

  it("titles the count axis with the same label", () => {
    const options = createMonthlyActivityChartOptions(points, "Movies watched");

    expect(options.axes).toMatchObject({ y: { title: { text: "Movies watched" } } });
  });

  it("plots months on a time axis so gaps in activity stay visible", () => {
    expect(createMonthlyActivityChartOptions(points, "Movies watched").axes).toMatchObject({
      x: { type: "time" },
    });
  });
});

describe("createCumulativeCountChartOptions", () => {
  const points = [
    { date: new Date("2024-01-05T00:00:00Z"), title: "Inception", total: 1 },
    { date: new Date("2024-02-05T00:00:00Z"), title: "Dune", total: 2 },
  ];

  it("draws a running total as a line", () => {
    const options = createCumulativeCountChartOptions(points, "Movies watched");

    expect(options.series).toMatchObject([{ type: "line", yKey: "total" }]);
  });

  it("starts the count axis at zero", () => {
    const options = createCumulativeCountChartOptions(points, "Movies watched");

    expect(options.axes).toMatchObject({ y: { min: 0 } });
  });

  it("carries the club's count label onto the axis", () => {
    const options = createCumulativeCountChartOptions(points, "Books read");

    expect(options.axes).toMatchObject({ y: { title: { text: "Books read" } } });
  });
});
