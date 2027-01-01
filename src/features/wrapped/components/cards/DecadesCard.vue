<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="reveal-fade flex items-center gap-4" :style="{ '--at': '200ms' }">
      <WrappedPoster
        :title="oldest.title"
        :image-url="oldest.imageUrl"
        decorative
        class="h-30 w-20 shrink-0 shadow-lg"
      />
      <div class="min-w-0">
        <p class="text-sm">Oldest of the year</p>
        <p class="line-clamp-3 text-xl leading-tight font-bold">{{ oldest.title }}</p>
        <p class="text-sm">from {{ oldest.year }}</p>
      </div>
    </div>
    <ul class="mt-4 flex min-h-0 flex-1 flex-col justify-end gap-1.5">
      <li
        v-for="(entry, index) in decades"
        :key="entry.decade"
        class="reveal-fade flex max-h-12 min-h-0 flex-1 items-center gap-3"
        :style="{ '--at': '700ms', '--i': index, '--step': '130ms' }"
      >
        <span class="font-display w-16 shrink-0 text-3xl leading-none font-extrabold"
          >{{ entry.decade }}s</span
        >
        <div class="flex h-full min-w-0 flex-1 gap-1" aria-hidden="true">
          <WrappedPoster
            v-for="work in entry.works.slice(0, MAX_POSTERS)"
            :key="work.id"
            :title="work.title"
            :image-url="work.imageUrl"
            decorative
            class="aspect-2/3 h-full"
          />
        </div>
        <span class="font-display text-scene-accent text-3xl leading-none font-extrabold">{{
          entry.works.length
        }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { type DatedWork } from "../../wrappedDeck";
import WrappedPoster from "../WrappedPoster.vue";

const MAX_POSTERS = 5;

defineProps<{ oldest: DatedWork; decades: { decade: number; works: DatedWork[] }[] }>();
</script>
