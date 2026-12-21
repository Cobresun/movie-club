<template>
  <div class="flex flex-col items-center">
    <h2 class="mb-4 text-2xl font-bold">Categories</h2>
    <div class="flex w-full max-w-lg flex-col text-left">
      <p v-if="!hasElements(categories)" class="mb-4 text-gray-400">
        No categories yet. Add your own below or pick from the suggestions.
      </p>
      <VueDraggableNext
        v-model="categories"
        tag="ul"
        handle=".drag-handle"
        :animation="200"
        :force-fallback="true"
        :fallback-on-body="true"
        aria-label="Categories"
      >
        <li
          v-for="(element, index) in categories"
          :key="element.title"
          class="bg-lowBackground mb-2 flex min-h-12 items-center gap-2 rounded-xl px-2 py-2"
        >
          <mdicon
            class="drag-handle cursor-grab p-1 text-gray-400"
            name="drag"
            aria-hidden="true"
          />
          <span class="min-w-0 grow font-semibold wrap-break-word">{{ element.title }}</span>
          <div class="flex shrink-0 items-center">
            <!-- Dragging needs a pointer, so these stand in for it: hidden until
                 a keyboard reaches them, always there for a screen reader. -->
            <button
              v-if="index > 0"
              type="button"
              class="sr-only rounded p-1 focus-visible:not-sr-only"
              :aria-label="`Move ${element.title} up`"
              @click="move(index, index - 1)"
            >
              <mdicon name="chevron-up" />
            </button>
            <button
              v-if="index < categories.length - 1"
              type="button"
              class="sr-only rounded p-1 focus-visible:not-sr-only"
              :aria-label="`Move ${element.title} down`"
              @click="move(index, index + 1)"
            >
              <mdicon name="chevron-down" />
            </button>
            <button
              type="button"
              class="rounded p-1 hover:bg-white/10"
              :aria-label="`Remove ${element.title}`"
              @click="removeCategory(element)"
            >
              <mdicon name="delete-outline" />
            </button>
          </div>
        </li>
      </VueDraggableNext>

      <form class="mt-2 flex items-start gap-2" @submit.prevent="submitNewCategory">
        <v-text-field
          v-model="newCategory"
          class="min-w-0 grow"
          label="New category"
          placeholder="e.g. Best Soundtrack"
          :maxlength="AWARD_TITLE_MAX_LENGTH"
          :error="error"
        />
        <v-btn class="mt-[26px] min-h-[50px] shrink-0 px-2">Add</v-btn>
      </form>

      <div v-if="hasElements(suggestions)" class="mt-6">
        <h3 class="mb-2 text-[13px] font-medium text-white/60">Suggestions</h3>
        <ul class="flex flex-wrap gap-2">
          <li v-for="suggestion in suggestions" :key="suggestion">
            <button
              type="button"
              class="bg-lowBackground flex items-center gap-1 rounded-full py-2 pr-4 pl-3 text-sm hover:brightness-125"
              :aria-label="`Add ${suggestion}`"
              @click="addCategory(suggestion)"
            >
              <mdicon name="plus" :size="16" />{{ suggestion }}
            </button>
          </li>
        </ul>
      </div>
    </div>
    <DeleteConfirmationModal
      :show="isDefined(removing)"
      :title="`Remove ${removing?.title}?`"
      :message="removalWarning"
      confirm-label="Remove"
      @cancel="removing = undefined"
      @confirm="confirmRemove"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from "vue";
import { VueDraggableNext } from "vue-draggable-next";

import {
  AWARD_TITLE_MAX_LENGTH,
  awardTitleSchema,
  hasBallots,
  isSameCategoryTitle,
} from "../../../../lib/awards";
import { hasElements, isDefined } from "../../../../lib/checks/checks.js";
import { Award, ClubAwards } from "../../../../lib/types/awards";
import { SUGGESTED_CATEGORIES } from "../constants";
import DeleteConfirmationModal from "@/common/components/DeleteConfirmationModal.vue";
import { useAddCategory, useDeleteCategory, useReorderCategories } from "@/service/useAwards";

const { clubAward, clubSlug, year } = defineProps<{
  clubAward: ClubAwards;
  clubSlug: string;
  year: string;
}>();

const { mutate: reorderCategories } = useReorderCategories(clubSlug, year);
const { mutate: addCategoryMutation } = useAddCategory(clubSlug, year);
const { mutate: deleteCategory } = useDeleteCategory(clubSlug, year);

const categories = computed({
  get: () => clubAward.awards,
  set: (reordered: Award[]) => reorderCategories(reordered.map((award) => award.title)),
});

const move = (from: number, to: number) => {
  const reordered = [...categories.value];
  const [moved] = reordered.splice(from, 1);
  reordered.splice(to, 0, moved);
  categories.value = reordered;
};

// A category only has nominations (and, after stepping back from voting,
// ballots) when the club stepped back, and removing it would quietly throw
// other members' picks and votes away.
const removing = ref<Award>();
const removeCategory = (award: Award) => {
  if (hasElements(award.nominations)) {
    removing.value = award;
  } else {
    deleteCategory(award.title);
  }
};
const removalWarning = computed(() =>
  isDefined(removing.value) && hasBallots(removing.value)
    ? "Members have already nominated and voted in this category. Removing it removes their nominations and votes too."
    : "Members have already nominated movies in this category. Removing it removes their nominations too.",
);
const confirmRemove = () => {
  if (isDefined(removing.value)) deleteCategory(removing.value.title);
  removing.value = undefined;
};

const isTaken = (title: string) =>
  clubAward.awards.some((award) => isSameCategoryTitle(award.title, title));

const suggestions = computed(() => SUGGESTED_CATEGORIES.filter((title) => !isTaken(title)));

const newCategory = ref("");
const error = ref<string>();

const addCategory = (title: string) => {
  const parsed = awardTitleSchema.safeParse(title);
  if (!parsed.success) {
    error.value = parsed.error.issues[0]?.message;
    return false;
  }
  if (isTaken(parsed.data)) {
    error.value = `"${parsed.data}" is already a category`;
    return false;
  }
  error.value = undefined;
  addCategoryMutation(parsed.data);
  return true;
};

const submitNewCategory = () => {
  if (addCategory(newCategory.value)) newCategory.value = "";
};
</script>
