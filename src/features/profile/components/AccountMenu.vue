<template>
  <div class="relative">
    <!-- Desktop: a popover anchored under the avatar. -->
    <Popover v-if="isDesktop" v-slot="{ open }">
      <PopoverButton
        class="duration-fast ease-standard block rounded-full transition-shadow"
        :class="{ 'ring-highlight ring-offset-background ring-2 ring-offset-2': open }"
        aria-label="Account"
        aria-haspopup="dialog"
      >
        <v-avatar :name="fullName" :src="avatarURL" :size="44" />
      </PopoverButton>

      <transition
        enter-active-class="transition duration-fast ease-standard"
        enter-from-class="-translate-y-1 scale-95 opacity-0"
        leave-active-class="transition duration-fast ease-standard"
        leave-to-class="-translate-y-1 scale-95 opacity-0"
      >
        <PopoverPanel
          v-slot="{ close }"
          role="dialog"
          aria-label="Account"
          class="bg-lowBackground absolute top-full right-0 z-50 mt-1 w-75 origin-top-right overflow-hidden rounded-xl pb-1 shadow-lg"
        >
          <AccountPanel dense @close="close()" />
        </PopoverPanel>
      </transition>
    </Popover>

    <!-- Mobile: a bottom sheet, so the account view is something you dismiss
         rather than a screen you have to find your way out of. -->
    <template v-else>
      <button
        class="duration-fast ease-standard block rounded-full transition-shadow"
        :class="{ 'ring-highlight ring-offset-background ring-2 ring-offset-2': isMobileOpen }"
        aria-label="Account"
        aria-haspopup="dialog"
        :aria-expanded="isMobileOpen"
        @click="isMobileOpen = !isMobileOpen"
      >
        <v-avatar :name="fullName" :src="avatarURL" :size="44" />
      </button>

      <VBottomSheet
        v-if="isMobileOpen"
        label="Account"
        content-class="pb-6"
        @close="isMobileOpen = false"
      >
        <AccountPanel @close="isMobileOpen = false" />
      </VBottomSheet>
    </template>
  </div>
</template>

<script setup lang="ts">
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/vue";
import { computed, ref } from "vue";

import AccountPanel from "./AccountPanel.vue";
import VBottomSheet from "@/common/components/VBottomSheet.vue";
import { useIsDesktop } from "@/common/composables/useIsDesktop";
import { useUser } from "@/service/useUser";
import { useAuthStore } from "@/stores/auth";

const store = useAuthStore();
const user = useUser();
const isDesktop = useIsDesktop();
const isMobileOpen = ref(false);

const fullName = computed(() => store.user?.name ?? "");
const avatarURL = computed(() => user.value?.image);
</script>
