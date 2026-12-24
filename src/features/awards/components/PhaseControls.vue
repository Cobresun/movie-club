<template>
  <section
    aria-label="Club progress"
    class="bg-lowBackground mx-auto mt-4 mb-4 flex w-full max-w-lg flex-col gap-3 rounded-xl p-4 text-left"
  >
    <ul v-if="hasValue(work)" aria-label="Members" class="flex flex-wrap gap-3">
      <li
        v-for="member in members"
        :key="member.id"
        class="relative"
        :aria-label="`${member.name}, ${isWaitingOn(member) ? `still ${work}` : 'done'}`"
      >
        <v-avatar
          class="duration-slow ease-standard transition-opacity"
          :class="{ 'opacity-40': isWaitingOn(member) }"
          :size="36"
          :name="member.name"
          :src="member.image"
        />
        <Transition name="pop">
          <span
            v-if="!isWaitingOn(member)"
            class="ring-lowBackground absolute -right-1 -bottom-1 flex h-4 w-4 items-center justify-center rounded-full bg-green-400 text-black ring-2"
          >
            <mdicon name="check" :size="12" aria-hidden="true" />
          </span>
        </Transition>
      </li>
    </ul>

    <p class="text-sm text-pretty text-gray-300">{{ status }}</p>

    <!-- Where both don't fit on one line, the way forward goes above the way back. -->
    <div class="flex flex-wrap-reverse items-center justify-end gap-x-4 gap-y-2">
      <v-btn
        v-if="phase.previous"
        variant="text"
        class="min-h-10 grow sm:mr-auto sm:grow-0"
        @click="confirming = phase.previous"
      >
        <mdicon name="chevron-left" :size="18" aria-hidden="true" />{{ phase.previous.label }}
      </v-btn>
      <v-btn
        v-if="phase.next"
        class="min-h-10 grow sm:grow-0"
        :disabled="hasValue(advanceBlocked)"
        @click="request(phase.next)"
      >
        {{ phase.next.label }}<mdicon name="chevron-right" aria-hidden="true" />
      </v-btn>
    </div>

    <v-modal v-if="confirming" size="sm" @close="confirming = undefined">
      <div class="flex flex-col gap-4 text-left">
        <h2 class="text-xl font-bold">{{ confirming.label }}?</h2>
        <p>{{ confirming.confirm }}</p>
        <div class="flex items-center justify-end gap-4">
          <v-btn variant="text" @click="confirming = undefined">Cancel</v-btn>
          <v-btn @click="move(confirming.step)">{{ confirming.label }}</v-btn>
        </div>
      </div>
    </v-modal>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from "vue";

import { membersYetToFinish, PHASE_WORK, stepChangeError } from "../../../../lib/awards";
import { hasElements, hasValue } from "../../../../lib/checks/checks.js";
import { ClubAwards } from "../../../../lib/types/awards";
import { Member } from "../../../../lib/types/club";
import { AWARDS_PHASES, type PhaseTransition } from "../constants";
import { useUpdateStep } from "@/service/useAwards";
import { useUser } from "@/service/useUser";

const { clubAward, clubSlug, year, members } = defineProps<{
  clubAward: ClubAwards;
  clubSlug: string;
  year: string;
  members: Member[];
}>();

const user = useUser();

const phase = computed(() => AWARDS_PHASES[clubAward.step]);
const work = computed(() => PHASE_WORK[clubAward.step]);

const memberIds = computed(() => members.map((member) => member.id));

const advanceBlocked = computed(() =>
  phase.value.next ? stepChangeError(clubAward, phase.value.next.step, memberIds.value) : undefined,
);

const waitingOn = computed(() => membersYetToFinish(clubAward, memberIds.value));
const isWaitingOn = (member: Member) => waitingOn.value.includes(member.id);

const listFormat = new Intl.ListFormat("en", { type: "conjunction" });

const status = computed(() => {
  if (hasElements(waitingOn.value)) {
    // "you" goes first: it is the one name the reader can do something about.
    const others = members.filter((member) => isWaitingOn(member) && member.id !== user.value?.id);
    const you = waitingOn.value.includes(user.value?.id ?? "") ? ["you"] : [];
    return `Waiting on ${listFormat.format([...you, ...others.map((member) => member.name)])}.`;
  }
  if (hasValue(advanceBlocked.value)) return `${advanceBlocked.value}.`;
  return phase.value.ready;
});

const { mutate } = useUpdateStep(clubSlug, year);
const confirming = ref<PhaseTransition>();
const request = (transition: PhaseTransition) => {
  if (hasValue(transition.confirm)) confirming.value = transition;
  else move(transition.step);
};
const move = (step: PhaseTransition["step"]) => {
  confirming.value = undefined;
  mutate(step);
};
</script>
