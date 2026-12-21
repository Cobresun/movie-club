<template>
  <div>
    <AwardsSkeleton v-if="isPending" />
    <div v-else-if="clubAward">
      <div
        ref="overview"
        role="group"
        aria-label="Season overview"
        tabindex="-1"
        class="scroll-mt-4 outline-hidden"
      >
        <AwardsStepper
          v-if="clubAward.step !== AwardsStep.Completed"
          class="mt-4"
          :step="clubAward.step"
        />
        <p
          :key="clubAward.step"
          class="animate-fade-in mx-auto mt-4 w-11/12 max-w-lg text-sm text-balance text-gray-300"
        >
          {{ AWARDS_PHASES[clubAward.step].summary }}
        </p>
        <template
          v-if="
            isDefined(AWARDS_PHASES[clubAward.step].next) ||
            isDefined(AWARDS_PHASES[clubAward.step].previous)
          "
        >
          <!-- Without the members it would say nobody is left to wait for. -->
          <SkeletonBlock
            v-if="!members"
            class="mx-auto mt-4 mb-4 h-32 w-full max-w-lg rounded-xl"
          />
          <PhaseControls
            v-else
            :key="clubAward.step"
            class="animate-fade-in"
            :club-award="clubAward"
            :club-slug="clubSlug"
            :year="year"
            :members="members"
          />
        </template>
      </div>
      <div :key="clubAward.step" class="animate-fade-in">
        <component
          :is="AWARDS_PHASES[clubAward.step].view"
          :club-award="clubAward"
          :club-slug="clubSlug"
          :year="year"
          @show-progress="showProgress"
        />
      </div>
      <button
        type="button"
        class="mx-auto mt-12 mb-8 flex items-center gap-1 text-sm text-gray-400 hover:text-red-400"
        @click="confirmingDelete = true"
      >
        <mdicon name="delete-outline" :size="18" />Delete {{ year }} awards
      </button>
      <DeleteConfirmationModal
        :show="confirmingDelete"
        :title="`Delete ${year} awards?`"
        :message="`This removes every category, nomination and vote for ${year}. It can't be undone.`"
        confirm-label="Delete"
        :loading="isDeleting"
        @cancel="confirmingDelete = false"
        @confirm="deleteYear"
      />
    </div>
    <p v-else class="mt-8 text-gray-300">The {{ year }} awards couldn't be loaded.</p>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, toRefs, watch } from "vue";
import { useRouter } from "vue-router";

import { stepFrom } from "../../../../lib/awards";
import { isDefined } from "../../../../lib/checks/checks.js";
import { AwardsStep } from "../../../../lib/types/awards";
import AwardsSkeleton from "../components/AwardsSkeleton.vue";
import AwardsStepper from "../components/AwardsStepper.vue";
import PhaseControls from "../components/PhaseControls.vue";
import { AWARDS_PHASES } from "../constants";
import DeleteConfirmationModal from "@/common/components/DeleteConfirmationModal.vue";
import SkeletonBlock from "@/common/components/SkeletonBlock.vue";
import { useDeleteAwardsYear, useLiveAwards } from "@/service/useAwards";
import { useMembers } from "@/service/useClub";

const props = defineProps<{ clubSlug: string; year: string }>();
const { clubSlug, year } = toRefs(props);

const router = useRouter();

const { data: clubAward, isPending } = useLiveAwards(clubSlug, year);
const { data: members } = useMembers(clubSlug);

const overview = ref<HTMLElement>();
const showProgress = () => {
  overview.value?.focus({ preventScroll: true });
  overview.value?.scrollIntoView({ block: "nearest", behavior: "smooth" });
};

const step = computed(() => clubAward.value?.step);

// The club can only move to a neighbouring phase, so once this one's page is
// here, have theirs ready too.
const preloadAround = async (now: AwardsStep) => {
  await AWARDS_PHASES[now].preload();
  const neighbours = [stepFrom(now, 1), AWARDS_PHASES[now].previous?.step].filter(isDefined);
  await Promise.all(neighbours.map((neighbour) => AWARDS_PHASES[neighbour].preload()));
};

watch(
  step,
  (now, before) => {
    if (!isDefined(now)) return;
    preloadAround(now).catch(console.error);
    // A new phase starts from the top, whoever moved the club to it.
    if (isDefined(before)) {
      overview.value?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  },
  { immediate: true, flush: "post" },
);

const confirmingDelete = ref(false);
const { mutate: deleteMutation, isPending: isDeleting } = useDeleteAwardsYear(
  props.clubSlug,
  props.year,
);
const deleteYear = () =>
  deleteMutation(undefined, {
    onSuccess: () => {
      confirmingDelete.value = false;
      router.push({ name: "Awards" }).catch(console.error);
    },
  });
</script>
