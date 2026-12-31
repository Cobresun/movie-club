<template>
  <div class="relative min-w-0 grow md:grow-0">
    <!-- Desktop: Headless UI Menu -->
    <Menu v-if="isDesktop" v-slot="{ close }" as="div">
      <MenuButton
        class="bg-lowBackground duration-fast ease-standard flex min-h-11 items-center gap-2 rounded-lg py-1.5 pr-2 pl-1.5 ring-1 ring-white/8 transition-colors ring-inset hover:bg-white/10"
        :aria-label="`Club menu. Current: ${activeClubName}`"
      >
        <ClubChipBody :club-name="activeClubName" :meta="activeClubMeta" />
        <MemberAvatarStack
          :members="members"
          :size="22"
          ring-class="ring-lowBackground ring-2"
          class="mr-0.5"
        />
        <mdicon name="chevron-down" :size="18" class="shrink-0 text-white/70" />
      </MenuButton>

      <transition
        enter-active-class="transition duration-fast ease-standard"
        enter-from-class="-translate-y-1 scale-95 opacity-0"
        leave-active-class="transition duration-fast ease-standard"
        leave-to-class="-translate-y-1 scale-95 opacity-0"
      >
        <MenuItems
          class="bg-lowBackground absolute top-full left-0 z-50 mt-1 min-w-75 origin-top-left overflow-hidden rounded-xl shadow-lg"
        >
          <ClubPanelRows
            :club-slug="currentSlug"
            :club-name="activeClubName"
            :meta="activeClubMeta"
            :personal="activeClub?.personal === true"
            row-role="menuitem"
            @navigated="close()"
          />

          <template v-if="hasMultipleClubs">
            <div
              class="text-2xs border-t border-white/8 px-4 pt-3 pb-1.5 font-semibold tracking-widest text-white/45 uppercase"
            >
              Your clubs
            </div>
            <div class="pb-1.5">
              <MenuItem v-for="club in clubs" :key="club.clubId" v-slot="{ active }">
                <button
                  class="flex w-full items-center gap-2.5 px-4 py-2 text-left"
                  :aria-current="club.slug === currentSlug ? 'true' : undefined"
                  :class="active ? 'bg-white/10' : ''"
                  @click="selectClub(club)"
                >
                  <v-avatar :name="club.clubName" :size="30" />
                  <span class="flex min-w-0 grow flex-col">
                    <span
                      class="truncate text-sm leading-tight font-medium"
                      :class="club.slug === currentSlug ? 'text-highlight' : 'text-white/85'"
                    >
                      {{ club.clubName }}
                    </span>
                    <span class="text-2xs truncate leading-tight text-white/50">
                      {{ clubKindLabel(club) }}
                    </span>
                  </span>
                  <mdicon
                    v-if="club.slug === currentSlug"
                    name="check"
                    :size="16"
                    class="text-highlight shrink-0"
                  />
                </button>
              </MenuItem>
            </div>
          </template>

          <div class="border-t border-white/10">
            <MenuItem v-slot="{ active }">
              <button
                class="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-white/80"
                :class="active ? 'bg-white/10' : ''"
                @click="createNewClub"
              >
                <mdicon name="plus" :size="16" />
                New club or diary
              </button>
            </MenuItem>
          </div>
        </MenuItems>
      </transition>
    </Menu>

    <!-- Mobile: custom button + bottom sheet -->
    <template v-else>
      <button
        class="bg-lowBackground duration-fast ease-standard flex min-h-11 w-full items-center gap-2 rounded-lg py-1.5 pr-2 pl-1.5 ring-1 ring-white/8 transition-colors ring-inset hover:bg-white/10"
        :aria-label="`Club menu. Current: ${activeClubName}`"
        @click="isMobileOpen = true"
      >
        <ClubChipBody :club-name="activeClubName" :meta="activeClubMeta" />
        <MemberAvatarStack
          :members="members"
          :size="22"
          ring-class="ring-lowBackground ring-2"
          class="mr-0.5"
        />
        <mdicon name="chevron-down" :size="18" class="shrink-0 text-white/70" />
      </button>

      <VBottomSheet
        v-if="isMobileOpen"
        label="Club menu"
        content-class="pb-6"
        @close="isMobileOpen = false"
      >
        <ClubPanelRows
          :club-slug="currentSlug"
          :club-name="activeClubName"
          :meta="activeClubMeta"
          :personal="activeClub?.personal === true"
          show-identity
          @navigated="isMobileOpen = false"
        />

        <template v-if="hasMultipleClubs">
          <div
            class="text-2xs border-t border-white/8 px-4 pt-3 pb-2 font-semibold tracking-widest text-white/45 uppercase"
          >
            Your clubs
          </div>
          <ul>
            <li v-for="club in clubs" :key="club.clubId">
              <button
                class="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-white/10"
                :aria-current="club.slug === currentSlug ? 'true' : undefined"
                @click="selectClub(club)"
              >
                <v-avatar :name="club.clubName" :size="34" />
                <span class="flex min-w-0 grow flex-col">
                  <span
                    class="text-md truncate leading-tight font-medium"
                    :class="club.slug === currentSlug ? 'text-highlight' : 'text-white/85'"
                  >
                    {{ club.clubName }}
                  </span>
                  <span class="truncate text-xs leading-tight text-white/50">
                    {{ clubKindLabel(club) }}
                  </span>
                </span>
                <mdicon
                  v-if="club.slug === currentSlug"
                  name="check"
                  :size="20"
                  class="text-highlight shrink-0"
                />
              </button>
            </li>
          </ul>
        </template>

        <div class="mt-2 border-t border-white/10">
          <button
            class="text-md flex min-h-13 w-full items-center gap-3 px-4 py-3 text-white/80 hover:bg-white/10"
            @click="createNewClub"
          >
            <mdicon name="plus" :size="20" />
            New club or diary
          </button>
        </div>
      </VBottomSheet>
    </template>
  </div>
</template>

<script setup lang="ts">
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/vue";
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";

import { hasValue } from "../../../lib/checks/checks.js";
import { ClubPreview } from "../../../lib/types/club";
import { DEFAULT_CLUB_SECTION, sectionNameForRoute } from "../clubSections";
import ClubChipBody from "./ClubChipBody.vue";
import ClubPanelRows from "./ClubPanelRows.vue";
import MemberAvatarStack from "./MemberAvatarStack.vue";
import VBottomSheet from "./VBottomSheet.vue";
import { clubKindLabel, clubMetaLine, clubTypeSupportsAwards } from "@/common/clubType";
import { useIsDesktop } from "@/common/composables/useIsDesktop";
import { setLastClubSlug } from "@/common/composables/useLastClubSlug";
import { useMembers } from "@/service/useClub";
import { useAuthStore } from "@/stores/auth";

const authStore = useAuthStore();
const router = useRouter();
const route = useRoute();

const isMobileOpen = ref(false);
const isDesktop = useIsDesktop();

const clubs = computed(() => authStore.userClubs ?? []);
const hasMultipleClubs = computed(() => clubs.value.length > 1);

const currentSlug = computed(() => {
  const slug = route.params.clubSlug;
  return Array.isArray(slug) ? slug[0] : (slug ?? "");
});

const activeClub = computed(() => clubs.value.find((c) => c.slug === currentSlug.value));
const activeClubName = computed(() => activeClub.value?.clubName ?? "Select Club");

const { data: members } = useMembers(currentSlug);

const activeClubMeta = computed(() => clubMetaLine(activeClub.value, members.value?.length));

/**
 * Switching clubs keeps you in the section you were reading. Awards has no
 * equivalent in a club type without awards, so those fall back to the default
 * section rather than bouncing off `awardsClubOnly`.
 */
const targetSection = (club: ClubPreview) => {
  const section = sectionNameForRoute(route);
  if (!hasValue(section)) return DEFAULT_CLUB_SECTION;
  if (section === "Awards" && !clubTypeSupportsAwards(club.type)) return DEFAULT_CLUB_SECTION;
  return section;
};

// Close the mobile sheet only *after* the navigation resolves. Closing it first
// unmounts the sheet, and `useBackButtonClose` would then pop its synthetic
// history entry — cancelling the navigation we just started (mobile club
// switch would silently do nothing). See useBackButtonClose for details.
const selectClub = (club: ClubPreview) => {
  setLastClubSlug(club.slug);
  router
    .push({ name: targetSection(club), params: { clubSlug: club.slug } })
    .then(() => {
      isMobileOpen.value = false;
    })
    .catch(console.error);
};

const createNewClub = () => {
  router
    .push({ name: "NewClub" })
    .then(() => {
      isMobileOpen.value = false;
    })
    .catch(console.error);
};

onMounted(() => {
  if (hasValue(currentSlug.value)) {
    setLastClubSlug(currentSlug.value);
  }
});
</script>
