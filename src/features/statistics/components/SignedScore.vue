<template>
  <span class="tabular-nums" :class="value < 0 ? 'text-rose-300' : 'text-emerald-300'">
    {{ value > 0 ? "+" : "" }}{{ value.toFixed(1) }}
  </span>
</template>

<script setup lang="ts">
defineProps<{ value: number }>();
</script>
