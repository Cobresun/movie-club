<template>
  <div v-if="isDefined(book?.firstPublishYear)">
    <span class="block text-xs font-medium tracking-wide text-gray-500 uppercase"
      >First published</span
    >
    <span class="text-sm text-gray-200">{{ book.firstPublishYear }}</span>
  </div>
  <div v-if="hasElements(subjects)" class="col-span-full">
    <span class="block text-xs font-medium tracking-wide text-gray-500 uppercase">Subjects</span>
    <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
      <span
        v-for="subject in displayedSubjects"
        :key="subject"
        class="bg-lowBackground rounded-full px-2.5 py-0.5 text-xs text-gray-300"
        >{{ subject }}</span
      >
      <button
        v-if="hasMoreSubjects"
        class="text-primary text-xs hover:underline"
        @click="showAllSubjects = !showAllSubjects"
      >
        {{ showAllSubjects ? "Show less" : `+${remainingSubjectsCount} more` }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { hasElements, isDefined } from "@/../lib/checks/checks";
import { type DetailedWorkListItem } from "@/../lib/types/lists";
import { asBook } from "@/common/clubType/book/data";

const { work } = defineProps<{ work: DetailedWorkListItem }>();

const book = computed(() => asBook(work.externalData));
const subjects = computed(() => book.value?.subjects ?? []);

const VISIBLE_SUBJECTS_COUNT = 6;
const showAllSubjects = ref(false);

const displayedSubjects = computed(() =>
  showAllSubjects.value ? subjects.value : subjects.value.slice(0, VISIBLE_SUBJECTS_COUNT),
);
const hasMoreSubjects = computed(() => subjects.value.length > VISIBLE_SUBJECTS_COUNT);
const remainingSubjectsCount = computed(() => subjects.value.length - VISIBLE_SUBJECTS_COUNT);
</script>
