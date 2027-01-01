<template>
  <div class="flex flex-1 flex-col">
    <div class="border-scene-ink/40 flex h-40 items-end border-b-2" aria-hidden="true">
      <div
        v-for="(amount, index) in amounts"
        :key="index"
        class="reveal-grow-y flex-1 px-px"
        :style="{
          height: `${(amount / tallest) * 100}%`,
          '--at': '300ms',
          '--i': index,
          '--step': `${step}ms`,
        }"
      >
        <div
          class="h-full rounded-t-xs"
          :class="index === longest?.index ? 'bg-scene-accent' : 'bg-scene-ink/30'"
        />
      </div>
    </div>
    <p class="mt-auto pt-4">
      <FitText :content="value.toLocaleString('en-US')" :max="120" :style="{ '--at': '900ms' }" />
      <FitText :content="unit" :max="64" :style="{ '--at': '1050ms' }" />
    </p>
    <div class="reveal-fade mt-2 text-sm leading-snug" :style="{ '--at': '1600ms' }">
      <p>{{ detail }}</p>
      <p v-if="isDefined(longest)">
        Tallest bar: <strong>{{ longest.title }}</strong
        >, {{ longest.amount }}.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { isDefined } from "../../../../../lib/checks/checks.js";
import FitText from "../FitText.vue";

/** How long the skyline takes to go up, however many works built it. */
const BUILDING_MS = 1200;

const { amounts, longest } = defineProps<{
  value: number;
  unit: string;
  detail: string;
  /** What each work added to the total, in the order the club got to them. */
  amounts: number[];
  /** Left out when there is nothing to be longer than. */
  longest: { index: number; title: string; amount: string } | undefined;
}>();

const tallest = computed(() => Math.max(...amounts));
const step = computed(() => BUILDING_MS / amounts.length);
</script>
