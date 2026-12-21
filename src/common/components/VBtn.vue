<template>
  <button
    class="duration-fast ease-standard text-center transition"
    :class="{
      'text-text rounded-md text-base font-bold tracking-wide': variant === 'solid',
      'bg-gray-600': variant === 'solid' && disabled,
      'bg-primary cursor-pointer hover:brightness-110 active:scale-[0.97] active:brightness-105':
        variant === 'solid' && !disabled,
      'text-highlight rounded-md text-sm font-semibold': variant === 'text',
      'hover:bg-white/10': variant === 'text' && !disabled,
      'rounded-full px-2 py-1 text-sm font-semibold active:scale-95': variant === 'pill',
      'bg-primary text-text': variant === 'pill' && active,
      'bg-lowBackground text-gray-300 hover:brightness-125': variant === 'pill' && !active,
      'opacity-50': variant !== 'solid' && disabled,
    }"
    :aria-current="active || undefined"
    :disabled="disabled"
    @click="emit('click')"
  >
    <div class="mx-2 my-1 flex items-center justify-center">
      <slot />
    </div>
  </button>
</template>

<script setup lang="ts">
const {
  disabled = false,
  variant = "solid",
  active = false,
} = defineProps<{
  disabled?: boolean;
  /**
   * `text` is for an action that shouldn't compete with the page's main one,
   * `pill` for one of a row of tabs or suggestions.
   */
  variant?: "solid" | "text" | "pill";
  /** The tab that is open, in a row of `pill`s. */
  active?: boolean;
}>();

const emit = defineEmits<{
  (e: "click"): void;
}>();
</script>
