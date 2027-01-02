<template>
  <button
    type="button"
    class="duration-slow ease-spring focus-visible:ring-primary relative h-full w-40 rounded-lg outline-yellow-300 transition enabled:hover:brightness-110 enabled:active:scale-95 disabled:opacity-40"
    :class="highlighted ? 'outline-3 focus-visible:ring-8' : 'outline-0 focus-visible:ring-4'"
  >
    <div class="flex h-full flex-col rounded-lg bg-slate-700">
      <NomineeArt :poster-url="posterUrl" :title="title" class="w-full rounded-t-lg" />
      <div class="flex h-auto grow flex-col px-2 pb-2">
        <div class="my-2 flex grow flex-col items-center justify-center gap-0.5">
          <h3 class="h-min font-semibold" style="height: min-content">
            {{ title }}
          </h3>
          <p v-if="hasValue(subtitle)" class="line-clamp-2 text-xs text-gray-300">
            {{ subtitle }}
          </p>
        </div>
        <slot />
      </div>
    </div>
    <slot name="badge" />
  </button>
</template>

<script setup lang="ts">
import { hasValue } from "../../../../lib/checks/checks.js";
import NomineeArt from "./NomineeArt.vue";

/** A nominee's poster or portrait card that is one big button. */
defineProps<{
  title: string;
  subtitle?: string;
  posterUrl: string;
  highlighted: boolean;
}>();
</script>
