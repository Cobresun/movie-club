<template>
  <Dialog :open="true" class="relative z-50" @close="emit('close')">
    <div class="fixed inset-0 bg-black/95" aria-hidden="true" />
    <div class="fixed inset-0 flex items-center justify-center p-6">
      <DialogPanel class="flex max-h-full flex-col items-center gap-6">
        <DialogTitle class="sr-only">Share this card</DialogTitle>
        <img
          v-if="isDefined(imageUrl)"
          :src="imageUrl"
          :alt="title"
          class="animate-fade-up aspect-9/16 min-h-0 max-w-full shrink rounded-2xl object-contain"
        />
        <div
          v-else
          role="status"
          class="flex aspect-9/16 min-h-0 w-72 max-w-full shrink animate-pulse items-center justify-center rounded-2xl bg-white/10 text-sm text-white/80"
        >
          Preparing image…
        </div>
        <div class="flex shrink-0 items-center gap-6 text-white">
          <v-btn
            v-if="canUseNativeShare()"
            class="min-h-11 rounded-full! px-8"
            :disabled="!isDefined(image)"
            @click="shareNow"
          >
            Share
          </v-btn>
          <a
            v-if="isDefined(imageUrl)"
            :href="imageUrl"
            :download="fileName"
            class="py-2 font-semibold underline underline-offset-4"
          >
            Save image
          </a>
          <button
            type="button"
            class="py-2 font-semibold underline underline-offset-4"
            @click="emit('close')"
          >
            Close
          </button>
        </div>
      </DialogPanel>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/vue";
import { ref, watch } from "vue";

import { isDefined } from "../../../../lib/checks/checks.js";
import { useShare } from "@/common/composables/useShare";

const { image, fileName, title } = defineProps<{
  /** Missing while the card is still being turned into an image. */
  image: Blob | undefined;
  fileName: string;
  title: string;
}>();

const emit = defineEmits<{ close: [] }>();

const imageUrl = ref<string>();
watch(
  () => image,
  (blob, _, onCleanup) => {
    if (!isDefined(blob)) return;
    const url = URL.createObjectURL(blob);
    imageUrl.value = url;
    onCleanup(() => URL.revokeObjectURL(url));
  },
  { immediate: true },
);

const { shareImage, canUseNativeShare } = useShare();

// The image is ready before the tap: Safari only opens the share sheet straight from one.
const shareNow = () => {
  if (!isDefined(image)) return;
  shareImage({ blob: image, fileName, title }).catch(console.error);
};
</script>
