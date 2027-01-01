<template>
  <span class="block overflow-hidden pb-[0.1em]" :style="{ fontSize: `${size}px` }">
    <span
      ref="text"
      class="font-display reveal-rise block w-max leading-none font-extrabold uppercase"
      >{{ content }}</span
    >
  </span>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";

import { isDefined } from "../../../../lib/checks/checks.js";

/** Display type set as large as its line allows, up to `max` pixels. */
const { content, max } = defineProps<{ content: string; max: number }>();

const text = ref<HTMLElement>();
const size = ref(max);

const fit = () => {
  const line = text.value?.parentElement;
  if (!isDefined(text.value) || !isDefined(line) || text.value.offsetWidth === 0) return;
  size.value = Math.min(max, (size.value * line.clientWidth) / text.value.offsetWidth);
};

onMounted(() => {
  fit();
  // The display font is fetched on first use and is much narrower than its fallback.
  if (!("fonts" in document)) return;
  document.fonts.load('800 40px "Big Shoulders Display"', content).then(fit).catch(console.error);
});
</script>
