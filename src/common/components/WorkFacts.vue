<template>
  <!-- Stacked label-over-value facts; the parent supplies the grid so these
       items flow into whatever column layout the drawer uses. -->
  <div v-for="fact in facts" :key="fact.label" :class="{ 'col-span-full': fact.wide }">
    <span class="block text-xs font-medium tracking-wide text-gray-500 uppercase">{{
      fact.label
    }}</span>
    <span class="text-sm text-gray-200">{{ fact.value }}</span>
  </div>
</template>

<script setup lang="ts">
import { type WorkFact } from "@/common/clubType";

defineProps<{ facts: WorkFact[] }>();
</script>
