<template>
  <div>
    <!-- Mobile Bottom Sheet -->
    <v-bottom-sheet v-if="!isDesktop" transparent-handle :label="title" @close="close">
      <template #default="{ closing }">
        <WorkDetailsContent
          :key="work.id"
          :work="work"
          :members="members"
          :delete-review="deleteReview"
          :revealed-work-ids="revealedWorkIds"
          :has-rated="hasRated"
          :current-user-id="currentUserId"
          :is-desktop="isDesktop"
          :dismissing="closing"
          :save-score="saveScore"
          :shown-entries="shownEntries"
          @close="close"
          @toggle-reveal="toggleReveal"
        />
      </template>
    </v-bottom-sheet>

    <!-- Desktop Drawer (side panel) -->
    <VSideDrawer v-if="isDesktop" :label="title" @close="close">
      <template #default="{ closing }">
        <WorkDetailsContent
          :key="work.id"
          :work="work"
          :members="members"
          :delete-review="deleteReview"
          :revealed-work-ids="revealedWorkIds"
          :has-rated="hasRated"
          :current-user-id="currentUserId"
          :is-desktop="isDesktop"
          :dismissing="closing"
          :save-score="saveScore"
          :shown-entries="shownEntries"
          @close="close"
          @toggle-reveal="toggleReveal"
        />
      </template>
    </VSideDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { Member } from "../../../../lib/types/club";
import { DetailedReviewListItem } from "../../../../lib/types/lists";
import VBottomSheet from "../../../common/components/VBottomSheet.vue";
import { ScoreEntry } from "../reviewScores";
import WorkDetailsContent from "./WorkDetailsContent.vue";
import { workTitle } from "@/common/clubType";
import VSideDrawer from "@/common/components/VSideDrawer.vue";
import { useIsDesktop } from "@/common/composables/useIsDesktop.js";

const props = defineProps<{
  work: DetailedReviewListItem;
  members: Member[];
  deleteReview: (workId: string) => void;
  revealedWorkIds: Set<string>;
  hasRated: (workId: string) => boolean;
  currentUserId?: string;
  saveScore?: (score: number) => void;
  shownEntries?: ScoreEntry[];
}>();

const emit = defineEmits<{
  (e: "toggle-reveal", workId: string): void;
  (e: "close"): void;
}>();

const isDesktop = useIsDesktop();

const title = computed(() => workTitle(props.work));

const close = () => {
  emit("close");
};

const toggleReveal = (workId: string) => {
  emit("toggle-reveal", workId);
};
</script>
