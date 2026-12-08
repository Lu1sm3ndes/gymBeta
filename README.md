# m

This template should help get you started developing with Vue 3 in Vite.

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## Recommended Browser Setup

- Chromium-based browsers (Chrome, Edge, Brave, etc.):
  - [Vue.js devtools](https://chromewebstore.google.com/detail/vuejs-devtools/nhdogjmejiglipccpnnnanhbledajbpd)
  - [Turn on Custom Object Formatter in Chrome DevTools](http://bit.ly/object-formatters)
- Firefox:
  - [Vue.js devtools](https://addons.mozilla.org/en-US/firefox/addon/vue-js-devtools/)
  - [Turn on Custom Object Formatter in Firefox DevTools](https://fxdx.dev/firefox-devtools-custom-object-formatters/)

## Type Support for `.vue` Imports in TS

TypeScript cannot handle type information for `.vue` imports by default, so we replace the `tsc` CLI with `vue-tsc` for type checking. In editors, we need [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar) to make the TypeScript language service aware of `.vue` types.

## Customize configuration

See [Vite Configuration Reference](https://vite.dev/config/).

## Project Setup

```sh
npm install
```

## Supabase Sync

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the parent `.env` file
(`../.env` relative to this project). The application uses the public anon key
only; never put a service-role key in the frontend.

Run the migrations in order:
[`supabase/migrations/20261207000000_secure_app_sync.sql`](./supabase/migrations/20261207000000_secure_app_sync.sql)
followed by
[`supabase/migrations/add_profiles.sql`](./supabase/migrations/add_profiles.sql).
The profiles migration assigns existing app-state rows to `luis`, keeps the
existing sync-key/module payload format, and scopes new state and media uploads
to the authenticated profile. It also promotes `luis` to `admin`; the first
successful profile login provisions or links the corresponding Supabase Auth
user using the synthetic email `luis@profiles.gym-macro-tracker.invalid`.
The `app-media` bucket remains public to preserve existing photo URLs; anyone
who already has a media URL can still view that photo.

### Private profiles and administration

Configure these server-side environment variables in Vercel (never expose
service credentials with a `VITE_` prefix):

- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for private profile operations.
- `PROFILE_SESSION_SECRET` as a long, random signing key for short-lived API
  session tokens.
- `INITIAL_ADMIN_ACCESS_CODE` only if the `luis` profile does not already have
  an access code. Sign in once using this value as the password, then remove the
  variable from the deployment configuration.

Passwords for profiles created in Settings are hashed in `profiles.access_code`
and are also used to create their Supabase Auth credentials. The frontend stores
the signed API session token, not the password. Admin access is checked against
the profile's server-side `role`; an authenticated `user` cannot access
`/api/profile?action=admin-users`.

## AI Meal Estimation

Set `GEMINI_API_KEY` as a server-side environment variable in the Vercel project
settings to enable meal descriptions, Coach IA, and meal suggestions. The key
is used only by server-side API handlers; do not expose it through a `VITE_`
variable. Daily limits are 8 `parse-meal` requests, 5 `coach` requests, and 7
meal suggestions per profile (20 total AI requests at most); counters are stored
in Supabase.

### Compile and Hot-Reload for Development

```sh
npm run dev
```

### Type-Check, Compile and Minify for Production

```sh
npm run build
```

### Lint with [ESLint](https://eslint.org/)

```sh
npm run lint
```
