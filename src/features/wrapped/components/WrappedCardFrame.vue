<template>
  <div
    class="ticket bg-scene text-scene-ink relative flex h-full w-full flex-col overflow-hidden text-left"
    :class="`scene-${tone}`"
    :style="{ '--stub': `${STUB_HEIGHT}px` }"
  >
    <div class="scene-lights reveal-lights absolute inset-0" />
    <div class="relative flex min-h-0 flex-1 flex-col px-6 pt-6 pb-4">
      <h2 class="text-2xl leading-tight font-bold text-balance">{{ headline }}</h2>
      <div class="mt-4 flex min-h-0 flex-1 flex-col">
        <slot />
      </div>
    </div>
    <div
      class="border-scene-ink/30 relative mx-4 flex shrink-0 items-center justify-between gap-3 border-t-2 border-dashed px-2 text-xs"
      :style="{ height: `${STUB_HEIGHT}px` }"
    >
      <div class="min-w-0">
        <p class="truncate text-sm font-semibold">{{ clubName }}</p>
        <p class="text-scene-ink/80">
          <span>Wrapped {{ year }}</span> · movie-club.app
        </p>
      </div>
      <p class="font-display text-scene-accent shrink-0 text-2xl font-extrabold" aria-hidden="true">
        No. {{ String(number).padStart(2, "0") }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { type WrappedTone } from "../wrappedDeck";

const STUB_HEIGHT = 60;

defineProps<{
  tone: WrappedTone;
  headline: string;
  clubName: string;
  year: number;
  /** The card's place in the story, printed on its stub. */
  number: number;
}>();
</script>
