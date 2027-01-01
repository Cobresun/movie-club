<template>
  <div
    class="bg-scene text-scene-ink flex h-full w-full flex-col overflow-hidden p-6 text-left"
    :class="{
      'scene-plum': tone === 'plum',
      'scene-navy': tone === 'navy',
      'scene-butter': tone === 'butter',
      'scene-forest': tone === 'forest',
      'scene-blush': tone === 'blush',
      'scene-sky': tone === 'sky',
      'scene-tomato': tone === 'tomato',
    }"
  >
    <div class="flex items-center justify-between gap-3 text-xs font-semibold">
      <span class="truncate">{{ clubName }}</span>
      <span class="shrink-0">Wrapped {{ year }}</span>
    </div>
    <h2 class="mt-6 text-2xl leading-tight font-bold text-balance">{{ headline }}</h2>
    <div class="mt-4 flex min-h-0 flex-1 flex-col">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { type WrappedTone } from "../wrappedDeck";

defineProps<{
  tone: WrappedTone;
  headline: string;
  clubName: string;
  year: number;
}>();
</script>
