<template>
  <div class="min-h-page flex items-center justify-center p-8">
    <div class="bg-lowBackground w-full max-w-md rounded-lg p-8 shadow-lg">
      <div v-if="isSuccess" class="space-y-4 text-center">
        <div
          class="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-900/50"
        >
          <mdicon name="check" size="32" class="text-green-400" />
        </div>
        <h1 class="text-text text-2xl font-bold">Password Reset!</h1>
        <p class="text-gray-300">
          Your password has been reset successfully. You can now sign in with your new password.
        </p>
        <v-btn class="mt-4" @click="goToSignIn">Sign In</v-btn>
      </div>

      <div v-else-if="isInvalidToken" class="space-y-4 text-center">
        <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-900/50">
          <mdicon name="alert-circle" size="32" class="text-red-400" />
        </div>
        <h1 class="text-text text-2xl font-bold">Invalid or Expired Link</h1>
        <p class="text-gray-300">
          This password reset link is invalid or has expired. Please request a new one.
        </p>
        <router-link to="/forgot-password">
          <v-btn class="mt-4">Request New Link</v-btn>
        </router-link>
      </div>

      <form v-else class="space-y-4" @submit.prevent="handleSubmit">
        <h1 class="text-text mb-6 text-center text-2xl font-bold">Reset Password</h1>

        <p class="mb-4 text-gray-300">Enter your new password below.</p>

        <div v-if="hasValue(errorMessage)" class="rounded bg-red-900/50 p-3 text-sm text-red-300">
          {{ errorMessage }}
        </div>

        <v-text-field
          v-model="password"
          label="New Password"
          type="password"
          required
          :minlength="PASSWORD_MIN_LENGTH"
          placeholder="Min 8 characters"
        />

        <v-text-field
          v-model="confirmPassword"
          label="Confirm Password"
          type="password"
          required
          :minlength="PASSWORD_MIN_LENGTH"
          placeholder="Confirm your password"
        />

        <v-btn type="submit" :disabled="isLoading" class="w-full py-1 disabled:cursor-not-allowed">
          {{ isLoading ? "Resetting..." : "Reset Password" }}
        </v-btn>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";

import { hasValue, isString } from "../../../../lib/checks/checks.js";
import { PASSWORD_MIN_LENGTH, passwordSchema } from "@/common/passwordSchema";
import { authClient } from "@/lib/auth-client";
import { useAuthStore } from "@/stores/auth";

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const token = isString(route.query.token) ? route.query.token : undefined;

const password = ref("");
const confirmPassword = ref("");
const isLoading = ref(false);
const isSuccess = ref(false);
const isInvalidToken = ref(route.query.error === "INVALID_TOKEN" || !hasValue(token));
const errorMessage = ref("");

const handleSubmit = async () => {
  errorMessage.value = "";

  if (password.value !== confirmPassword.value) {
    errorMessage.value = "Passwords do not match.";
    return;
  }

  const parsed = passwordSchema("Password").safeParse(password.value);
  if (!parsed.success) {
    errorMessage.value = parsed.error.issues[0]?.message ?? "Invalid password";
    return;
  }

  if (!hasValue(token)) {
    isInvalidToken.value = true;
    return;
  }

  isLoading.value = true;

  try {
    const { error } = await authClient.resetPassword({
      newPassword: password.value,
      token,
    });

    if (error) {
      const message = error.message ?? "";
      if (message.includes("expired") || message.includes("invalid")) {
        isInvalidToken.value = true;
      } else {
        errorMessage.value = error.message ?? "Failed to reset password. Please try again.";
      }
      return;
    }

    isSuccess.value = true;
  } catch {
    errorMessage.value = "An unexpected error occurred. Please try again.";
  } finally {
    isLoading.value = false;
  }
};

const goToSignIn = () => {
  auth.login();
  router.push({ name: "Clubs" }).catch(console.error);
};
</script>
