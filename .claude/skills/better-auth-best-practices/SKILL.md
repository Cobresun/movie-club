---
name: better-auth-best-practices
description: Better Auth configuration, sessions, hooks, plugins and Vue client. Use when changing sign-in, sign-up, sessions, email verification, password reset, Google OAuth or account deletion, or anything in `netlify/functions/utils/auth*.ts`, `utils/session.ts` or `src/lib/auth-client.ts`.
---

# Better Auth — Project Reference

**Version:** 1.7 (`package.json`). Full API reference: [better-auth.com/docs](https://better-auth.com/docs), with every config option in [Options](https://better-auth.com/docs/reference/options).

`backend-architecture.md` → Auth says which functions use which config, and why.

## Configuration

- The full config is `netlify/functions/utils/auth.ts`. What it shares with the session reader (`utils/session.ts`) is `utils/authOptions.ts`.
- `secret` is read from `BETTER_AUTH_SECRET`, so the config doesn't set it. `baseURL` is set explicitly in `sharedAuthOptions`, because both configs must agree on it.
- The auth tables come from this project's Kysely migrations (`migrations/schema/20251216_AddBetterAuth.ts`), not the Better Auth CLI. A plugin that adds tables or columns gets a new schema migration like any other.
- `advanced.disableCSRFCheck` and `advanced.disableOriginCheck` are security risks. An origin that needs access goes in `trustedOrigins`.

## Sessions

- `cookieCache` is on, so a session revoked on the server can stay valid until `maxAge` passes. Changing `session.cookieCache.version` invalidates every cached session.
- Custom session fields are not in the cookie cache; they are fetched each time.

## Hooks

- **Endpoint hooks:** `hooks.before` / `hooks.after` in the config are each one `createAuthMiddleware(...)` that branches on `ctx.path`. Only a plugin's own `hooks` are arrays of `{ matcher, handler }`. An `after` hook reads the result from `ctx.context.returned`.
- **Database hooks:** `databaseHooks.user.create.before` / `after`, and the same for `session` and `account`.

## Plugins

- Import a plugin from its own path (`better-auth/plugins/two-factor`), not `better-auth/plugins`, which loads all of them.
- Passkeys, API keys, SSO and the OAuth provider are separate packages: `@better-auth/passkey`, `@better-auth/api-key`, `@better-auth/sso`, `@better-auth/oauth-provider`.
- A plugin's client half goes in `createAuthClient({ plugins: [...] })` in `src/lib/auth-client.ts`, which imports from `better-auth/vue`.
