<template>
  <div>
    <div
      v-if="isPending"
      class="flex flex-col items-center"
      role="status"
      aria-label="Loading awards"
    >
      <SkeletonBlock class="m-4 h-8 w-40 rounded-lg" />
      <RowListSkeleton class="w-11/12 max-w-lg" :count="5" />
    </div>
    <div v-else-if="clubAward">
      <AwardsStepper
        v-if="clubAward.step !== AwardsStep.Completed"
        class="mt-4"
        :step="clubAward.step"
      />
      <p class="mx-auto mt-4 w-11/12 max-w-lg text-sm text-gray-300">
        {{ AWARDS_PHASES[clubAward.step].summary }}
      </p>
      <PhaseControls
        v-if="
          isDefined(AWARDS_PHASES[clubAward.step].next) ||
          isDefined(AWARDS_PHASES[clubAward.step].previous)
        "
        :key="clubAward.step"
        :club-award="clubAward"
        :club-slug="clubSlug"
        :year="year"
        :members="members ?? []"
      />
      <component
        :is="AWARDS_PHASES[clubAward.step].view"
        :club-award="clubAward"
        :club-slug="clubSlug"
        :year="year"
      />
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
  </div>
</template>
<script setup lang="ts">
import { ref, toRefs } from "vue";
import { useRouter } from "vue-router";

import { isDefined } from "../../../../lib/checks/checks.js";
import { AwardsStep } from "../../../../lib/types/awards";
import AwardsStepper from "../components/AwardsStepper.vue";
import PhaseControls from "../components/PhaseControls.vue";
import { AWARDS_PHASES } from "../constants";
import DeleteConfirmationModal from "@/common/components/DeleteConfirmationModal.vue";
import RowListSkeleton from "@/common/components/RowListSkeleton.vue";
import SkeletonBlock from "@/common/components/SkeletonBlock.vue";
import { useDeleteAwardsYear, useLiveAwards } from "@/service/useAwards";
import { useMembers } from "@/service/useClub";

const props = defineProps<{ clubSlug: string; year: string }>();
const { clubSlug, year } = toRefs(props);

const router = useRouter();

const { data: clubAward, isPending } = useLiveAwards(clubSlug, year);
const { data: members } = useMembers(clubSlug);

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
