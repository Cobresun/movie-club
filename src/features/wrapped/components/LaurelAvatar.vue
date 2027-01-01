<template>
  <div class="relative flex items-center justify-center" :class="LAURELS[place]">
    <svg viewBox="0 0 100 100" class="absolute inset-0 h-full w-full" aria-hidden="true">
      <g v-for="side in [1, -1]" :key="side" :transform="`translate(50 50) scale(${side} 1)`">
        <path d="M0 40A40 40 0 0 0 34.6 -20" fill="none" stroke="currentColor" stroke-width="1.5" />
        <path
          v-for="(angle, index) in LEAF_ANGLES"
          :key="angle"
          d="M0 0C-4 -6 -11 -7 -15 -4C-12 1 -5 3 0 0Z"
          fill="currentColor"
          :opacity="index % 2 === 0 ? 1 : 0.75"
          :transform="`rotate(${angle}) translate(0 -40) rotate(22)`"
        />
      </g>
    </svg>
    <mdicon
      v-if="place === 1"
      name="star"
      :size="24"
      class="absolute inset-x-0 top-0 flex justify-center"
    />
    <v-avatar
      :src="member.image"
      :name="member.name"
      :size="place === 1 ? 68 : 52"
      class="text-white"
    />
    <span
      class="absolute bottom-0 rounded-sm bg-current px-2.5"
      :class="place === 1 ? 'text-2xl' : 'text-lg'"
    >
      <span class="font-display text-scene block leading-tight font-extrabold">{{ place }}</span>
    </span>
  </div>
</template>

<script setup lang="ts">
import { type PodiumPlace } from "../podium";
import { type Member } from "@/../lib/types/club";

defineProps<{ member: Member; place: PodiumPlace }>();

/** Degrees clockwise from the top of the wreath, for its right-hand branch. */
const LEAF_ANGLES = [34, 54, 74, 94, 114, 134, 154];

const LAURELS: Record<PodiumPlace, string> = {
  1: "text-scene-accent size-28",
  2: "size-22 text-slate-300",
  3: "size-22 text-orange-400",
};
</script>
