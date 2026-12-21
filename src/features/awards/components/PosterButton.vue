<template>
  <button
    type="button"
    class="duration-slow ease-spring focus-visible:ring-primary relative h-full w-40 rounded-lg outline-yellow-300 transition enabled:hover:brightness-110 enabled:active:scale-95 disabled:opacity-40"
    :class="highlighted ? 'outline-3 focus-visible:ring-8' : 'outline-0 focus-visible:ring-4'"
  >
    <WorkPosterCard :title="title" :poster-url="posterUrl">
      <slot />
    </WorkPosterCard>
    <slot name="badge" />
  </button>
</template>

<script setup lang="ts">
import WorkPosterCard from "@/common/components/WorkPosterCard.vue";

/** A movie's poster card that is one big button. */
defineProps<{ title: string; posterUrl: string; highlighted: boolean }>();
</script>
