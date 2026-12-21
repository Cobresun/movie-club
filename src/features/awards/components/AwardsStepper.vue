<template>
  <ol aria-label="Awards progress" class="mx-auto flex w-full max-w-lg items-start justify-between">
    <li
      v-for="(phaseStep, index) in PHASE_STEPS"
      :key="phaseStep"
      class="relative flex flex-1 flex-col items-center gap-1"
      :aria-current="phaseStep === step ? 'step' : undefined"
    >
      <span
        v-if="index > 0"
        class="bg-lowBackground absolute top-4 right-1/2 h-0.5 w-full -translate-y-1/2"
        aria-hidden="true"
      >
        <span
          class="bg-primary duration-spring ease-emphasized block h-full origin-left transition-transform"
          :class="phaseStep <= step ? 'scale-x-100' : 'scale-x-0'"
        />
      </span>
      <span
        class="duration-spring ease-spring relative z-1 flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold transition"
        :class="
          phaseStep < step
            ? 'bg-primary text-text'
            : phaseStep === step
              ? 'bg-background text-text ring-primary scale-110 ring-2'
              : 'bg-lowBackground text-gray-400'
        "
        aria-hidden="true"
      >
        <template v-if="phaseStep >= step">{{ index + 1 }}</template>
        <Transition name="pop">
          <mdicon v-if="phaseStep < step" class="absolute" name="check" :size="18" />
        </Transition>
      </span>
      <span class="text-xs sm:text-sm" :class="phaseStep === step ? 'font-bold' : 'text-gray-400'">
        {{ AWARDS_PHASES[phaseStep].label }}
        <span v-if="phaseStep < step" class="sr-only">(done)</span>
      </span>
    </li>
  </ol>
</template>
<script setup lang="ts">
import { AwardsStep } from "../../../../lib/types/awards";
import { AWARDS_PHASES, PHASE_STEPS } from "../constants";

defineProps<{ step: AwardsStep }>();
</script>
