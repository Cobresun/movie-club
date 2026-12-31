<template>
  <div class="grid-cols-centerHeader grid items-center gap-x-2 sm:gap-x-8">
    <router-link
      v-if="hasBack"
      class="flex justify-end"
      :to="{ name: backRoute }"
      aria-label="Back"
    >
      <mdicon class="cursor-pointer" name="arrow-left" size="40" />
    </router-link>
    <div v-else />
    <h1 class="m-2 min-w-0 text-2xl font-bold wrap-break-word sm:m-4 sm:text-3xl">
      {{ hideClub ? "" : club?.clubName }} {{ pageName }}
    </h1>
    <slot />
  </div>
</template>
<script setup lang="ts">
import { useClub, useClubSlug } from "@/service/useClub";

const {
  hasBack,
  backRoute = "",
  pageName,
  hideClub = false,
} = defineProps<{
  hasBack: boolean;
  backRoute?: string;
  pageName: string;
  hideClub?: boolean;
}>();

const clubId = hideClub ? "" : useClubSlug();
const { data: club } = hideClub ? { data: undefined } : useClub(clubId);
</script>
