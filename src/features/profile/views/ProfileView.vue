<template>
  <div>
    <page-header has-back back-route="Clubs" page-name="Profile" hide-club />

    <div class="mx-auto w-full max-w-md px-4 pb-8">
      <section class="flex flex-col items-center gap-4 pt-2">
        <div class="relative">
          <button
            class="group relative block rounded-full disabled:cursor-not-allowed"
            aria-label="Change photo"
            :disabled="isPhotoPending"
            @click="openFileSelector"
          >
            <v-avatar :src="user?.image" :name="user?.name ?? ''" :size="120" />
            <!-- A badge rather than a hover scrim: a touch screen never reports
                 a hover, and the pencil is the only thing saying the avatar is
                 a control. -->
            <span
              class="bg-lowBackground ring-background duration-fast ease-standard absolute right-0 bottom-0 flex h-9 w-9 items-center justify-center rounded-full text-white ring-2 transition-colors group-hover:bg-white/20"
            >
              <mdicon name="pencil" :size="20" />
            </span>
          </button>

          <button
            v-if="hasPhoto && !isPhotoPending"
            class="ring-background duration-fast ease-standard absolute top-0 right-0 flex h-9 w-9 items-center justify-center rounded-full bg-red-500 text-white ring-2 transition-colors hover:bg-red-600"
            aria-label="Remove photo"
            @click="removePhoto"
          >
            <mdicon name="close" :size="22" />
          </button>

          <span
            v-if="isPhotoPending"
            class="absolute inset-0 flex items-center justify-center rounded-full bg-black/40"
            role="status"
            aria-label="Updating photo"
          >
            <mdicon name="loading" :size="32" class="animate-spin" />
          </span>
        </div>
      </section>

      <section class="mt-6 border-t border-white/10 pt-5">
        <h2 class="text-2xs pb-3 font-semibold tracking-widest text-white/45 uppercase">Name</h2>

        <form class="flex flex-col gap-4" @submit.prevent="saveName">
          <v-text-field
            v-model="editedName"
            label="Your name"
            placeholder="Enter your name"
            :maxlength="100"
            hint="Shown to everyone in your clubs"
            :error="nameError"
          />

          <v-btn type="submit" class="min-h-13 w-full" :disabled="isNamePending"> Save name </v-btn>
        </form>
      </section>

      <section class="mt-6 border-t border-white/10 pt-5">
        <h2 class="text-2xs pb-3 font-semibold tracking-widest text-white/45 uppercase">
          Password
        </h2>
        <ChangePasswordForm />
      </section>

      <DeleteAccountSection />
    </div>

    <input
      ref="fileInput"
      type="file"
      accept="image/*"
      aria-label="Choose a photo"
      hidden
      @change="pickPhoto"
    />

    <PhotoCropModal
      v-if="isDefined(photoToCrop)"
      :image="photoToCrop"
      @cancel="closeCropper"
      @save="uploadPhoto"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, useTemplateRef } from "vue";
import { useToast } from "vue-toastification";
import { z } from "zod";

import { hasValue, isDefined } from "../../../../lib/checks/checks.js";
import ChangePasswordForm from "../../auth/components/ChangePasswordForm.vue";
import { decodePhoto } from "../avatarImage";
import DeleteAccountSection from "../components/DeleteAccountSection.vue";
import PhotoCropModal from "../components/PhotoCropModal.vue";
import { useDeleteAvatar, useUpdateAvatar, useUpdateName, useUser } from "@/service/useUser";

/**
 * Everything about the signed-in member that they can change, on one screen.
 * The account menu in the nav bar only points here: a security form, and a
 * field the mobile keyboard covers, both want a page rather than a sheet.
 */
const toast = useToast();
const user = useUser();

// ── Profile photo ──────────────────────────────────────────────────────────
const fileInput = useTemplateRef<HTMLInputElement>("fileInput");
const hasPhoto = computed(() => hasValue(user.value?.image));
const { mutate: updateAvatar, isPending: isAvatarPending } = useUpdateAvatar();
const { mutate: deleteAvatar, isPending: isDeletePending } = useDeleteAvatar();
const isPhotoPending = computed(() => isAvatarPending.value || isDeletePending.value);

const openFileSelector = () => {
  fileInput.value?.click();
};

const photoToCrop = shallowRef<ImageBitmap>();

const pickPhoto = async (event: Event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const file = input.files?.item(0);
  if (!isDefined(file)) return;

  // Clearing the input is what lets the same file be picked twice — after a
  // cancelled crop, or after removing the photo it was uploaded as.
  input.value = "";

  try {
    photoToCrop.value = await decodePhoto(file);
  } catch (error) {
    console.error(error);
    toast.error("That photo couldn't be opened. Try a JPEG or PNG.");
  }
};

const closeCropper = () => {
  photoToCrop.value?.close();
  photoToCrop.value = undefined;
};

const uploadPhoto = (photo: Blob) => {
  closeCropper();
  const formData = new FormData();
  formData.append("avatar", photo, "avatar");
  updateAvatar(formData, {
    onError: () => {
      toast.error("Couldn't update your photo");
    },
  });
};

const removePhoto = () => {
  deleteAvatar();
};

// ── Name ───────────────────────────────────────────────────────────────────
const savedName = computed(() => user.value?.name ?? "");
// What the member has typed counts only against the name they typed over, so
// the field follows the server's name when a cold load or a save changes it.
const draft = ref<{ over: string; value: string }>();
const editedName = computed({
  get: () => (draft.value?.over === savedName.value ? draft.value.value : savedName.value),
  set: (value: string) => {
    draft.value = { over: savedName.value, value };
  },
});
const nameError = ref("");
const { mutate: updateName, isPending: isNamePending } = useUpdateName();

const nameSchema = z
  .string()
  .trim()
  .min(1, "Name cannot be empty")
  .max(100, "Name is too long (max 100 characters)");

const saveName = () => {
  nameError.value = "";

  const parsed = nameSchema.safeParse(editedName.value);
  if (!parsed.success) {
    nameError.value = parsed.error.issues[0]?.message ?? "Invalid name";
    return;
  }

  updateName(parsed.data, {
    onSuccess: () => {
      toast.success("Name updated successfully");
    },
    onError: (error: unknown) => {
      nameError.value = error instanceof Error ? error.message : "Failed to update name";
    },
  });
};
</script>
