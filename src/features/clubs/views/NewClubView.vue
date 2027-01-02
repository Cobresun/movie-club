<template>
  <div class="px-4 pt-2 pb-10">
    <div v-if="isLoggedIn" class="mx-auto flex max-w-lg flex-col gap-5">
      <div class="flex flex-col gap-2">
        <h1 class="text-3xl leading-tight font-bold">{{ heading }}</h1>
        <p v-if="isFirstClub" class="text-[15px] leading-relaxed font-light text-white/65">
          A club is a handful of friends who watch the same films or shows, read the same books, or
          play the same games, or listen to the same albums — and score them together. Or keep a
          diary of your own.
        </p>
        <p v-else class="text-[15px] leading-relaxed font-light text-white/65">
          Start a second club, or join one you were invited to.
        </p>
      </div>

      <div class="bg-lowBackground flex flex-col gap-3 rounded-xl p-4">
        <h2 class="text-lg font-semibold">{{ isDiary ? "Start a diary" : "Start a club" }}</h2>

        <p id="audience-label" class="text-[13px] text-white/55">Who's it for?</p>
        <div class="flex gap-3" role="group" aria-labelledby="audience-label">
          <button
            v-for="option in AUDIENCE_OPTIONS"
            :key="option.label"
            type="button"
            class="duration-fast ease-standard flex min-h-[44px] grow items-center justify-center gap-2 rounded-lg p-3 text-[15px] font-medium ring-2 transition-colors ring-inset"
            :class="
              isDiary === option.personal
                ? 'bg-primary/[0.14] text-highlight ring-primary'
                : 'text-white/70 ring-slate-600 hover:ring-slate-500'
            "
            :aria-pressed="isDiary === option.personal"
            @click="isDiary = option.personal"
          >
            <mdicon
              :name="option.personal ? 'account-outline' : 'account-group-outline'"
              :size="22"
            />
            <span>{{ option.label }}</span>
          </button>
        </div>

        <input
          id="club-name"
          v-model="clubName"
          :placeholder="isDiary ? defaultDiaryName : 'Club name'"
          :aria-label="isDiary ? 'Diary name' : 'Club name'"
          type="text"
          class="bg-background focus:border-primary min-h-[44px] w-full rounded-md border-2 border-slate-600 px-3 text-base outline-hidden"
          :class="{ 'border-red-500': showErrors && !isClubNameValid }"
        />
        <span v-if="showErrors && !isClubNameValid" class="text-sm text-red-500">
          Club name is required
        </span>

        <p class="text-[13px] text-white/55">
          {{ isDiary ? "What will you keep track of?" : "What will this club review?" }}
        </p>
        <div class="grid grid-cols-2 gap-3">
          <button
            v-for="option in typeOptions"
            :key="option.clubType"
            type="button"
            class="duration-fast ease-standard flex min-h-[44px] flex-col items-center gap-1.5 rounded-lg p-3 text-[15px] font-medium ring-2 transition-colors ring-inset"
            :class="
              clubType === option.clubType
                ? 'bg-primary/[0.14] text-highlight ring-primary'
                : 'text-white/70 ring-slate-600 hover:ring-slate-500'
            "
            :aria-pressed="clubType === option.clubType"
            @click="clubType = option.clubType"
          >
            <mdicon :name="option.icon" :size="26" />
            <span>{{ option.pluralLabel }}</span>
          </button>
        </div>

        <v-btn class="min-h-[44px] w-full" :disabled="isCreating" @click="submit()">
          {{ isDiary ? "Start diary" : "Create club" }}
        </v-btn>
        <p class="text-xs leading-relaxed font-light text-white/45">{{ createHint }}</p>
      </div>

      <div class="flex items-center gap-3">
        <div class="h-px grow bg-white/10" />
        <span class="text-[13px] text-white/45">or</span>
        <div class="h-px grow bg-white/10" />
      </div>

      <div class="bg-lowBackground flex flex-col gap-3 rounded-xl p-4">
        <h2 class="text-lg font-semibold">Join one you were invited to</h2>
        <p class="text-sm leading-relaxed font-light text-white/60">
          Someone already in the club sends you a link. Open it on this device, or paste it here.
        </p>
        <div class="flex gap-2.5">
          <input
            v-model="inviteInput"
            placeholder="Paste invite link"
            type="text"
            aria-label="Invite link"
            class="bg-background focus:border-primary min-h-[44px] min-w-0 grow rounded-md border-2 border-slate-600 px-3 text-[15px] outline-hidden"
            @keyup.enter="joinClub()"
          />
          <v-btn class="min-h-[44px] bg-gray-600 hover:bg-gray-700" @click="joinClub()">Join</v-btn>
        </div>
        <span v-if="inviteError" class="text-sm text-red-500">{{ inviteError }}</span>
      </div>
    </div>
    <div v-else class="mx-auto flex max-w-lg flex-col gap-5">
      <div class="flex flex-col gap-2">
        <h1 class="text-3xl leading-tight font-bold">Start your own club</h1>
        <p class="text-[15px] leading-relaxed font-light text-white/65">
          A club is a handful of friends who watch the same films or shows, read the same books, or
          play the same games — and score them together. Sign up, name your club, and invite them
          with one link.
        </p>
      </div>
      <v-btn class="min-h-[44px]" @click="authStore.signUp()">Sign up to start a club</v-btn>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from "vue";
import { useRouter } from "vue-router";

import { hasValue } from "@/../lib/checks/checks";
import { ClubType } from "@/../lib/types/generated/db";
import { clubTypeConfig, clubTypeOptions } from "@/common/clubType";
import { setLastClubSlug } from "@/common/composables/useLastClubSlug";
import { useCreateClub } from "@/service/useClub";
import { useAuthStore } from "@/stores/auth";

const router = useRouter();
const clubName = ref("");
const clubType = ref<ClubType>(ClubType.MOVIE);
const isDiary = ref(false);
const showErrors = ref(false);

const typeOptions = clubTypeOptions();

const AUDIENCE_OPTIONS = [
  { label: "With friends", personal: false },
  { label: "Just me", personal: true },
] as const;

const defaultDiaryName = computed(
  () => `My ${clubTypeConfig(clubType.value).diaryLabel.toLowerCase()}`,
);

const createHint = computed(() => {
  if (!isDiary.value) return "You'll get an invite link to send your friends.";
  const source = clubTypeConfig(clubType.value).importSource?.name;
  return hasValue(source)
    ? `Just your scores, never shared. You can bring your ${source} history in next.`
    : "Just your scores, never shared.";
});

const authStore = useAuthStore();
const isLoggedIn = computed(() => authStore.isLoggedIn);

/**
 * This view is both the empty state the router sends club-less users to and the
 * "new club" screen someone already in a club reaches from the switcher, so the
 * onboarding framing only applies to the former.
 */
const isFirstClub = computed(() => (authStore.userClubs?.length ?? 0) === 0);
const heading = computed(() => (isFirstClub.value ? "You're not in a club yet" : "New club"));

// A diary left unnamed takes the name its placeholder shows.
const isClubNameValid = computed(() => isDiary.value || hasValue(clubName.value.trim()));
const { mutateAsync: createClub, isPending: isCreating } = useCreateClub();

const submit = async () => {
  showErrors.value = true;

  if (!isClubNameValid.value || isCreating.value) {
    return;
  }

  if (isDiary.value) {
    const name = clubName.value.trim();
    try {
      const response = await createClub({
        clubName: hasValue(name) ? name : defaultDiaryName.value,
        members: [],
        type: clubType.value,
        personal: true,
      });
      const { slug } = response.data;
      setLastClubSlug(authStore.user?.id, slug);
      router.push({ name: "Reviews", params: { clubSlug: slug } }).catch(console.error);
    } catch (error) {
      console.error("Failed to create diary:", error);
    }
    return;
  }

  if (authStore.user && authStore.user?.email !== null) {
    const validMembers = [authStore.user.email];

    try {
      const response = await createClub({
        clubName: clubName.value.trim(),
        members: validMembers,
        type: clubType.value,
        personal: false,
      });
      const { slug } = response.data;
      setLastClubSlug(authStore.user?.id, slug);
      router.push({ name: "ClubInvite", params: { clubSlug: slug } }).catch(console.error);
    } catch (error) {
      console.error("Failed to create club:", error);
    }
  }
};

const inviteInput = ref("");
const inviteError = ref("");

/**
 * Invite links are handed around as full URLs, but members paste whatever they
 * have — the whole link, or just the token out of it.
 */
const parseInviteToken = (value: string): string | null => {
  const trimmed = value.trim();
  const fromUrl = /\/join-club\/([^/?#\s]+)/.exec(trimmed);
  if (fromUrl) return fromUrl[1];
  return /^[\w-]+$/.test(trimmed) ? trimmed : null;
};

const joinClub = () => {
  const token = parseInviteToken(inviteInput.value);
  if (!hasValue(token)) {
    inviteError.value = "That doesn't look like an invite link.";
    return;
  }
  inviteError.value = "";
  router.push({ name: "JoinClub", params: { inviteToken: token } }).catch(console.error);
};
</script>
