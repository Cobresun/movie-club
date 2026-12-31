<template>
  <v-avatar :name="clubName" :size="30" class="shrink-0" />
  <span class="flex min-w-0 flex-col gap-px text-left">
    <span class="max-w-62.5 truncate text-sm leading-tight font-semibold">
      {{ clubName }}
    </span>
    <span v-if="meta" class="text-2xs truncate leading-tight text-white/55">
      {{ meta }}
    </span>
  </span>
  <span class="grow" />
</template>

<script setup lang="ts">
defineProps<{ clubName: string; meta: string }>();
</script>
