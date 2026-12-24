<template>
  <v-modal size="lg" @close="close">
    <div class="flex h-full flex-col gap-5 overflow-y-auto text-left">
      <h2 class="text-2xl font-bold">Import from {{ source.name }}</h2>

      <template v-if="phase.step === 'choose'">
        <p class="text-[15px] leading-relaxed text-white/70">
          Bring in every {{ noun }} you've logged on {{ source.name }}, with your ratings, your
          reviews and the day you {{ finishedVerb }} each, and the ones you saved for later. Nothing
          is added until you've seen what we found.
        </p>
        <p class="text-sm leading-relaxed text-white/55">{{ source.exportHelp }}</p>
        <ExternalLink class="self-start" :href="source.exportUrl" :label="`Open ${source.name}`" />
        <label
          class="bg-primary hover:bg-primary/85 flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-md px-4 font-medium text-white focus-within:ring-2 focus-within:ring-white"
        >
          <mdicon name="upload" :size="20" />
          Choose your export
          <input
            type="file"
            class="sr-only"
            :accept="source.accept"
            multiple
            @change="onFilesChosen"
          />
        </label>
        <p v-if="hasValue(phase.error)" role="alert" class="text-sm text-red-400">
          {{ phase.error }}
        </p>
      </template>

      <template v-else-if="phase.step === 'matching' || phase.step === 'importing'">
        <p class="text-[15px] text-white/80">{{ progressLabel }}</p>
        <div
          role="progressbar"
          :aria-label="progressLabel"
          aria-valuemin="0"
          :aria-valuemax="phase.total"
          :aria-valuenow="phase.done"
          class="h-2 w-full overflow-hidden rounded-full bg-white/10"
        >
          <div
            class="bg-primary duration-base ease-standard h-full transition-[width]"
            :style="{ width: `${phase.total === 0 ? 0 : (phase.done / phase.total) * 100}%` }"
          />
        </div>
        <p class="text-xs text-white/45">
          {{
            phase.step === "matching"
              ? "Nothing has been added yet."
              : `Keep this open until it's done. Your ${diaryNoun} fills in as it goes.`
          }}
        </p>
      </template>

      <template v-else-if="phase.step === 'review'">
        <ul class="bg-lowBackground flex flex-col overflow-hidden rounded-xl">
          <li class="flex items-center gap-3 px-4 py-3.5">
            <mdicon name="star-outline" :size="22" class="shrink-0 text-white/60" />
            <span class="grow text-[15px]">{{ countLabel(rated.length, noun) }} you rated</span>
          </li>
          <li v-if="hasElements(unrated)" class="border-t border-white/[0.08]">
            <label class="flex cursor-pointer items-center gap-3 px-4 py-3.5">
              <mdicon name="eye-outline" :size="22" class="shrink-0 text-white/60" />
              <span class="grow text-[15px]">
                {{ countLabel(unrated.length, noun) }} you {{ finishedVerb }} without rating
              </span>
              <input v-model="includeUnrated" type="checkbox" class="accent-primary h-5 w-5" />
            </label>
          </li>
          <li
            v-if="hasElements(phase.matches.wanted) && isDefined(wantedList)"
            class="border-t border-white/[0.08]"
          >
            <label class="flex cursor-pointer items-center gap-3 px-4 py-3.5">
              <mdicon name="bookmark-outline" :size="22" class="shrink-0 text-white/60" />
              <span class="grow text-[15px]">
                {{ countLabel(phase.matches.wanted.length, noun) }} you saved for later, onto
                {{ wantedList.title }}
              </span>
              <input v-model="includeWanted" type="checkbox" class="accent-primary h-5 w-5" />
            </label>
          </li>
        </ul>
        <p v-if="noteCount > 0" class="text-sm text-white/60">
          Your reviews come along as notes on the {{ nouns }} they're about.
        </p>

        <ImportEntryList
          v-for="group in phase.matches.otherKinds"
          :key="group.kind"
          :summary="`${countLabel(group.entries.length, group.kind)}, which a ${diaryNoun} doesn't hold`"
          :entries="group.entries"
        />
        <ImportEntryList
          v-if="hasElements(phase.matches.unmatched)"
          :summary="`${countLabel(phase.matches.unmatched.length, noun)} we couldn't find`"
          :entries="phase.matches.unmatched"
        />

        <v-btn class="min-h-[44px]" :disabled="!hasElements(items)" @click="startImport()">
          Import {{ countLabel(items.length, noun) }}
        </v-btn>
      </template>

      <template v-else-if="phase.step === 'finished'">
        <p v-if="phase.added === 0" class="text-[15px] leading-relaxed text-white/80">
          Your {{ diaryNoun }} already had everything you chose, so nothing changed.
        </p>
        <p v-else class="text-[15px] leading-relaxed text-white/80">
          Added {{ countLabel(phase.added, noun) }} to your {{ diaryNoun }}.
          <template v-if="phase.existing > 0">
            {{ countLabel(phase.existing, noun) }} {{ phase.existing === 1 ? "was" : "were" }}
            already there and stayed as they were.
          </template>
        </p>
        <v-btn class="min-h-[44px]" @click="close">See your {{ diaryNoun }}</v-btn>
      </template>

      <template v-else-if="phase.step === 'failed'">
        <p role="alert" class="text-[15px] leading-relaxed text-white/80">
          <template v-if="phase.added === 0">The import didn't go through.</template>
          <template v-else>The import stopped after {{ countLabel(phase.added, noun) }}.</template>
          Try again to bring in the rest: what's already in your {{ diaryNoun }} is skipped.
        </p>
        <v-btn class="min-h-[44px]" @click="sendBatches()">Try again</v-btn>
      </template>
    </div>
  </v-modal>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";

import { type ClubPreview } from "../../../../lib/types/club";
import { type ImportItem, MAX_IMPORT_BATCH } from "../../../../lib/types/lists";
import { matchHistory, type MatchedHistory, toImportItem } from "../matchHistory";
import ImportEntryList from "./ImportEntryList.vue";
import { hasElements, hasValue, isDefined } from "@/../lib/checks/checks";
import { chunk } from "@/common/chunk";
import {
  clubTypeConfig,
  type ImportedHistory,
  ImportFileError,
  type ImportSource,
} from "@/common/clubType";
import ExternalLink from "@/common/components/ExternalLink.vue";
import { countLabel } from "@/common/countLabel";
import { useClubLists, useImportItems } from "@/service/useList";

const { club, source } = defineProps<{
  club: ClubPreview;
  source: ImportSource;
}>();

const emit = defineEmits<{ close: [] }>();

type Phase =
  | { step: "choose"; error?: string }
  | { step: "matching"; done: number; total: number }
  | { step: "review"; matches: MatchedHistory }
  | { step: "importing"; done: number; total: number }
  | { step: "finished"; added: number; existing: number }
  | { step: "failed"; added: number };

const phase = ref<Phase>({ step: "choose" });

const config = computed(() => clubTypeConfig(club.type));
const noun = computed(() => config.value.noun);
const nouns = computed(() => config.value.stats.pluralNoun.toLowerCase());
const diaryNoun = computed(() => config.value.diaryLabel.toLowerCase());
const finishedVerb = computed(() => config.value.finishedVerb);

const { data: lists } = useClubLists(club.slug);
// Wanted works go on the diary's first list, the one it was created with.
const wantedList = computed(() => lists.value?.at(0));

const includeUnrated = ref(true);
const includeWanted = ref(true);

const finished = computed(() =>
  phase.value.step === "review" ? phase.value.matches.finished : [],
);
const rated = computed(() => finished.value.filter(({ entry }) => isDefined(entry.score)));
const unrated = computed(() => finished.value.filter(({ entry }) => !isDefined(entry.score)));

/** What the review step will import, as one batch list per destination. */
const plan = computed<{ listId: string; items: ImportItem[] }[]>(() => {
  if (phase.value.step !== "review" || !hasValue(club.reviewsListId)) return [];
  const reviewed = [...rated.value, ...(includeUnrated.value ? unrated.value : [])]
    .sort((a, b) => a.entry.date.localeCompare(b.entry.date))
    .map((match) => toImportItem(match, config.value.workType, false));
  const wanted =
    includeWanted.value && isDefined(wantedList.value)
      ? phase.value.matches.wanted.map((match) => toImportItem(match, config.value.workType, true))
      : [];
  return [
    { listId: club.reviewsListId, items: reviewed },
    ...(isDefined(wantedList.value) ? [{ listId: wantedList.value.id, items: wanted }] : []),
  ];
});

const items = computed(() => plan.value.flatMap((destination) => destination.items));
const noteCount = computed(() => items.value.filter((item) => hasValue(item.note)).length);

const progressLabel = computed(() => {
  const current = phase.value;
  if (current.step === "matching") {
    return `Finding your ${nouns.value}: ${current.done.toLocaleString("en-US")} of ${countLabel(current.total, noun.value)}`;
  }
  if (current.step === "importing") {
    return `Importing ${current.done.toLocaleString("en-US")} of ${countLabel(current.total, noun.value)}`;
  }
  return "";
});

const abort = new AbortController();
let closed = false;

onBeforeUnmount(() => {
  closed = true;
  abort.abort();
});

const close = () => {
  closed = true;
  abort.abort();
  emit("close");
};

const onFilesChosen = async (event: Event) => {
  if (!(event.target instanceof HTMLInputElement) || !isDefined(event.target.files)) return;
  const files = Array.from(event.target.files);
  if (!hasElements(files)) return;

  let history: ImportedHistory;
  try {
    history = await source.read(files);
  } catch (error) {
    phase.value = {
      step: "choose",
      error:
        error instanceof ImportFileError
          ? error.message
          : `That file couldn't be read. Choose the export ${source.name} gave you.`,
    };
    return;
  }

  const total = history.finished.length + history.wanted.length;
  phase.value = { step: "matching", done: 0, total };
  try {
    const matches = await matchHistory(
      source,
      history,
      (done) => {
        if (phase.value.step === "matching") phase.value = { step: "matching", done, total };
      },
      abort.signal,
    );
    if (!closed) phase.value = { step: "review", matches };
  } catch (error) {
    if (!closed) {
      console.error("Matching an import failed:", error);
      phase.value = {
        step: "choose",
        error: `Something went wrong finding your ${nouns.value}. Try again.`,
      };
    }
  }
};

const { mutateAsync: importItems } = useImportItems(club.slug);

// Kept outside the phase so "Try again" carries on from the batch that failed.
let batches: { listId: string; items: ImportItem[] }[] = [];
let sent = 0;
let added = 0;
let existing = 0;

const countItems = (some: typeof batches) =>
  some.reduce((sum, batch) => sum + batch.items.length, 0);

const startImport = async () => {
  batches = plan.value.flatMap(({ listId, items: listItems }) =>
    chunk(listItems, MAX_IMPORT_BATCH).map((batch) => ({ listId, items: batch })),
  );
  await sendBatches();
};

const sendBatches = async () => {
  const total = countItems(batches);
  while (sent < batches.length) {
    if (closed) return;
    phase.value = { step: "importing", done: countItems(batches.slice(0, sent)), total };
    try {
      const { results } = await importItems(batches[sent]);
      added += results.filter((result) => result === "added").length;
      existing += results.filter((result) => result === "existing").length;
    } catch (error) {
      console.error("Importing a batch failed:", error);
      phase.value = { step: "failed", added };
      return;
    }
    sent += 1;
  }
  phase.value = { step: "finished", added, existing };
};
</script>
