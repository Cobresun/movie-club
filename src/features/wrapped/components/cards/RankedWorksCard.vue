<template>
  <ol class="grid flex-1 grid-cols-2 content-evenly gap-x-4">
    <li
      v-for="(work, index) in works"
      :key="work.id"
      class="reveal-fade flex min-w-0 gap-3"
      :class="index === 0 ? 'col-span-2 items-end' : 'flex-col'"
      :style="{ '--at': '300ms', '--i': works.length - 1 - index, '--step': '700ms' }"
    >
      <WrappedPoster
        :title="work.title"
        :image-url="work.imageUrl"
        decorative
        class="shrink-0 shadow-lg"
        :class="index === 0 ? 'h-57 w-38' : 'h-30 w-20'"
      />
      <div class="min-w-0">
        <p class="text-scene-accent flex items-baseline gap-2">
          <span
            class="font-display leading-none font-extrabold"
            :class="index === 0 ? 'text-5xl' : 'text-2xl'"
            >{{ index + 1 }}</span
          >
        </p>
        <p
          class="mt-1 leading-tight font-bold"
          :class="index === 0 ? 'line-clamp-4 text-xl' : 'line-clamp-1 text-sm'"
        >
          {{ work.title }}
        </p>
        <p :class="index === 0 ? 'text-base' : 'text-sm'">{{ work.average.toFixed(1) }} avg</p>
      </div>
    </li>
  </ol>
</template>

<script setup lang="ts">
import WrappedPoster from "../WrappedPoster.vue";

defineProps<{
  works: { id: string; title: string; imageUrl: string | undefined; average: number }[];
}>();
</script>
