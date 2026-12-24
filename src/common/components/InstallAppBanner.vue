<template>
  <div v-if="isDefined(mode)" class="px-4 pt-2">
    <section
      aria-labelledby="install-app-heading"
      class="bg-lowBackground flex items-center gap-2.5 rounded-xl py-1 pr-1 pl-2.5"
    >
      <img src="/apple-touch-icon.png" alt="" class="h-8 w-8 shrink-0 rounded-md" />
      <div class="min-w-0 grow leading-tight">
        <h2 id="install-app-heading" class="truncate text-sm font-semibold">
          Get the Movie Club app
        </h2>
        <p v-if="mode === 'ios'" class="truncate text-xs text-white/70">
          Tap
          <mdicon name="export-variant" :size="13" class="inline-block align-text-bottom" />
          <span class="sr-only">Share,</span>
          then Add to Home Screen
        </p>
        <p v-else class="truncate text-xs text-white/70">One tap from your home screen</p>
      </div>
      <v-btn v-if="mode === 'prompt'" class="min-h-[44px] shrink-0" @click="installApp">
        Install
      </v-btn>
      <button
        class="duration-fast ease-standard flex h-[44px] w-[44px] shrink-0 items-center justify-center text-white/60 transition-colors hover:text-white"
        aria-label="Dismiss"
        @click="dismiss"
      >
        <mdicon name="close" :size="18" />
      </button>
    </section>
  </div>
</template>

<script setup lang="ts">
import { isDefined } from "../../../lib/checks/checks.js";
import { useInstallPrompt } from "../composables/useInstallPrompt";

const { mode, install, dismiss } = useInstallPrompt();

const installApp = () => {
  install().catch(console.error);
};
</script>
