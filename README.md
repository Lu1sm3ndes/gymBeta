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

Enable anonymous sign-ins in Supabase Authentication, then run
[`supabase/migrations/20261207000000_secure_app_sync.sql`](./supabase/migrations/20261207000000_secure_app_sync.sql)
against the project. The migration creates the `app_state` table, enables
per-user row-level security, and creates the public `app-media` bucket with
user-scoped upload policies. Anonymous sessions are isolated per browser
installation. Public media URLs can be viewed by anyone who has the URL.

## AI Meal Estimation

Set `GEMINI_API_KEY` as a server-side environment variable in the Vercel project
settings to enable meal descriptions in the nutrition view. The key is used by
`api/parse-meal.ts`; do not expose it through a `VITE_` variable.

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
