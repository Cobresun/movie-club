import { type AgCartesianChartOptions } from "ag-charts-community";

import { integerTickStep, thinLabels } from "./formatMetrics";
import { axisLabelFontSize, baseChartOptions, baseChartPadding } from "@/common/chartPalette";

const LABEL_TARGET_COMPACT = 5;
const LABEL_TARGET_WIDE = 10;

/**
 * The dashboard's chart frame. Extra right padding so the last date label,
 * which is always drawn, isn't clipped by the chart's edge.
 */
export function adminChartFrame(compact: boolean): AgCartesianChartOptions {
  return {
    ...baseChartOptions(compact),
    padding: { ...baseChartPadding(compact), right: compact ? 20 : 24 },
  };
}

/** A date axis with roughly a phone's or a desktop's worth of labels. */
export function categoryAxis(count: number, format: (value: string) => string, compact: boolean) {
  const showLabel = thinLabels(count, compact ? LABEL_TARGET_COMPACT : LABEL_TARGET_WIDE);
  return {
    type: "category" as const,
    position: "bottom" as const,
    label: {
      fontSize: axisLabelFontSize(compact),
      // Every category keeps its tick; the thinned ones just carry no text.
      // ag-charts draws all categories on a category axis, so the formatter
      // is the only lever.
      formatter: ({ value, index }: { value: string; index: number }) =>
        showLabel(index) ? format(value) : "",
    },
  };
}

/** A count axis on whole numbers only (see {@link integerTickStep}). */
export function countAxis(max: number, compact: boolean) {
  return {
    type: "number" as const,
    position: "left" as const,
    interval: { step: integerTickStep(max) },
    label: { fontSize: axisLabelFontSize(compact) },
  };
}
