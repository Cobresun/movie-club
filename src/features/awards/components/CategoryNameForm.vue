<template>
  <form class="min-w-0 grow" @submit.prevent="emit('save', draft)">
    <div class="flex items-center gap-1">
      <!-- The row turns text selection off for dragging, and Safari won't let
           you type in a field that inherits that. -->
      <input
        ref="field"
        v-model="draft"
        type="text"
        :aria-label="`New name for ${title}`"
        :aria-invalid="hasValue(error)"
        :aria-describedby="errorId"
        :maxlength="AWARD_TITLE_MAX_LENGTH"
        class="bg-background focus:ring-primary h-10 min-w-0 grow rounded-lg px-2 font-semibold text-white ring-1 ring-white/[0.12] select-text ring-inset focus:ring-2 focus:outline-hidden"
        @keydown.escape="emit('cancel')"
      />
      <v-btn variant="icon" type="submit" class="shrink-0" aria-label="Save name">
        <mdicon name="check" />
      </v-btn>
      <v-btn
        variant="icon"
        type="button"
        class="shrink-0"
        aria-label="Cancel renaming"
        @click="emit('cancel')"
      >
        <mdicon name="close" />
      </v-btn>
    </div>
    <p v-if="hasValue(error)" :id="errorId" class="mt-1 text-sm text-red-400">{{ error }}</p>
  </form>
</template>

<script setup lang="ts">
import { onMounted, ref, useId, useTemplateRef } from "vue";

import { AWARD_TITLE_MAX_LENGTH } from "../../../../lib/awards";
import { hasValue } from "../../../../lib/checks/checks.js";

const { title, error = undefined } = defineProps<{
  title: string;
  /** Why the last name saved was refused. */
  error?: string;
}>();

const emit = defineEmits<{
  (e: "save", title: string): void;
  (e: "cancel"): void;
}>();

const draft = ref(title);
const errorId = useId();

const field = useTemplateRef("field");
onMounted(() => field.value?.focus());
</script>
