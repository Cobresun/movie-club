<template>
  <div class="border-scene-ink/20 relative rounded-lg border bg-black/30 p-6">
    <div
      v-for="(side, sideIndex) in SIDES"
      :key="sideIndex"
      class="absolute flex justify-between"
      :class="side.place"
      aria-hidden="true"
    >
      <span
        v-for="bulb in side.bulbs"
        :key="bulb"
        class="reveal-bulb bg-scene-accent size-1.5 rounded-full"
        :style="{ '--i': bulb }"
      />
    </div>
    <slot />
  </div>
</template>

<script setup lang="ts">
/** A theatre sign, with lit bulbs running clockwise round its edge. */
const SIDES = [
  { place: "inset-x-2 top-2", bulbs: 18 },
  { place: "inset-y-5 right-2 flex-col", bulbs: 12 },
  { place: "inset-x-2 bottom-2 flex-row-reverse", bulbs: 18 },
  { place: "inset-y-5 left-2 flex-col-reverse", bulbs: 12 },
];
</script>
