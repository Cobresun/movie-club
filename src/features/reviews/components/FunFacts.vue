<template>
  <AiGeneratedList
    :items="data"
    :is-fetching="isFetching"
    :is-error="isError"
    title="Fun facts & trivia"
    what="fun facts"
    noun="facts"
    :media-noun="mediaNoun"
    @generate="regenerate"
  >
    <template #default="{ items: facts }">
      <!-- Keyed by text so a regenerated set remounts and deals in again. -->
      <li
        v-for="(fact, index) in facts"
        :key="`${index}-${fact.text}`"
        class="animate-fade-up bg-background/60 flex flex-col gap-1.5 rounded-lg p-3 text-sm leading-relaxed"
        :style="{ animationDelay: `${index * 70}ms` }"
      >
        <span
          class="flex items-center gap-1 text-[11px] font-semibold tracking-wide text-purple-300 uppercase"
        >
          <mdicon :name="FUN_FACT_KIND_DISPLAY[fact.kind].icon" size="14" />
          <span>{{ FUN_FACT_KIND_DISPLAY[fact.kind].label }}</span>
        </span>
        <span>{{ fact.text }}</span>
      </li>
    </template>
  </AiGeneratedList>
</template>

<script setup lang="ts">
import { type FunFact } from "../../../../lib/types/lists";
import AiGeneratedList from "./AiGeneratedList.vue";
import { useFunFacts } from "@/service/useFunFacts";

const { clubSlug, workId, mediaNoun } = defineProps<{
  clubSlug: string;
  workId: string;
  /** Singular media noun from the club-type registry ("movie", "book"). */
  mediaNoun: string;
}>();

const FUN_FACT_KIND_DISPLAY: Record<FunFact["kind"], { label: string; icon: string }> = {
  trivia: { label: "Trivia", icon: "lightbulb-on-outline" },
  revealed: { label: "Revealed", icon: "eye-outline" },
};

const { data, isFetching, isError, refetch } = useFunFacts(
  () => clubSlug,
  () => workId,
);

const regenerate = () => {
  void refetch();
};
</script>
