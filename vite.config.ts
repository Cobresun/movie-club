/// <reference types="vitest/config" />

import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import * as path from "path";
import { defineConfig, type Plugin } from "vite";

import { dailyGamePages } from "./scripts/dailyGamePages";

// Netlify sets COMMIT_REF during a deploy build.
const buildId = process.env.COMMIT_REF ?? "dev";

// What is live now, for a page loaded from an earlier deploy to compare
// against its own `__BUILD_ID__` (useReloadOnDeploy.ts).
const deployManifest: Plugin = {
  name: "deploy-manifest",
  apply: "build",
  generateBundle() {
    this.emitFile({
      type: "asset",
      fileName: "version.json",
      source: JSON.stringify({ buildId }),
    });
  },
};

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    tailwindcss(),
    vue(),
    // Netlify sets URL to the production site on every build, previews included.
    dailyGamePages({ origin: process.env.URL ?? "http://localhost:8888" }),
    deployManifest,
  ],
  define: {
    __BUILD_ID__: JSON.stringify(buildId),
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        // Group stable framework/data-layer deps into their own long-cached
        // chunks so app-code changes don't invalidate them. Route-level code
        // splitting (see src/router/index.ts) already isolates the heavy
        // feature views (ag-charts only loads on /statistics and /admin).
        //
        // Priority matters: a group also takes the dependencies of what it
        // matches, and TanStack Query depends on Vue. Without Vue's group
        // claiming its packages first, the Vue runtime ends up in the query
        // chunk and the split stops meaning what its names say.
        codeSplitting: {
          groups: [
            {
              name: "vendor-vue",
              test: /[\\/]node_modules[\\/](vue|vue-router|pinia|@vue)[\\/]/,
              priority: 2,
            },
            {
              name: "vendor-query",
              test: /[\\/]node_modules[\\/]@tanstack[\\/]/,
              priority: 1,
            },
          ],
        },
      },
    },
  },
  test: {
    globals: true,
    // Both inherited by the inline projects below, which extend the root config
    // by default.
    restoreMocks: true,
    // Test-runner only; does not affect the app. Keeps date assertions
    // agreeing between a developer's machine and CI, which runs UTC.
    env: { TZ: "UTC" },
    // Root-only: a project cannot set it. Gives the integration globalSetup
    // time to stop its CockroachDB container.
    teardownTimeout: 60_000,
    coverage: {
      provider: "istanbul",
      reporter: ["text", "json", "html"],
      // Regression guards set just below the levels achieved by the test
      // suite (82.1% stmts / 70.8% branch / 77.6% func / 83.5% lines). The
      // backend jumped from ~63% to ~95% when the handler tests started
      // running against a real database instead of mocked repositories.
      // Raise these as coverage grows; never lower them to merge.
      thresholds: {
        statements: 82,
        branches: 70,
        functions: 77,
        lines: 83,
      },
      include: ["src/**/*.{ts,vue}", "lib/**/*.ts", "netlify/functions/**/*.ts"],
      exclude: [
        "**/mocks/**",
        "**/tests/**",
        "**/*.d.ts",
        "**/*.test.ts",
        "**/*.spec.ts",
        "lib/types/generated/**",
        "src/main.ts",
      ],
    },
    projects: [
      {
        test: {
          name: "client",
          globals: true,
          environment: "jsdom",
          setupFiles: "src/tests/setup.ts",
          include: ["src/**/*.{test,spec}.ts"],
        },
      },
      {
        // Pure units with no DOM and no database. The previous `root: "src/"`
        // made everything outside src/ invisible to the runner, so no backend
        // test could exist at all.
        test: {
          name: "server",
          globals: true,
          environment: "node",
          setupFiles: "netlify/functions/tests/setup.ts",
          include: [
            "lib/**/*.{test,spec}.ts",
            "netlify/functions/utils/**/*.{test,spec}.ts",
            "scripts/**/*.{test,spec}.ts",
            "lint/**/*.test.mjs",
          ],
        },
      },
      {
        test: {
          // Handler-level tests that run against a real CockroachDB started by
          // globalSetup (see netlify/functions/tests/setup/). Requires Docker.
          name: "integration",
          globals: true,
          environment: "node",
          include: ["netlify/functions/tests/**/*.{test,spec}.ts"],
          globalSetup: "netlify/functions/tests/setup/globalSetup.ts",
          setupFiles: "netlify/functions/tests/setup/integration.ts",
          // One worker, one database: the suite resets shared tables between
          // tests, so files must not run concurrently.
          fileParallelism: false,
          // Pulling and booting the container is a one-off cost paid inside
          // globalSetup's budget, and bcrypt makes the first sign-in of a file
          // slower than a unit test.
          testTimeout: 20_000,
          hookTimeout: 120_000,
          // Service credentials the backend reads at import time. Every one of
          // these hosts is intercepted by MSW, so the values only need to exist
          // — except BETTER_AUTH_SECRET, which really does sign the session
          // cookies the tests send.
          env: {
            BETTER_AUTH_URL: "http://localhost:8888",
            BETTER_AUTH_SECRET: "integration-test-secret-integration-test-secret",
            GOOGLE_CLIENT_ID: "test-google-client-id",
            GOOGLE_CLIENT_SECRET: "test-google-client-secret",
            TMDB_API_KEY: "test-tmdb-key",
            GOOGLE_BOOKS_API_KEY: "test-google-books-key",
            GEMINI_API_KEY: "test-gemini-key",
            IGDB_CLIENT_ID: "test-igdb-client-id",
            IGDB_CLIENT_SECRET: "test-igdb-client-secret",
            RESEND_API_KEY: "test-resend-key",
            CLOUDINARY_URL: "cloudinary://test-key:test-secret@test-cloud",
          },
        },
      },
    ],
  },
});
