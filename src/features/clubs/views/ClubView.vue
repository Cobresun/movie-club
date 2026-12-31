<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-6 px-4 pt-6 pb-8">
    <header class="flex items-center gap-3.5">
      <v-avatar :name="club?.clubName ?? ''" :size="56" class="shrink-0" />
      <div class="flex min-w-0 flex-col gap-0.5">
        <h1 class="truncate text-2xl leading-tight font-semibold">{{ club?.clubName }}</h1>
        <span v-if="hasValue(meta)" class="text-compact truncate text-white/55">{{ meta }}</span>
      </div>
    </header>

    <ClubMembersCard v-if="isDefined(club) && !club.personal" :club-slug="clubSlug" />

    <ClubSettingsCard :club-slug="clubSlug" />

    <section
      v-if="isDefined(importSource)"
      class="bg-lowBackground flex flex-col overflow-hidden rounded-xl"
    >
      <button
        class="duration-fast ease-standard flex min-h-14 items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-white/10"
        @click="isImporting = true"
      >
        <mdicon name="upload" :size="22" class="shrink-0 text-white/60" />
        <span class="flex grow flex-col gap-0.5">
          <span class="text-md font-medium">Import from {{ importSource.name }}</span>
          <span class="text-xs text-white/50">
            Your ratings, reviews and what you saved for later. Anything already here stays as it
            is.
          </span>
        </span>
        <mdicon name="chevron-right" :size="20" class="text-white/35" />
      </button>
    </section>

    <ImportHistoryModal
      v-if="isImporting && isDefined(club) && isDefined(importSource)"
      :club="club"
      :source="importSource"
      @close="isImporting = false"
    />

    <section class="bg-lowBackground flex flex-col overflow-hidden rounded-xl">
      <button
        class="duration-fast ease-standard flex min-h-14 items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-white/10"
        @click="showLeaveConfirm = true"
      >
        <mdicon name="logout" :size="22" class="shrink-0 text-white/60" />
        <span class="text-md grow font-medium text-orange-300">{{
          club?.personal === true ? "Remove diary" : "Leave club"
        }}</span>
        <mdicon name="chevron-right" :size="20" class="text-white/35" />
      </button>
    </section>

    <v-modal
      v-if="showLeaveConfirm"
      size="sm"
      :label="club?.personal === true ? 'Remove diary?' : 'Leave club?'"
      @close="showLeaveConfirm = false"
    >
      <template v-if="club?.personal === true">
        <h3 class="mb-4 text-xl font-semibold">Remove diary?</h3>
        <p class="mb-6 text-white/70">
          You won't be able to open this diary or its scores again. This action cannot be undone.
        </p>
      </template>
      <template v-else>
        <h3 class="mb-4 text-xl font-semibold">Leave club?</h3>
        <p class="mb-6 text-white/70">
          Are you sure you want to leave this club? This action cannot be undone.
        </p>
      </template>
      <div class="flex gap-3">
        <v-btn class="flex-1 bg-gray-600 hover:bg-gray-700" @click="showLeaveConfirm = false">
          Cancel
        </v-btn>
        <v-btn class="flex-1 bg-red-500 hover:bg-red-600" @click="confirmLeave()">
          {{ club?.personal === true ? "Remove" : "Leave" }}
        </v-btn>
      </div>
    </v-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useToast } from "vue-toastification";

import { hasValue, isDefined } from "../../../../lib/checks/checks.js";
import ClubMembersCard from "../components/ClubMembersCard.vue";
import ClubSettingsCard from "../components/ClubSettingsCard.vue";
import { clubMetaLine, clubTypeConfig } from "@/common/clubType";
import ImportHistoryModal from "@/features/import/components/ImportHistoryModal.vue";
import { useClub, useClubSlug, useLeaveClub, useMembers } from "@/service/useClub";

const clubSlug = useClubSlug();

const { data: club } = useClub(clubSlug);
const { data: members } = useMembers(clubSlug);
const { mutate: leaveClub } = useLeaveClub(clubSlug);
const toast = useToast();

const showLeaveConfirm = ref(false);

const confirmLeave = () => {
  showLeaveConfirm.value = false;
  const action = club.value?.personal === true ? "remove diary" : "leave club";
  leaveClub(undefined, { onError: () => toast.error(`Failed to ${action}`) });
};

// Only a diary imports another service's history.
const importSource = computed(() =>
  club.value?.personal === true ? clubTypeConfig(club.value.type).importSource : undefined,
);
const isImporting = ref(false);

const meta = computed(() => clubMetaLine(club.value, members.value?.length));
</script>
