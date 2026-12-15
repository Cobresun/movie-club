<template>
  <div
    class="bg-lowBackground flex flex-1 flex-col items-center rounded-xl border border-slate-700 px-2 py-5"
  >
    <mdicon :name="iconName" class="text-primary mb-2" :size="20" />
    <p ref="valueEl" class="text-3xl font-bold text-white tabular-nums">{{ format(shown) }}</p>
    <p class="text-xs tracking-wide text-slate-400">{{ label }}</p>
    <slot />
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";

import { useCountUp } from "@/common/composables/useCountUp";

const {
  value,
  label,
  iconName,
  format = (n: number) => n.toLocaleString(),
} = defineProps<{
  value: number;
  label: string;
  iconName: string;
  format?: (value: number) => string;
}>();

const valueEl = ref<HTMLElement | null>(null);
const shown = useCountUp(() => value, valueEl);
</script>
