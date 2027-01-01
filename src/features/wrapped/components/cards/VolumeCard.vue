<template>
  <div class="flex flex-1 flex-col">
    <div class="flex flex-col gap-1" aria-hidden="true">
      <div v-for="(row, rowIndex) in rows" :key="rowIndex" class="flex h-5">
        <div
          v-for="piece in row"
          :key="piece.index"
          class="reveal-grow-x px-px"
          :style="{
            width: `${piece.percent}%`,
            '--at': '300ms',
            '--i': piece.index,
            '--step': `${step}ms`,
          }"
        >
          <div
            class="h-full rounded-xs"
            :class="piece.index === longestIndex ? 'bg-scene-accent' : 'bg-scene-ink/25'"
          />
        </div>
      </div>
    </div>
    <p class="mt-auto pt-4">
      <FitText :content="value.toLocaleString('en-US')" :max="130" :style="{ '--at': '900ms' }" />
      <FitText :content="unit" :max="44" :style="{ '--at': '1050ms' }" />
    </p>
    <div class="reveal-fade mt-3 text-base leading-snug" :style="{ '--at': '1600ms' }">
      <p>{{ detail }}</p>
      <p v-if="isDefined(longest)">
        The red block is the longest: <strong>{{ longest.title }}</strong
        >, {{ longest.amount }}.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { isDefined } from "../../../../../lib/checks/checks.js";
import { layoutStrip } from "../../wrapped";
import FitText from "../FitText.vue";

const BLOCKS_PER_ROW = 6;
const MAX_ROWS = 9;
/** How long the blocks take to lay down, however many there are. */
const LAYING_MS = 1200;

const { blocks, longest } = defineProps<{
  value: number;
  unit: string;
  detail: string;
  /** Each work's share of the total, in the order the club got to them. */
  blocks: number[];
  /** Left out when there is nothing to be longer than. */
  longest: { index: number; title: string; amount: string } | undefined;
}>();

const rows = computed(() =>
  layoutStrip(blocks, Math.min(MAX_ROWS, Math.ceil(blocks.length / BLOCKS_PER_ROW))),
);
const step = computed(() => LAYING_MS / blocks.length);
const longestIndex = computed(() => longest?.index);
</script>
