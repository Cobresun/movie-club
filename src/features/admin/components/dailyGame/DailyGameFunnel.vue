<template>
  <WidgetShell
    title="From player to club"
    subtitle="The call to start a club shows only to signed-out players, once they finish a puzzle."
    outer-class="w-full"
  >
    <ol aria-label="From player to club" class="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <li
        v-for="(step, index) in steps"
        :key="step.label"
        class="bg-background/40 relative rounded-lg p-3"
      >
        <mdicon
          v-if="index > 0"
          name="chevron-right"
          size="20"
          class="absolute top-1/2 -left-3 hidden -translate-y-1/2 text-slate-600 sm:block"
          aria-hidden="true"
        />
        <p class="text-xs font-medium tracking-wide text-slate-400 uppercase">{{ step.label }}</p>
        <p class="mt-1 text-2xl font-bold text-white tabular-nums">{{ formatCount(step.count) }}</p>
        <p class="mt-0.5 text-xs text-slate-500">{{ step.note }}</p>
      </li>
    </ol>
    <p v-if="funnel.shareSignups > 0" class="mt-3 text-sm text-slate-400">
      Plus {{ countLabel(funnel.shareSignups, "signup") }} from shared results.
    </p>
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { type DailyGameFunnel, type Rate } from "../../../../../lib/types/metrics";
import { formatCount, percentOf } from "../../formatMetrics";
import WidgetShell from "@/common/components/WidgetShell.vue";
import { countLabel } from "@/common/countLabel";

const props = defineProps<{
  funnel: DailyGameFunnel;
}>();

/**
 * "25% of players". Signups are counted by the link they landed from, not the
 * click, so a step can outnumber the one before it; then there is no share to give.
 */
function conversion(rate: Rate, of: string): string {
  if (rate.denominator === 0 || rate.numerator > rate.denominator) return "";
  return `${percentOf(rate.numerator, rate.denominator)}% of ${of}`;
}

const steps = computed(() => [
  {
    label: "Signed-out players",
    count: props.funnel.clicked.denominator,
    note: "Finished a puzzle",
  },
  {
    label: "Clicked start a club",
    count: props.funnel.clicked.numerator,
    note: conversion(props.funnel.clicked, "players"),
  },
  {
    label: "Signed up",
    count: props.funnel.signedUp.numerator,
    note: conversion(props.funnel.signedUp, "clicks"),
  },
  {
    label: "Active in a club",
    count: props.funnel.activated.numerator,
    note: conversion(props.funnel.activated, "signups"),
  },
]);
</script>
