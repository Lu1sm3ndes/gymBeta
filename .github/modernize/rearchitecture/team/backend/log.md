## [002-profile-data-isolation] Profile-scoped app state and sync migration
- Codebase/domain discoveries: persistent profile data is stored in five Pinia localStorage stores plus the dashboard's Coach analysis cache; cloud sync uses a user-editable sync key as its module-key prefix and public media URLs.
- Wrong assumptions and corrections: the sync key cannot represent a profile identity; kept it for device sync compatibility and added profile_slug as an independent ownership scope.
- Debugging dead-ends and what actually worked: build commands must run from `C:\Projetos\m\m`, not the tool's parent working directory.
- Techniques/patterns worth reusing for future tasks: derive scope from the authenticated synthetic email, namespace all local data, and rehydrate stores on account changes so Pinia memory cannot cross profiles.
- Learnings consumed: [frontend/supabase-name-auth-mapping]
