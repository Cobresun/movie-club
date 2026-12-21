import { type AgCartesianChartOptions } from "ag-charts-community";

import { WorkType } from "../../../../lib/types/generated/db";
import { createHistogramOptions, createMonthlyCountChartOptions } from "../scoring";
import { type HistogramData, type MovieData } from "../types";

/**
 * ag-charts' options are wide unions that TypeScript cannot narrow from a
 * property read, and the codebase forbids `as` casts — so these runtime
 * predicates do the narrowing (the convention noted in testing.md).
 */
interface NamedSeries {
  yKey: string;
  yName?: string;
  // ag-charts widens `fill` to a gradient union; the tests only compare
  // identity, so keep it opaque rather than fighting the union.
  fill?: unknown;
  stacked?: boolean;
  type: string;
}

function isNamedSeries(series: unknown): series is NamedSeries {
  return typeof series === "object" && series !== null && "yKey" in series;
}

function seriesOf(options: AgCartesianChartOptions): NamedSeries[] {
  // Widen first: the declared element union has members without `yKey`, so
  // filtering the typed array cannot narrow to NamedSeries.
  const series: unknown[] = options.series ?? [];
  return series.filter(isNamedSeries);
}

interface TitledAxis {
  type: string;
  position?: string;
  min?: number;
  max?: number;
  title?: { enabled?: boolean; text?: string };
  label?: { fontSize?: number };
}

function isTitledAxis(axis: unknown): axis is TitledAxis {
  return typeof axis === "object" && axis !== null && "type" in axis;
}

function axisAt(options: AgCartesianChartOptions, position: string): TitledAxis | undefined {
  const axes: unknown[] = Object.values(options.axes ?? {});
  return axes.filter(isTitledAxis).find((axis) => axis.position === position);
}

// ─── fixtures ─────────────────────────────────────────────────────────────────

const members = [
  { id: "1", email: "dev@test.com", name: "dev" },
  { id: "2", email: "user@test.com", name: "user" },
];

const emptyBins: HistogramData[] = Array.from({ length: 11 }, (_, bin) => ({ bin }));

function work(id: string, userScores: Record<string, number>): MovieData {
  return {
    id,
    title: id,
    createdDate: "2024-05-01T00:00:00.000Z",
    externalId: id,
    imageUrl: undefined,
    average: 8,
    userScores,
    scores: {},
    dateWatched: "May 1, 2024",
    type: WorkType.MOVIE,
    genres: [],
    production_companies: [],
    production_countries: [],
    externalData: {
      kind: "movie",
      majorCastNames: [],
      directors: [],
      genres: [],
      production_companies: [],
      production_countries: [],
    },
  };
}

// ─── createHistogramOptions ───────────────────────────────────────────────────

describe("createHistogramOptions", () => {
  const params = {
    filteredWorkData: [work("a", { "1": 8, "2": 6 }), work("b", { "1": 8.6 })],
    histogramData: emptyBins,
    members,
    compact: false,
  };

  it("draws one stacked series per member, named for the legend", () => {
    const series = seriesOf(createHistogramOptions(params));

    expect(series.map((s) => s.yName)).toStrictEqual(["dev", "user"]);
    expect(series.every((s) => s.stacked === true)).toBe(true);
  });

  it("gives each member a distinct colour, matching their slot in the palette", () => {
    const fills = seriesOf(createHistogramOptions(params)).map((s) => s.fill);

    expect(new Set(fills).size).toBe(2);
  });

  it("recounts the bins from the filtered works rather than the passed-in totals", () => {
    const options = createHistogramOptions(params);
    const data = options.data ?? [];

    // dev scored 8 and 8.6 — both floor into bin 8; user scored a single 6.
    expect(data[8]).toMatchObject({ "1": 2, "2": 0 });
    expect(data[6]).toMatchObject({ "1": 0, "2": 1 });
  });

  it("zeroes every bin when the member filter excludes all works", () => {
    const options = createHistogramOptions({ ...params, filteredWorkData: [] });
    const data = options.data ?? [];

    expect(data.every((bin: Record<string, number>) => bin["1"] === 0 && bin["2"] === 0)).toBe(
      true,
    );
  });

  it("names both axes for what they plot", () => {
    const options = createHistogramOptions(params);

    expect(axisAt(options, "bottom")?.title).toMatchObject({ enabled: true, text: "Score" });
    expect(axisAt(options, "left")?.title).toMatchObject({ enabled: true, text: "Reviews" });
  });

  it("drops the axis titles in compact mode, where there is no room for them", () => {
    const options = createHistogramOptions({ ...params, compact: true });

    expect(axisAt(options, "bottom")?.title?.enabled).toBe(false);
    expect(axisAt(options, "left")?.title?.enabled).toBe(false);
  });
});

// ─── monthly counts ───────────────────────────────────────────────────────────

describe("createMonthlyCountChartOptions", () => {
  const points = [
    { month: "Jan", count: 9 },
    { month: "Feb", count: 0 },
  ];

  it("names the series with the club's own count label", () => {
    const [series] = seriesOf(createMonthlyCountChartOptions(points, "Books"));

    expect(series?.yName).toBe("Books");
  });

  it("steps the count axis in whole works", () => {
    const options = createMonthlyCountChartOptions(points, "Books");

    expect(axisAt(options, "left")).toMatchObject({ min: 0, interval: { step: 3 } });
  });
});
