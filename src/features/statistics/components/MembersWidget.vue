<template>
  <WidgetShell
    v-if="profiles.length > 1"
    title="Members"
    :subtitle="subtitle"
    outer-class="w-full"
    inner-class="h-full rounded-xl bg-lowBackground p-4 sm:p-5"
  >
    <ul class="divide-y divide-white/10" aria-label="Members">
      <li v-for="profile in profiles" :key="profile.member.id" class="py-1 first:pt-0 last:pb-0">
        <button
          type="button"
          :aria-expanded="profile.member.id === openMemberId"
          class="duration-fast ease-standard flex w-full items-center gap-2 rounded-lg py-2 text-left transition-colors hover:bg-white/5 sm:gap-3 sm:px-2"
          @click="toggle(profile.member.id)"
        >
          <span
            class="shrink-0 rounded-full border-2 p-0.5"
            :style="{ borderColor: memberColor(profile.member.id) }"
          >
            <v-avatar :src="profile.member.image" :name="profile.member.name" :size="36" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block leading-tight font-medium wrap-break-word text-white">
              {{ profile.member.name }}
            </span>
            <span
              v-if="hasElements(profile.badges)"
              class="mt-0.5 flex flex-wrap gap-x-2 text-xs font-semibold"
            >
              <span
                v-for="badge in profile.badges"
                :key="badge.label"
                :class="badge.positive ? 'text-emerald-300' : 'text-rose-300'"
              >
                {{ badge.label }}
              </span>
            </span>
          </span>
          <MemberScore
            :average="profile.averageScore"
            :count="profile.reviewCount"
            singular="review"
          />
          <MemberScore
            v-if="hasPicks"
            :average="profile.picks?.averageScore"
            :count="profile.picks?.pickCount ?? 0"
            singular="pick"
          />
          <mdicon
            :name="profile.member.id === openMemberId ? 'chevron-up' : 'chevron-down'"
            :size="20"
            class="shrink-0 text-slate-300"
          />
        </button>
        <MemberProfileDetails
          v-if="profile.member.id === openMemberId"
          :profile="profile"
          :category-noun="categorySource?.noun"
        />
      </li>
    </ul>
  </WidgetShell>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { hasElements, isDefined } from "../../../../lib/checks/checks.js";
import { type Member } from "../../../../lib/types/club";
import { type ClubType } from "../../../../lib/types/generated/db";
import { CATEGORY_SOURCES } from "../categorySources";
import { computeMemberProfiles } from "../memberProfiles";
import { type WorkStatsData } from "../types";
import MemberProfileDetails from "./MemberProfileDetails.vue";
import MemberScore from "./MemberScore.vue";
import { memberSeriesColor } from "@/common/chartPalette";
import VAvatar from "@/common/components/VAvatar.vue";
import WidgetShell from "@/common/components/WidgetShell.vue";

const {
  workData,
  members,
  clubType,
  ranksPickers,
  currentUserId = "",
} = defineProps<{
  workData: WorkStatsData[];
  members: Member[];
  clubType: ClubType;
  /** Whether a work's adder chose it, so members can be ranked by their picks. */
  ranksPickers: boolean;
  currentUserId?: string;
}>();

const categorySource = computed(() => CATEGORY_SOURCES[clubType]);

const profiles = computed(() =>
  computeMemberProfiles(workData, members, {
    categorySource: categorySource.value,
    ranksPickers,
  }),
);

const hasPicks = computed(() => profiles.value.some(({ picks }) => isDefined(picks)));

const subtitle = computed(() =>
  hasPicks.value
    ? "The average score each member gives, and the club's average for what they pick"
    : "The average score each member gives",
);

// Opens on the viewer, or on the first row when they have no scores here.
const defaultMemberId = computed(
  () =>
    (profiles.value.find(({ member }) => member.id === currentUserId) ?? profiles.value.at(0))
      ?.member.id,
);
const choice = ref<{ memberId: string | undefined }>();
const openMemberId = computed(() =>
  isDefined(choice.value) ? choice.value.memberId : defaultMemberId.value,
);

function toggle(memberId: string): void {
  choice.value = { memberId: openMemberId.value === memberId ? undefined : memberId };
}

// Same color the member wears in every chart: their slot in the member list.
function memberColor(memberId: string): string {
  return memberSeriesColor(members.findIndex((member) => member.id === memberId));
}
</script>
