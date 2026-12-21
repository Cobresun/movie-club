<template>
  <div class="min-w-0">
    <p
      ref="valueEl"
      class="font-bold text-white tabular-nums"
      :class="prominent ? 'text-3xl sm:text-4xl' : 'text-xl'"
    >
      {{ format(shown) }}
    </p>
    <p class="mt-0.5 flex items-start gap-1.5 text-sm text-slate-300">
      <mdicon :name="iconName" class="text-highlight shrink-0" :size="18" />
      <span>{{ label }}</span>
    </p>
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
  prominent = false,
} = defineProps<{
  value: number;
  label: string;
  iconName: string;
  format?: (value: number) => string;
  prominent?: boolean;
}>();

const valueEl = ref<HTMLElement | null>(null);
const shown = useCountUp(() => value, valueEl);
</script>
