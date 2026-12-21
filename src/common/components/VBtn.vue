<template>
  <button
    class="duration-fast ease-standard rounded-md text-center transition"
    :class="
      variant === 'text'
        ? ['text-highlight text-sm font-semibold', disabled ? 'opacity-50' : 'hover:bg-white/10']
        : [
            'text-text text-base font-bold tracking-wide',
            disabled
              ? 'bg-gray-600'
              : 'bg-primary cursor-pointer hover:brightness-110 active:scale-[0.97] active:brightness-105',
          ]
    "
    :disabled="disabled"
    @click="emit('click')"
  >
    <div class="mx-2 my-1 flex items-center justify-center">
      <slot />
    </div>
  </button>
</template>

<script setup lang="ts">
const { disabled = false, variant = "solid" } = defineProps<{
  disabled?: boolean;
  /** `text` is for an action that shouldn't compete with the page's main one. */
  variant?: "solid" | "text";
}>();

const emit = defineEmits<{
  (e: "click"): void;
}>();
</script>
