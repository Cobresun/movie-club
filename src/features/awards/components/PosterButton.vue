<template>
  <button
    type="button"
    class="duration-fast ease-standard focus-visible:ring-primary relative h-full w-40 rounded-lg transition focus-visible:ring-4 focus-visible:outline-hidden enabled:hover:brightness-110 enabled:active:scale-[0.97] disabled:opacity-40"
  >
    <WorkPosterCard :title="title" :poster-url="posterUrl" :highlighted="highlighted">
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
