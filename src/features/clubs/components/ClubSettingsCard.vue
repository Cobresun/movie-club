<template>
  <section class="flex flex-col">
    <SectionHeader :title="`${noun} settings`" />

    <div class="bg-lowBackground flex flex-col overflow-hidden rounded-xl">
      <ClubEditableRow
        v-model:editing="isEditingName"
        :label="`${noun} name`"
        input-id="club-name"
        :value="club?.clubName ?? ''"
        :error="nameError"
        :maxlength="100"
        @save="saveName"
        @dirty="nameError = ''"
      />

      <ClubEditableRow
        v-model:editing="isEditingSlug"
        :label="`${noun} link`"
        input-id="club-slug"
        highlight-value
        warn-hint
        :prefix="urlPrefix"
        :value="currentSlug"
        :error="slugError"
        :saving="isSavingSlug"
        placeholder="your-club-name"
        :hint="`Changing this breaks existing links to your ${noun.toLowerCase()}.`"
        @save="saveSlug"
        @dirty="slugError = ''"
      />

      <div
        v-for="feature in FEATURES"
        :key="feature.key"
        class="flex min-h-[56px] items-start gap-3 border-t border-white/[0.08] px-4 py-3.5"
      >
        <span class="flex min-w-0 grow flex-col gap-1">
          <span class="text-[15px] font-medium">{{ feature.title }}</span>
          <span class="text-xs leading-relaxed text-white/50">{{ feature.description }}</span>
          <span class="flex items-center gap-1.5 text-[11px] text-yellow-500">
            <mdicon name="alert-outline" :size="13" />
            <span>Experimental</span>
          </span>
        </span>
        <v-switch
          :model-value="isEnabled(feature.key)"
          color="primary"
          :aria-label="feature.title"
          class="mt-0.5 shrink-0"
          @update:model-value="updateFeature(feature.key, $event)"
        />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useToast } from "vue-toastification";

import { hasValue } from "../../../../lib/checks/checks.js";
import { type ClubSettings } from "../../../../lib/types/club";
import ClubEditableRow from "./ClubEditableRow.vue";
import SectionHeader from "@/common/components/SectionHeader.vue";
import { isHttpError } from "@/common/http";
import {
  useClub,
  useUpdateClubName,
  useUpdateClubSettings,
  useUpdateClubSlug,
} from "@/service/useClub";

const { clubSlug } = defineProps<{ clubSlug: string }>();

type FeatureKey = keyof ClubSettings["features"];

const FEATURES: readonly { key: FeatureKey; title: string; description: string }[] = [
  {
    key: "awards",
    title: "Awards",
    description: "Season awards, ballots and winners for this club.",
  },
  {
    key: "funFacts",
    title: "Fun facts & trivia",
    description:
      "AI-generated trivia and behind-the-scenes reveals about each reviewed title, alongside the discussion questions.",
  },
];

const SLUG_PATTERN = /^[a-z0-9-]+$/;

const toast = useToast();

const { data: club } = useClub(clubSlug);
const { mutate: updateName } = useUpdateClubName(clubSlug);
const { mutate: updateSlug, isPending: isSavingSlug } = useUpdateClubSlug(clubSlug);
const { mutate: updateSettings } = useUpdateClubSettings(clubSlug);

const isEditingName = ref(false);
const nameError = ref("");
const isEditingSlug = ref(false);
const slugError = ref("");

const currentSlug = computed(() => club.value?.slug ?? clubSlug);
const noun = computed(() => (club.value?.personal === true ? "Diary" : "Club"));
const urlPrefix = computed(() => `${window.location.origin}/club/`);

const isEnabled = (key: FeatureKey) => club.value?.settings.features[key] === true;

const updateFeature = (key: FeatureKey, value: boolean) => {
  const features: Partial<Record<FeatureKey, boolean>> = { [key]: value };
  updateSettings(
    { features },
    {
      onSuccess: () => toast.success("Settings updated successfully"),
      onError: () => toast.error("Failed to update settings"),
    },
  );
};

const saveName = (name: string) => {
  if (!hasValue(name)) {
    nameError.value = "Name cannot be empty";
    return;
  }
  if (name === club.value?.clubName) {
    isEditingName.value = false;
    return;
  }

  // The new name shows at once; a rejected save rolls it back and reopens the
  // editor on what was typed so nothing is lost.
  isEditingName.value = false;
  updateName(name, {
    onSuccess: () => toast.success(`${noun.value} name updated successfully`),
    onError: () => {
      nameError.value = `Failed to update ${noun.value.toLowerCase()} name`;
      isEditingName.value = true;
    },
  });
};

const validateSlug = (slug: string): string | null => {
  if (slug.length < 3 || slug.length > 50) return "Link must be 3-50 characters";
  if (!SLUG_PATTERN.test(slug)) return "Only lowercase letters, numbers, and hyphens allowed";
  if (/^[0-9]+$/.test(slug)) return "Link cannot be all numbers";
  return null;
};

const saveSlug = (slug: string) => {
  if (slug === currentSlug.value) {
    isEditingSlug.value = false;
    return;
  }

  const validationError = validateSlug(slug);
  if (hasValue(validationError)) {
    slugError.value = validationError;
    return;
  }

  updateSlug(slug, {
    onSuccess: () => {
      toast.success(`${noun.value} link updated successfully`);
      isEditingSlug.value = false;
    },
    onError: (error: unknown) => {
      const reason = isHttpError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      const message = reason ?? "Failed to update link";
      slugError.value = message;
      toast.error(message);
    },
  });
};
</script>
