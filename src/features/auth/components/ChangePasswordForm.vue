<template>
  <div>
    <div v-if="hasValue(errorMessage)" class="mb-4 rounded bg-red-900/50 p-3 text-sm text-red-300">
      {{ errorMessage }}
    </div>

    <form class="flex flex-col gap-4" @submit.prevent="handleSubmit">
      <v-text-field
        v-model="currentPassword"
        label="Current password"
        type="password"
        required
        placeholder="Enter current password"
      />

      <v-text-field
        v-model="newPassword"
        label="New password"
        type="password"
        required
        revealable
        :minlength="PASSWORD_MIN_LENGTH"
        placeholder="At least 8 characters"
        hint="At least 8 characters."
      />

      <label
        class="duration-fast ease-standard -mx-2 flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-t border-white/10 px-2 transition-colors hover:bg-white/5"
      >
        <span class="flex grow flex-col gap-0.5">
          <span class="text-text text-md font-medium">Sign out of all other devices</span>
          <span class="text-xs text-white/40">Ends every session except this one</span>
        </span>
        <VSwitch v-model="revokeOtherSessions" aria-label="Sign out of all other devices" />
      </label>

      <v-btn
        type="submit"
        :disabled="isLoading"
        class="min-h-13 w-full disabled:cursor-not-allowed"
      >
        {{ isLoading ? "Updating…" : "Update password" }}
      </v-btn>
    </form>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useToast } from "vue-toastification";

import { hasValue } from "../../../../lib/checks/checks.js";
import VSwitch from "@/common/components/VSwitch.vue";
import { PASSWORD_MIN_LENGTH, passwordSchema } from "@/common/passwordSchema";
import { authClient } from "@/lib/auth-client";

const toast = useToast();

const currentPassword = ref("");
const newPassword = ref("");
const revokeOtherSessions = ref(true);
const isLoading = ref(false);
const errorMessage = ref("");

const handleSubmit = async () => {
  errorMessage.value = "";

  const parsed = passwordSchema("New password").safeParse(newPassword.value);
  if (!parsed.success) {
    errorMessage.value = parsed.error.issues[0]?.message ?? "Invalid password";
    return;
  }

  if (newPassword.value === currentPassword.value) {
    errorMessage.value = "New password must be different from current password.";
    return;
  }

  isLoading.value = true;

  try {
    const { error } = await authClient.changePassword({
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
      revokeOtherSessions: revokeOtherSessions.value,
    });

    if (error) {
      const message = error.message?.toLowerCase() ?? "";
      if (message.includes("incorrect") || message.includes("invalid")) {
        errorMessage.value = "Current password is incorrect.";
      } else {
        errorMessage.value = error.message ?? "Failed to change password. Please try again.";
      }
      return;
    }

    toast.success("Password changed successfully");
    currentPassword.value = "";
    newPassword.value = "";
  } catch {
    errorMessage.value = "An unexpected error occurred. Please try again.";
  } finally {
    isLoading.value = false;
  }
};
</script>
