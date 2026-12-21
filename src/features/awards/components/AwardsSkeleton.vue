<template>
  <div class="mt-4 flex flex-col items-center" role="status" aria-label="Loading awards">
    <div class="flex w-full max-w-lg justify-between">
      <div
        v-for="(phaseStep, index) in PHASE_STEPS"
        :key="phaseStep"
        class="flex flex-1 flex-col items-center gap-2"
        :style="{ '--skeleton-index': index }"
      >
        <SkeletonBlock class="h-8 w-8 rounded-full" />
        <SkeletonBlock class="h-3 w-16 rounded" />
      </div>
    </div>
    <SkeletonBlock class="mt-5 h-4 w-3/4 max-w-sm rounded" />
    <SkeletonBlock class="mt-6 h-32 w-full max-w-lg rounded-xl" />
    <RowListSkeleton class="mt-6 w-full max-w-lg" :count="4" />
  </div>
</template>
<script setup lang="ts">
import { PHASE_STEPS } from "../constants";
import RowListSkeleton from "@/common/components/RowListSkeleton.vue";
import SkeletonBlock from "@/common/components/SkeletonBlock.vue";
</script>
