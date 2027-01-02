<template>
  <form
    class="min-w-0 grow py-1"
    @submit.prevent="emit('save', { title: draft, nomineeType: draftType })"
  >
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
    <fieldset class="mt-2 flex flex-wrap items-center gap-1.5" :disabled="typeLocked">
      <legend class="sr-only">Nominee type for {{ title }}</legend>
      <label
        v-for="option in NOMINEE_TYPE_OPTIONS"
        :key="option"
        class="duration-fast ease-standard cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-white/[0.14] transition ring-inset has-checked:bg-white has-checked:text-black has-checked:ring-transparent"
        :class="typeLocked ? 'cursor-not-allowed opacity-50' : 'hover:bg-white/10'"
      >
        <input
          v-model="draftType"
          type="radio"
          :name="`${radioId}-type`"
          :value="option"
          class="sr-only"
        />
        {{ NOMINEE_TYPE_DISPLAY[option].label }}
      </label>
      <span v-if="typeLocked" class="text-xs text-gray-400">
        Type can't change once nominations exist
      </span>
    </fieldset>
    <p v-if="hasValue(error)" :id="errorId" class="mt-1 text-sm text-red-400">{{ error }}</p>
  </form>
</template>

<script setup lang="ts">
import { onMounted, ref, useId, useTemplateRef } from "vue";

import { AWARD_TITLE_MAX_LENGTH } from "../../../../lib/awards";
import { hasValue } from "../../../../lib/checks/checks.js";
import { type AwardNomineeType } from "../../../../lib/types/awards";
import { NOMINEE_TYPE_DISPLAY, NOMINEE_TYPE_OPTIONS } from "../constants";

const {
  title,
  nomineeType,
  typeLocked = false,
  error = undefined,
} = defineProps<{
  title: string;
  nomineeType: AwardNomineeType;
  typeLocked?: boolean;
  /** Why the last change saved was refused. */
  error?: string;
}>();

const emit = defineEmits<{
  (e: "save", value: { title: string; nomineeType: AwardNomineeType }): void;
  (e: "cancel"): void;
}>();

const draft = ref(title);
const draftType = ref<AwardNomineeType>(nomineeType);
const errorId = useId();
const radioId = useId();

const field = useTemplateRef("field");
onMounted(() => field.value?.focus());
</script>
