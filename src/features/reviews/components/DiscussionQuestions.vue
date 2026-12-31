<template>
  <AiGeneratedList
    :items="data"
    :is-fetching="isFetching"
    :is-error="isError"
    title="Discussion questions"
    what="discussion questions"
    noun="questions"
    :media-noun="mediaNoun"
    @generate="regenerate"
  >
    <template #default="{ items: questions }">
      <!-- Keyed by text so a regenerated set remounts and deals in again. -->
      <li
        v-for="(question, index) in questions"
        :key="`${index}-${question}`"
        class="animate-fade-up bg-background/60 flex gap-3 rounded-lg p-3 text-sm leading-relaxed"
        :style="{ animationDelay: `${index * 70}ms` }"
      >
        <span class="font-bold text-purple-300">{{ index + 1 }}.</span>
        <span>{{ question }}</span>
      </li>
    </template>
  </AiGeneratedList>
</template>

<script setup lang="ts">
import AiGeneratedList from "./AiGeneratedList.vue";
import { useDiscussionQuestions } from "@/service/useDiscussionQuestions";

const { clubSlug, workId, mediaNoun } = defineProps<{
  clubSlug: string;
  workId: string;
  /** Singular media noun from the club-type registry ("movie", "book"). */
  mediaNoun: string;
}>();

const { data, isFetching, isError, refetch } = useDiscussionQuestions(
  () => clubSlug,
  () => workId,
);

const regenerate = () => {
  void refetch();
};
</script>
