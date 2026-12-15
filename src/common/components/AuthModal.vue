<template>
  <v-modal size="sm" @close="handleClose">
    <h2 class="text-text mb-6 text-2xl font-bold">
      {{ isSignUp ? "Sign Up" : "Sign In" }}
    </h2>

    <!-- Tab Switcher -->
    <div class="mb-6 flex border-b border-gray-600">
      <button
        :class="[
          'flex-1 pb-3 font-medium transition-colors',
          !isSignUp
            ? 'border-primary text-primary border-b-2'
            : 'text-gray-400 hover:text-gray-300',
        ]"
        @click="isSignUp = false"
      >
        Sign In
      </button>
      <button
        :class="[
          'flex-1 pb-3 font-medium transition-colors',
          isSignUp ? 'border-primary text-primary border-b-2' : 'text-gray-400 hover:text-gray-300',
        ]"
        @click="isSignUp = true"
      >
        Sign Up
      </button>
    </div>

    <!-- Google Login Button -->
    <button
      type="button"
      :disabled="loading"
      class="text-text mb-4 flex w-full items-center justify-center gap-3 rounded border border-gray-600 bg-gray-700 px-4 py-2 font-medium transition-all hover:bg-gray-600 disabled:cursor-not-allowed disabled:opacity-50"
      @click="handleGoogleLogin"
    >
      <img :src="googleLogo" alt="Google" class="h-5 w-5" />
      {{ isSignUp ? "Sign up with Google" : "Log in with Google" }}
    </button>

    <!-- Divider -->
    <div class="relative mb-4">
      <div class="absolute inset-0 flex items-center">
        <div class="w-full border-t border-gray-600"></div>
      </div>
      <div class="relative flex justify-center text-sm">
        <span class="bg-background px-2 text-gray-400">or</span>
      </div>
    </div>

    <!-- Error Message -->
    <div v-if="errorMessage" class="mb-4 rounded bg-red-900/50 p-3 text-sm text-red-300">
      {{ errorMessage }}
      <button
        v-if="showResendVerification"
        type="button"
        class="text-primary mt-2 block hover:underline"
        @click="handleResendVerification"
      >
        Resend verification email
      </button>
    </div>

    <!-- Form -->
    <form class="space-y-4" @submit.prevent="handleSubmit">
      <!-- Name (Sign Up only) -->
      <div v-if="isSignUp">
        <label for="name" class="mb-1 block text-sm font-medium text-gray-300">Name</label>
        <input
          id="name"
          v-model="name"
          type="text"
          required
          class="focus:border-primary focus:ring-primary w-full rounded border border-gray-600 bg-gray-700 px-3 py-2 text-white placeholder-gray-400 focus:ring-1 focus:outline-hidden"
          placeholder="Your name"
        />
      </div>

      <!-- Email -->
      <div>
        <label for="email" class="mb-1 block text-sm font-medium text-gray-300">Email</label>
        <input
          id="email"
          v-model="email"
          type="email"
          required
          class="focus:border-primary focus:ring-primary w-full rounded border border-gray-600 bg-gray-700 px-3 py-2 text-white placeholder-gray-400 focus:ring-1 focus:outline-hidden"
          placeholder="your@email.com"
        />
      </div>

      <!-- Password -->
      <div>
        <label for="password" class="mb-1 block text-sm font-medium text-gray-300">Password</label>
        <input
          id="password"
          v-model="password"
          type="password"
          required
          minlength="8"
          class="focus:border-primary focus:ring-primary w-full rounded border border-gray-600 bg-gray-700 px-3 py-2 text-white placeholder-gray-400 focus:ring-1 focus:outline-hidden"
          placeholder="Min 8 characters"
        />
        <!-- Forgot Password Link (Sign In only) -->
        <div v-if="!isSignUp" class="mt-1 text-right">
          <a
            href="/forgot-password"
            class="text-primary text-sm hover:underline"
            @click="toForgotPassword"
          >
            Forgot password?
          </a>
        </div>
      </div>

      <!-- Submit Button -->
      <button
        type="submit"
        :disabled="loading"
        class="bg-primary text-text w-full rounded px-4 py-2 font-medium transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {{ loading ? "Loading..." : isSignUp ? "Sign Up" : "Sign In" }}
      </button>
    </form>
  </v-modal>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useToast } from "vue-toastification";

import { isString } from "../../../lib/checks/checks.js";
import googleLogo from "@/assets/images/google-logo.svg";
import { authClient } from "@/lib/auth-client";
import { useAuthStore } from "@/stores/auth";

const emit = defineEmits<{
  (e: "close"): void;
}>();

const toast = useToast();
const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const isSignUp = ref(authStore.authModalOpensOnSignUp);
const email = ref("");
const password = ref("");
const name = ref("");
const loading = ref(false);
const errorMessage = ref("");
const showResendVerification = ref(false);

const handleClose = () => {
  // Reset form
  email.value = "";
  password.value = "";
  name.value = "";
  errorMessage.value = "";
  loading.value = false;
  isSignUp.value = false;
  showResendVerification.value = false;
  emit("close");
};

// Close only once the navigation resolves: on mobile the modal is a bottom
// sheet, and unmounting it first lets `useBackButtonClose` pop its synthetic
// history entry and cancel the navigation. A modified or middle click is left
// to the browser, so the link still opens in a new tab or window.
const toForgotPassword = (event: MouseEvent) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  event.preventDefault();
  router.push("/forgot-password").then(handleClose).catch(console.error);
};

const getRedirectUrl = (): string | undefined => {
  const redirectParam = route.query.redirect;
  if (isString(redirectParam)) {
    return redirectParam;
  }
  // A club invite page is itself the destination to return to: users often
  // authenticate mid-flow there, and losing the page loses the invite. The new
  // club page likewise: share pages send visitors there to sign up, and the
  // point of signing up was to start the club.
  if (route.name === "JoinClub" || route.name === "NewClub") {
    return route.fullPath;
  }
  return undefined;
};

const handleSubmit = async () => {
  errorMessage.value = "";
  showResendVerification.value = false;
  loading.value = true;

  try {
    if (isSignUp.value) {
      // Sign Up
      // callbackURL is baked into the verification email link, so after
      // verifying (which auto-signs-in) the user lands back where they
      // started — e.g. the club invite page instead of the app root.
      await authClient.signUp.email(
        {
          email: email.value,
          password: password.value,
          name: name.value,
          callbackURL: getRedirectUrl(),
        },
        {
          onSuccess: () => {
            toast.success("Account created! Please check your email to verify your account.");
            handleClose();
          },
          onError: (ctx) => {
            errorMessage.value = ctx.error.message || "Failed to sign up";
          },
        },
      );
    } else {
      // Sign In
      // No callbackURL here: Better Auth would hard-redirect to it, racing
      // the SPA navigation below. navigateAfterAuth handles the redirect
      // target (or default club) via the router instead.
      await authClient.signIn.email(
        {
          email: email.value,
          password: password.value,
        },
        {
          onSuccess: () => {
            handleClose();
            // Non-OAuth success: the store drives the hop to the redirect
            // target (or the default club) and holds the app's loading gate
            // up until it lands.
            void authStore.navigateAfterAuth(getRedirectUrl());
          },
          onError: (ctx) => {
            // Handle email verification required error
            if (ctx.error.status === 403) {
              errorMessage.value =
                "Please verify your email address before signing in. Check your inbox for a verification link.";
              showResendVerification.value = true;
            } else {
              errorMessage.value = ctx.error.message || "Failed to sign in";
            }
          },
        },
      );
    }
  } finally {
    loading.value = false;
  }
};

const handleResendVerification = async () => {
  try {
    await authClient.sendVerificationEmail({
      email: email.value,
      callbackURL: getRedirectUrl() ?? "/",
    });
    toast.success("Verification email sent! Please check your inbox.");
  } catch {
    toast.error("Failed to send verification email. Please try again.");
  }
};

const handleGoogleLogin = async () => {
  errorMessage.value = "";
  loading.value = true;

  try {
    const callbackURL = getRedirectUrl() ?? "/";

    await authClient.signIn.social({
      provider: "google",
      callbackURL,
    });
  } catch {
    errorMessage.value = "Failed to sign in with Google. Please try again.";
    loading.value = false;
  }
};
</script>
