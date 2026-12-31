import { type AgChartModule, type AgChartOptions } from "ag-charts-community";
import { defineComponent, ref, watchEffect, h, type PropType } from "vue";

import { ensure, isDefined, isRecord, isString } from "@/../lib/checks/checks";

/**
 * Stand-in for `<ag-charts>` from `ag-charts-vue3`.
 *
 * AG Charts paints into a `<canvas>`, and jsdom provides no 2D context — the
 * real component throws while building its scene and again on unmount. Widget
 * tests care that a chart is rendered and that it is reconfigured when the user
 * changes mode, not that pixels are drawn; the option builders themselves are
 * covered directly by `chartOptions.spec.ts`.
 *
 * Opt in per spec file (mirroring `mockIntersectionObserver`) with:
 *
 * ```ts
 * vi.mock("ag-charts-vue3", async () => await import("@/mocks/agCharts"));
 * ```
 *
 * The dynamic import matters: `vi.mock` is hoisted above the file's imports, so
 * a factory that referenced a statically-imported stub would hit a TDZ error.
 */
const SERIES_AREA_CLASS = "ag-charts-series-area-bounds";

const optionsType: PropType<AgChartOptions> = Object;
const modulesType: PropType<AgChartModule[]> = Array;

export const AgCharts = defineComponent({
  name: "AgCharts",
  props: {
    options: { type: optionsType, required: true },
    modules: { type: modulesType, default: undefined },
  },
  setup(props) {
    const element = ref<Element>();
    // Re-runs whenever the element mounts or the options are rebuilt, so the
    // recorded options always match what the widget most recently passed.
    // Sync flush: tests read the options straight after `render()` / `click()`,
    // before Vue's default pre-flush queue would have run.
    watchEffect(
      () => {
        if (isDefined(element.value)) OPTIONS.set(element.value, props.options);
      },
      { flush: "sync" },
    );
    return () =>
      h("div", { ref: element, role: "img", "aria-label": "chart" }, [
        // The element the real component attaches its pointer listeners to.
        h("div", { class: SERIES_AREA_CLASS }),
      ]);
  },
});

const OPTIONS = new WeakMap<Element, AgChartOptions>();

/** The options a stubbed chart element was last rendered with. */
export function chartOptions(element: Element): AgChartOptions {
  return ensure(OPTIONS.get(element), "element was not rendered by the ag-charts stub");
}

/**
 * The `yName ?? yKey` of each plotted series, in order — enough to tell one
 * chart configuration from another (which is what mode-switching tests assert)
 * without duplicating chartOptions.spec.ts's detailed option checks. Not every
 * member of ag-charts' series union has a `yKey`.
 */
export function chartSeriesNames(element: Element): string[] {
  const series: unknown[] = chartOptions(element).series ?? [];
  return series
    .filter(isRecord)
    .map((one) => one.yName ?? one.yKey)
    .filter(isString);
}

/**
 * The element AG Charts listens on for the pointer leaving a chart — dismissing
 * a tooltip means getting a `mouseleave` to it.
 */
export function chartSeriesArea(element: Element): Element {
  return ensure(
    element.querySelector(`.${SERIES_AREA_CLASS}`),
    "element was not rendered by the ag-charts stub",
  );
}
