<template>
  <button
    class="duration-fast ease-standard flex w-full items-center text-left transition-colors hover:bg-white/10"
    :class="
      dense
        ? 'min-h-10 gap-2.5 px-4 py-2 text-sm'
        : 'text-md min-h-14 gap-3 px-4 py-2.5 font-medium'
    "
  >
    <mdicon :name="iconName" :size="dense ? 18 : 22" class="shrink-0 text-white/60" />
    <slot />
  </button>
</template>

<script setup lang="ts">
defineProps<{ iconName: string; dense: boolean }>();
</script>
