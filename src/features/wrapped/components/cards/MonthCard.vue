<template>
  <div class="flex flex-1 flex-col">
    <p class="text-scene-accent"><FitText :content="name" :max="64" /></p>
    <div class="mt-3 grid grid-cols-7 gap-1" aria-hidden="true">
      <span
        v-for="(weekday, index) in WEEKDAYS"
        :key="index"
        class="text-scene-ink/70 text-[10px] font-semibold"
      >
        {{ weekday }}
      </span>
      <span v-for="blank in leadingBlanks" :key="`blank-${blank}`" />
      <div
        v-for="(works, index) in days"
        :key="index"
        class="bg-scene-ink/10 flex h-[58px] flex-col gap-0.5 overflow-hidden rounded-md"
      >
        <WrappedPoster
          v-for="work in works.slice(0, MAX_PER_DAY)"
          :key="work.id"
          :title="work.title"
          :image-url="work.imageUrl"
          decorative
          class="reveal-pop min-h-0 w-full flex-1"
          :style="{ '--at': '500ms', '--i': index, '--step': '45ms' }"
        />
        <span v-if="works.length === 0" class="text-scene-ink/60 p-1 text-[10px]">
          {{ index + 1 }}
        </span>
      </div>
    </div>
    <p class="reveal-fade mt-auto pt-3 text-base leading-snug" :style="{ '--at': '1900ms' }">
      {{ detail }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { type WorkStatsData } from "../../../statistics/types";
import FitText from "../FitText.vue";
import WrappedPoster from "../WrappedPoster.vue";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const MAX_PER_DAY = 2;

const { month } = defineProps<{ month: Date; days: WorkStatsData[][]; detail: string }>();

const name = computed(() => month.toLocaleString("en-US", { month: "long", timeZone: "UTC" }));
const leadingBlanks = computed(() => month.getUTCDay());
</script>
