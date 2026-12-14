<template>
  <div
    role="group"
    aria-label="Choose a GIF"
    class="bg-background mt-2 rounded-lg border border-gray-600 p-2"
    @keydown.escape.stop="emit('close')"
  >
    <input
      ref="searchInput"
      v-model="query"
      type="search"
      aria-label="Search GIFs"
      placeholder="Search GIPHY"
      class="bg-lowBackground focus:border-primary focus:ring-primary w-full rounded-md border border-gray-600 px-3 py-1.5 text-base text-white placeholder-gray-400 focus:ring-1 focus:outline-hidden md:text-sm"
    />

    <p v-if="isError" class="py-4 text-center text-sm text-gray-400">Couldn't load GIFs.</p>
    <p v-else-if="isPending" class="py-4 text-center text-sm text-gray-400">Loading GIFs…</p>
    <p v-else-if="!hasElements(gifs)" class="py-4 text-center text-sm text-gray-400">
      No GIFs found.
    </p>
    <!-- Fixed-width columns, each GIF at its own height, so none is cropped.
         The width and height attributes reserve each GIF's space before it
         loads, so lazy loading doesn't reflow the columns. -->
    <div v-else class="mt-2 flex max-h-60 items-start gap-1 overflow-y-auto">
      <div
        v-for="(column, index) in columns"
        :key="index"
        class="flex min-w-0 flex-1 flex-col gap-1"
      >
        <button
          v-for="gif in column"
          :key="gif.id"
          type="button"
          :aria-label="hasValue(gif.title) ? gif.title : 'GIF'"
          class="focus-visible:ring-primary overflow-hidden rounded focus-visible:ring-2 focus-visible:outline-hidden"
          @click="emit('select', gif.id)"
        >
          <img
            :src="giphyImageUrl(gif.id, '200w')"
            :width="gif.width"
            :height="gif.height"
            alt=""
            loading="lazy"
            class="block h-auto w-full bg-gray-700"
          />
        </button>
      </div>
    </div>

    <p class="mt-2 text-right text-[10px] tracking-wide text-gray-500 uppercase">
      Powered by GIPHY
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";

import { hasElements, hasValue } from "../../../lib/checks/checks.js";
import { giphyImageUrl } from "../../../lib/giphy";
import { type Gif, useGifSearch } from "@/service/useGiphy";

const DEBOUNCE_MS = 300;
const COLUMN_COUNT = 3;

const emit = defineEmits<{
  (e: "select", gifId: string): void;
  (e: "close"): void;
}>();

const searchInput = useTemplateRef<HTMLInputElement>("searchInput");
const query = ref("");
const debouncedQuery = ref("");

// Each keystroke would otherwise be its own GIPHY call against an hourly
// per-key limit.
let debounceTimer: ReturnType<typeof setTimeout> | undefined;
watch(query, (value) => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debouncedQuery.value = value;
  }, DEBOUNCE_MS);
});
onBeforeUnmount(() => clearTimeout(debounceTimer));

onMounted(() => searchInput.value?.focus());

const { data: gifs, isPending, isError } = useGifSearch(debouncedQuery);

// Each GIF goes to the column that is shortest so far, so GIPHY's ranking
// still reads across the top rather than down the first column.
const columns = computed(() => {
  const built: { height: number; gifs: Gif[] }[] = Array.from({ length: COLUMN_COUNT }, () => ({
    height: 0,
    gifs: [],
  }));
  for (const gif of gifs.value ?? []) {
    const shortest = built.reduce((a, b) => (b.height < a.height ? b : a));
    shortest.gifs.push(gif);
    shortest.height += gif.height / gif.width;
  }
  return built.map((column) => column.gifs);
});
</script>
