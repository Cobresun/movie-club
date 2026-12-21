import {
  type AgBarSeriesTooltipRendererParams,
  type AgCartesianChartOptions,
  type AgLineSeriesTooltipRendererParams,
} from "ag-charts-community";

import { isDefined } from "../../../lib/checks/checks.js";
import { type Member } from "../../../lib/types/club";
import {
  type HistogramData,
  type MonthlyCount,
  type ScoreTrendPoint,
  type WorkStatsData,
} from "./types";
import {
  axisLabelFontSize,
  baseChartOptions,
  baseLegendOptions,
  CHART_SURFACE,
  CLUB_SERIES_COLOR,
  memberSeriesColor,
} from "@/common/chartPalette";

export const createHistogramData = (scores: number[]): HistogramData[] => {
  if (scores.length === 0) return [];

  const bins: HistogramData[] = Array.from({ length: 11 }, (_, i) => ({
    bin: i,
    ...Object.fromEntries(scores.map((_score, index) => [index, 0])),
  }));
  return bins;
};

export interface HistogramChartParams {
  filteredWorkData: WorkStatsData[];
  histogramData: HistogramData[];
  members: Member[];
  compact: boolean;
}

export function createHistogramOptions(params: HistogramChartParams): AgCartesianChartOptions {
  const { filteredWorkData, histogramData, members, compact } = params;

  const filteredHistData = histogramData.map((bin) => {
    const filtered = { ...bin };
    members.forEach((member) => {
      filtered[member.id] = 0;
    });
    return filtered;
  });

  filteredWorkData.forEach((movie) => {
    members.forEach((member) => {
      const rawScore = movie.userScores[member.id];
      if (!isDefined(rawScore)) return;
      const score = Math.floor(rawScore);
      if (!isNaN(score)) {
        filteredHistData[score][member.id] += 1;
      }
    });
  });

  return {
    ...baseChartOptions(compact),
    data: filteredHistData,
    // Stacked (not grouped) bars: one readable column per score bin however
    // many members the club has — grouped slivers were unreadable on phones.
    series: members.map((member, index) => {
      const fill = memberSeriesColor(index);
      return {
        type: "bar" as const,
        direction: "vertical" as const,
        stacked: true,
        xKey: "bin",
        xName: "Score",
        yKey: member.id,
        yName: member.name,
        fill,
        // Surface-colored seam keeps touching stack segments separable.
        stroke: CHART_SURFACE,
        strokeWidth: 1,
        showInLegend: true,
        tooltip: {
          renderer(tooltipParams: AgBarSeriesTooltipRendererParams<HistogramData>) {
            return (
              `<div class="ag-chart-tooltip-title" style="background-color: ${fill}">${member.name}</div>` +
              `<div class="ag-chart-tooltip-content">` +
              `${tooltipParams.xName}: ${tooltipParams.datum.bin}` +
              `</br>` +
              `${tooltipParams.yName}: ${tooltipParams.datum[member.id]}` +
              `</div>`
            );
          },
        },
      };
    }),
    axes: {
      x: {
        type: "category",
        position: "bottom",
        label: { fontSize: axisLabelFontSize(compact) },
        title: { enabled: !compact, text: "Score" },
      },
      y: {
        type: "number",
        position: "left",
        label: { fontSize: axisLabelFontSize(compact) },
        title: { enabled: !compact, text: "Reviews" },
      },
    },
    legend: baseLegendOptions(compact),
  };
}

export function createScoreTrendChartOptions(
  trendData: Map<string, ScoreTrendPoint[]>,
  members: Member[],
  compact = false,
): AgCartesianChartOptions {
  const allAverages = [...trendData.values()].flatMap((points) =>
    points.map((p) => p.rollingAverage),
  );
  const dataMin = allAverages.length > 0 ? Math.min(...allAverages) : 0;
  const yMin = Math.max(0, Math.floor(dataMin) - 1);

  // Color by position in the full member list (not the filtered one) so each
  // member wears the same color here as in the distribution chart.
  const series = members
    .map((member, memberIndex) => ({
      member,
      color: memberSeriesColor(memberIndex),
    }))
    .filter(({ member }) => trendData.has(member.id))
    .map(({ member, color }) => ({
      type: "line" as const,
      data: trendData.get(member.id),
      xKey: "date",
      xName: "Date",
      yKey: "rollingAverage",
      yName: member.name,
      strokeWidth: 2.5,
      stroke: color,
      marker: {
        size: 4,
        fill: color,
      },
      interpolation: { type: "smooth" as const },
      tooltip: {
        renderer(params: AgLineSeriesTooltipRendererParams<ScoreTrendPoint>) {
          return (
            `<div class="ag-chart-tooltip-title" style="background-color: ${color}">${member.name}</div>` +
            `<div class="ag-chart-tooltip-content">${
              params.datum.movieTitle
            }<br/>Score: ${params.datum.actualScore}` +
            `<br/>Rolling Avg: ${params.datum.rollingAverage}` +
            `</div>`
          );
        },
      },
    }));

  return {
    ...baseChartOptions(compact),
    series,
    axes: {
      x: {
        type: "time",
        position: "bottom",
        label: {
          format: "%b %Y",
          fontSize: axisLabelFontSize(compact),
        },
      },
      y: {
        type: "number",
        position: "left",
        nice: false,
        min: yMin,
        max: 10,
        label: { fontSize: axisLabelFontSize(compact) },
        title: { enabled: !compact, text: "Rolling Avg Score" },
      },
    },
    legend: baseLegendOptions(compact),
  };
}

/** Few enough gridlines to read, and never one between two whole works. */
const MAX_COUNT_GRIDLINES = 4;

export function createMonthlyCountChartOptions(
  points: MonthlyCount[],
  countLabel: string,
  compact = false,
): AgCartesianChartOptions {
  const highest = Math.max(1, ...points.map(({ count }) => count));

  return {
    ...baseChartOptions(compact),
    height: compact ? 180 : 220,
    data: points,
    series: [
      {
        type: "bar" as const,
        direction: "vertical" as const,
        xKey: "month",
        xName: "Month",
        yKey: "count",
        yName: countLabel,
        fill: CLUB_SERIES_COLOR,
        cornerRadius: 4,
        tooltip: {
          renderer(params: AgBarSeriesTooltipRendererParams<MonthlyCount>) {
            return (
              `<div class="ag-chart-tooltip-title" style="background-color: ${CLUB_SERIES_COLOR}">${params.datum.month}</div>` +
              `<div class="ag-chart-tooltip-content">` +
              `${countLabel}: ${params.datum.count}` +
              `</div>`
            );
          },
        },
      },
    ],
    axes: {
      x: {
        type: "category",
        position: "bottom",
        paddingInner: 0.35,
        label: {
          fontSize: axisLabelFontSize(compact),
          autoRotate: false,
          // Twelve names don't fit across a phone; initials in order do.
          formatter: ({ value }) => (compact ? String(value).charAt(0) : String(value)),
        },
      },
      y: {
        type: "number",
        position: "left",
        min: 0,
        interval: { step: Math.ceil(highest / MAX_COUNT_GRIDLINES) },
        label: { fontSize: axisLabelFontSize(compact) },
      },
    },
    legend: { enabled: false },
  };
}
