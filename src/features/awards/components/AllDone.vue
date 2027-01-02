<template>
  <span class="flex items-center gap-2 font-semibold">
    <mdicon name="check" :size="20" class="shrink-0 text-green-400" aria-hidden="true" />
    You're all done!
  </span>
  <v-btn variant="pill" filled class="min-h-10 shrink-0" @click="emit('showProgress')">
    Club progress
  </v-btn>
</template>

<script setup lang="ts">
/** In the category bar once a member has nothing left to do: on to who the club is waiting for. */
const emit = defineEmits<{ (e: "showProgress"): void }>();
</script>
