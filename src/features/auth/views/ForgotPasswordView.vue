<template>
  <div class="min-h-page flex items-center justify-center p-8">
    <div class="bg-lowBackground w-full max-w-md rounded-lg p-8 shadow-lg">
      <h1 class="text-text mb-6 text-center text-2xl font-bold">Forgot Password</h1>

      <div v-if="isSubmitted" class="space-y-4 text-center">
        <div
          class="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-900/50"
        >
          <mdicon name="email-check" size="32" class="text-green-400" />
        </div>
        <h2 class="text-text text-xl font-semibold">Check your email</h2>
        <p class="text-gray-300">
          If an account exists for {{ email }}, we've sent a password reset link.
        </p>
        <p class="text-sm text-gray-400">
          Didn't receive an email? Check your spam folder or try again.
        </p>
        <div class="mt-4 space-y-2">
          <v-btn @click="resetForm">Try Again</v-btn>
          <router-link to="/" class="text-primary block text-sm hover:underline">
            Back to Home
          </router-link>
        </div>
      </div>

      <form v-else class="space-y-4" @submit.prevent="handleSubmit">
        <p class="mb-4 text-gray-300">
          Enter your email address and we'll send you a link to reset your password.
        </p>

        <div v-if="hasValue(errorMessage)" class="rounded bg-red-900/50 p-3 text-sm text-red-300">
          {{ errorMessage }}
        </div>

        <v-text-field
          v-model="email"
          label="Email"
          type="email"
          required
          placeholder="your@email.com"
        />

        <v-btn type="submit" :disabled="isLoading" class="w-full py-1 disabled:cursor-not-allowed">
          {{ isLoading ? "Sending..." : "Send Reset Link" }}
        </v-btn>

        <router-link to="/" class="text-primary block text-center text-sm hover:underline">
          Back to Home
        </router-link>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";

import { hasValue } from "../../../../lib/checks/checks.js";
import { authClient } from "@/lib/auth-client";

const email = ref("");
const isLoading = ref(false);
const isSubmitted = ref(false);
const errorMessage = ref("");

const handleSubmit = async () => {
  errorMessage.value = "";
  isLoading.value = true;

  try {
    const { error } = await authClient.requestPasswordReset({
      email: email.value,
      redirectTo: `${window.location.origin}/reset-password`,
    });

    if (error) {
      errorMessage.value = error.message ?? "Failed to send reset email.";
      return;
    }

    // The server answers the same for an unknown email, so the page never
    // reveals who has an account.
    isSubmitted.value = true;
  } catch {
    errorMessage.value = "An unexpected error occurred. Please try again.";
  } finally {
    isLoading.value = false;
  }
};

const resetForm = () => {
  email.value = "";
  isSubmitted.value = false;
  errorMessage.value = "";
};
</script>
