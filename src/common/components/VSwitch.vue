<template>
  <button
    type="button"
    role="switch"
    :aria-checked="modelValue"
    class="inline-block disabled:opacity-50"
    @click="emit('update:model-value', !modelValue)"
  >
    <span
      class="duration-base ease-standard relative block h-5.5 w-11 rounded-full py-0.5 pl-1 transition-colors"
      :class="modelValue ? 'bg-primary' : 'bg-gray-600'"
    >
      <span
        class="duration-base ease-standard block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform"
        :class="{ 'translate-x-full': modelValue }"
      ></span>
    </span>
  </button>
</template>

<script setup lang="ts">
/** An on/off switch. Callers name it with `aria-label`. */
defineProps<{ modelValue: boolean }>();

const emit = defineEmits<{
  (e: "update:model-value", value: boolean): void;
}>();
</script>
