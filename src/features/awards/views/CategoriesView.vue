<template>
  <div class="flex flex-col items-center">
    <h2 class="text-2xl font-bold">Categories</h2>
    <p class="mt-1 mb-4 text-sm text-balance text-gray-300">
      {{
        hasElements(categories)
          ? "The ceremony follows this order. Drag to change it."
          : "None yet. Add your own or pick from the suggestions."
      }}
    </p>
    <div class="flex w-full max-w-lg flex-col text-left">
      <VueDraggableNext
        v-model="categories"
        component="DraggableTransitionGroup"
        :component-data="{
          props: { tag: 'ul', name: instant ? 'instant' : 'row' },
          attrs: { 'aria-label': 'Categories', class: 'relative' },
        }"
        handle=".drag-handle"
        :animation="200"
        :force-fallback="true"
        :fallback-on-body="true"
        @start="instant = true"
      >
        <li
          v-for="(element, index) in categories"
          :key="element.title"
          class="bg-lowBackground mb-2 flex min-h-12 w-full items-center gap-2 rounded-xl py-1 pr-1 pl-2 select-none"
        >
          <mdicon
            class="drag-handle cursor-grab p-1 text-gray-400"
            name="drag"
            aria-hidden="true"
          />
          <CategoryNameForm
            v-if="renaming === element.title"
            :title="element.title"
            :nominee-type="element.nomineeType"
            :type-locked="hasElements(element.nominations)"
            :error="renameError"
            @save="saveRename(element, $event)"
            @cancel="closeRename(element.title)"
          />
          <template v-else>
            <span class="min-w-0 grow font-semibold wrap-break-word">{{ element.title }}</span>
            <span
              v-if="element.nomineeType !== AwardNomineeType.Movie"
              class="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-xs font-medium text-gray-300"
            >
              {{ NOMINEE_TYPE_DISPLAY[element.nomineeType].label }}
            </span>
            <div class="flex shrink-0 items-center">
              <!-- Dragging needs a pointer, so these stand in for it: hidden until
                   a keyboard reaches them, always there for a screen reader. -->
              <v-btn
                v-if="index > 0"
                variant="icon"
                class="sr-only focus-visible:not-sr-only"
                :aria-label="`Move ${element.title} up`"
                @click="move(index, index - 1)"
              >
                <mdicon name="chevron-up" />
              </v-btn>
              <v-btn
                v-if="index < categories.length - 1"
                variant="icon"
                class="sr-only focus-visible:not-sr-only"
                :aria-label="`Move ${element.title} down`"
                @click="move(index, index + 1)"
              >
                <mdicon name="chevron-down" />
              </v-btn>
              <v-btn
                :ref="
                  (button: Element | ComponentPublicInstance | null) =>
                    restoreFocus(element.title, button)
                "
                variant="icon"
                :aria-label="`Rename ${element.title}`"
                @click="startRename(element)"
              >
                <mdicon name="pencil-outline" />
              </v-btn>
              <v-btn
                variant="icon"
                :aria-label="`Remove ${element.title}`"
                @click="removeCategory(element)"
              >
                <mdicon name="delete-outline" />
              </v-btn>
            </div>
          </template>
        </li>
      </VueDraggableNext>

      <form class="mt-2 flex flex-col gap-2" @submit.prevent="submitNewCategory">
        <div class="flex items-start gap-2">
          <v-text-field
            v-model="newCategory"
            class="min-w-0 grow"
            label="New category"
            placeholder="e.g. Best Soundtrack"
            :maxlength="AWARD_TITLE_MAX_LENGTH"
            :error="error"
          />
          <v-btn class="mt-[26px] min-h-[50px] shrink-0 rounded-[10px]! px-2">Add</v-btn>
        </div>
        <fieldset class="flex flex-wrap items-center gap-1.5">
          <legend class="sr-only">Nominee type</legend>
          <span class="mr-1 text-xs text-white/60" aria-hidden="true">Nominate:</span>
          <label
            v-for="option in NOMINEE_TYPE_OPTIONS"
            :key="option"
            class="duration-fast ease-standard cursor-pointer rounded-full px-3 py-1 text-xs font-medium ring-1 ring-white/[0.14] transition ring-inset hover:bg-white/10 has-checked:bg-white has-checked:text-black has-checked:ring-transparent"
          >
            <input
              v-model="newNomineeType"
              type="radio"
              :name="`${newTypeId}-type`"
              :value="option"
              class="sr-only"
            />
            {{ NOMINEE_TYPE_DISPLAY[option].label }}
          </label>
        </fieldset>
      </form>

      <div v-if="hasElements(suggestions)" class="mt-6">
        <h3 class="mb-2 text-[13px] font-medium text-white/60">Suggestions</h3>
        <TransitionGroup
          tag="ul"
          name="row"
          leave-active-class="hidden"
          class="flex flex-wrap gap-2"
        >
          <li v-for="suggestion in suggestions" :key="suggestion.title">
            <v-btn
              variant="pill"
              :aria-label="`Add ${suggestion.title}`"
              @click="addCategory(suggestion.title, suggestion.nomineeType)"
            >
              <mdicon name="plus" :size="16" class="mr-1" />{{ suggestion.title }}
              <span
                v-if="suggestion.nomineeType !== AwardNomineeType.Movie"
                class="ml-1.5 rounded-full bg-white/10 px-1.5 py-0.5 text-[11px] font-medium text-gray-300"
              >
                {{ NOMINEE_TYPE_DISPLAY[suggestion.nomineeType].label }}
              </span>
            </v-btn>
          </li>
        </TransitionGroup>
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
import { type ComponentPublicInstance, computed, nextTick, ref, useId } from "vue";
import { VueDraggableNext } from "vue-draggable-next";

import {
  AWARD_TITLE_MAX_LENGTH,
  awardTitleSchema,
  hasBallots,
  isSameCategoryTitle,
} from "../../../../lib/awards";
import { hasElements, isDefined } from "../../../../lib/checks/checks.js";
import { Award, AwardNomineeType, ClubAwards } from "../../../../lib/types/awards";
import CategoryNameForm from "../components/CategoryNameForm.vue";
import { NOMINEE_TYPE_DISPLAY, NOMINEE_TYPE_OPTIONS, SUGGESTED_CATEGORIES } from "../constants";
import DeleteConfirmationModal from "@/common/components/DeleteConfirmationModal.vue";
import {
  useAddCategory,
  useDeleteCategory,
  useRenameCategory,
  useReorderCategories,
} from "@/service/useAwards";

const { clubAward, clubSlug, year } = defineProps<{
  clubAward: ClubAwards;
  clubSlug: string;
  year: string;
}>();

const { mutate: reorderCategories } = useReorderCategories(clubSlug, year);
const { mutate: addCategoryMutation } = useAddCategory(clubSlug, year);
const { mutate: renameCategory } = useRenameCategory(clubSlug, year);
const { mutate: deleteCategory } = useDeleteCategory(clubSlug, year);

const categories = computed({
  get: () => clubAward.awards,
  set: (reordered: Award[]) => reorderCategories(reordered.map((award) => award.title)),
});

// SortableJS animates a drag itself, and has put the row in place by the time
// the list re-renders. Animating that render too would replay the move. A
// renamed row is a new one to Vue, and should change in place, not pop in.
const instant = ref(false);

const move = (from: number, to: number) => {
  instant.value = false;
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
  instant.value = false;
  if (hasElements(award.nominations)) {
    removing.value = award;
  } else {
    deleteCategory(award.title);
  }
};
const removalWarning = computed(() => {
  if (!isDefined(removing.value)) return "";
  if (hasBallots(removing.value)) {
    return "Members have already nominated and voted in this category. Removing it removes their nominations and votes too.";
  }
  const plural = NOMINEE_TYPE_DISPLAY[removing.value.nomineeType].plural;
  return `Members have already nominated ${plural} in this category. Removing it removes their nominations too.`;
});
const confirmRemove = () => {
  if (isDefined(removing.value)) deleteCategory(removing.value.title);
  removing.value = undefined;
};

const isTaken = (title: string, except?: Award) =>
  clubAward.awards.some(
    (award) => award.title !== except?.title && isSameCategoryTitle(award.title, title),
  );

/** Why a category can't be called `title`, or `undefined` when it can. */
const titleError = (title: string, except?: Award) => {
  const parsed = awardTitleSchema.safeParse(title);
  if (!parsed.success) return parsed.error.issues[0]?.message;
  return isTaken(parsed.data, except) ? `"${parsed.data}" is already a category` : undefined;
};

const renaming = ref<string>();
const renameError = ref<string>();
const startRename = (award: Award) => {
  renaming.value = award.title;
  renameError.value = undefined;
};

// The form takes focus with it when it closes, so the row's rename button gets
// it back once it has rendered, which after a save is under the new name.
let focusNext: string | undefined;
const restoreFocus = (title: string, button: Element | ComponentPublicInstance | null) => {
  if (title !== focusNext || !isDefined(button) || !("$el" in button)) return;
  focusNext = undefined;
  const element: unknown = button.$el;
  // Vue hands over the button before its row is in the page.
  void nextTick().then(() => {
    if (element instanceof HTMLElement) element.focus();
  });
};
const closeRename = (title: string) => {
  focusNext = title;
  renaming.value = undefined;
};
const saveRename = (
  award: Award,
  { title: draft, nomineeType }: { title: string; nomineeType: AwardNomineeType },
) => {
  renameError.value = titleError(draft, award);
  if (isDefined(renameError.value)) return;
  const title = draft.trim();
  const nextType = hasElements(award.nominations) ? award.nomineeType : nomineeType;
  if (title !== award.title || nextType !== award.nomineeType) {
    instant.value = true;
    renameCategory({ awardTitle: award.title, title, nomineeType: nextType });
  }
  closeRename(title);
};

const suggestions = computed(() =>
  SUGGESTED_CATEGORIES.filter((suggestion) => !isTaken(suggestion.title)),
);

const newCategory = ref("");
const newNomineeType = ref<AwardNomineeType>(AwardNomineeType.Movie);
const newTypeId = useId();
const error = ref<string>();

const addCategory = (title: string, nomineeType: AwardNomineeType = AwardNomineeType.Movie) => {
  error.value = titleError(title);
  if (isDefined(error.value)) return false;
  instant.value = false;
  addCategoryMutation({ title: title.trim(), nomineeType });
  return true;
};

const submitNewCategory = () => {
  if (addCategory(newCategory.value, newNomineeType.value)) {
    newCategory.value = "";
    newNomineeType.value = AwardNomineeType.Movie;
  }
};
</script>

<style scoped>
.row-enter-active {
  transition:
    opacity var(--motion-base) var(--ease-standard),
    transform var(--motion-spring) var(--ease-spring);
}

/* Out of the flow, so the rows below close up while it goes. */
.row-leave-active {
  position: absolute;
  transition:
    opacity var(--motion-fast) var(--ease-standard),
    transform var(--motion-fast) var(--ease-standard);
}

.row-enter-from,
.row-leave-to {
  opacity: 0;
  transform: scale(0.9);
}

.instant-leave-active {
  display: none;
}

.row-move {
  transition: transform var(--motion-slow) var(--ease-emphasized);
}
</style>
