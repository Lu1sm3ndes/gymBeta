## [001-private-profile-auth] Added Supabase-backed private login and local account controls
- Codebase/domain discoveries: The Vue app shares one Supabase client with a custom sync-key `Prefer` header; Supabase Auth can persist its own browser session without replacing that wrapper.
- Wrong assumptions and corrections: The repository has no usable `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`, no auth account to test, and no `npm test` script; the prescribed rearchitecture context directory was also absent.
- Debugging dead-ends and what actually worked: Browser smoke tooling could not launch because Chromium was not installed; `npm run type-check`, `npm run build`, and a local Vite HTTP 200 probe succeeded.
- Techniques/patterns worth reusing: Normalize the private login name into a stable profile slug before passing a synthetic email to `signInWithPassword`; explicitly use local sign-out so switching accounts does not sign out other devices.
- Learnings consumed: [none]
