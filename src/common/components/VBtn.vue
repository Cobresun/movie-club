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
      'bg-primary text-text': variant === 'pill' && filled,
      'bg-lowBackground text-gray-300 hover:brightness-125': variant === 'pill' && !filled,
      'h-10 rounded-full text-gray-300 active:scale-90': variant === 'icon',
      'hover:bg-white/10 hover:text-white': variant === 'icon' && !disabled,
      'opacity-50': variant !== 'solid' && disabled,
    }"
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
  filled = false,
} = defineProps<{
  disabled?: boolean;
  /**
   * `text` is for an action that shouldn't compete with the page's main one,
   * `pill` for a round one: tabs, suggestions, or inside a round bar. `icon`
   * holds a lone icon, so it needs an `aria-label`.
   */
  variant?: "solid" | "text" | "pill" | "icon";
  /** Makes a `pill` stand out, like the tab that is open. */
  filled?: boolean;
}>();

const emit = defineEmits<{
  (e: "click"): void;
}>();
</script>
