# 002 — Profile-Scoped Application Data

## Summary

Implemented authenticated `profile_slug` scoping for local application data,
Supabase app-state sync, and new media uploads. Added a forward-only migration
that assigns existing cloud app-state rows to `luis`, preserves the existing
sync-key/module payload format, and links the existing synthetic Auth user when
it is already provisioned. The implementation and static verification are
complete, but task status remains in progress until the new Supabase RPC and
policies are verified against a safe runtime.

## Upstream Artifacts Consumed

- `.github/modernize/private-profiles-meal-suggestions/plan.md` — stack, `luis`
  migration requirement, and constraints to preserve migrations and sync.
- `.github/modernize/private-profiles-meal-suggestions/.metadata/tasks.json#002-profile-data-isolation`
  — task requirements and dependency on task 001.
- `.github/modernize/rearchitecture/artifacts/001-private-profile-auth.md` —
  existing auth identity mapping and shared Supabase client/session behavior.

## Evidence Mapping

- `tasks.json#002-profile-data-isolation.requirements` → `src/lib/profileData.ts`
  and profile-aware store loading → local state is namespaced by authenticated
  slug; legacy unscoped local state is copied only into `luis`'s namespace.
- `plan.md#Constraints and Context` → `supabase/migrations/add_profiles.sql`
  and `src/lib/offlineSync.ts` → cloud rows are keyed by both profile slug and
  prior sync module key; pre-existing rows are assigned to `luis`; old migration
  files remain untouched.
- `001-private-profile-auth.md#Summary` → `src/lib/auth.ts` derives the data
  scope from the authenticated synthetic email, keeping the task-001 login UI
  and existing Supabase session handling unchanged.

## Deliverables

- [Batch implementation report](./002-profile-data-isolation-backend-batch-report.yaml)
- [Implementation checkpoint](./checkpoints/tasks-to-impl.yaml)

## Test Results

- `npm run type-check` — passed.
- `npm run build` — passed.
- `git diff --check` — passed.
- Parsed the batch report and checkpoint YAML with PyYAML — passed.
- Passed: 4; Failed: 0; Skipped: 2.
- Skipped: `npm test` is not defined in `package.json`; the task breakdown
  explicitly requests no new unit tests.
- Skipped: Supabase migration/RPC runtime verification. Availability checks
  found no Supabase CLI, `psql`, `supabase/config.toml`, `VITE_SUPABASE_URL`, or
  `VITE_SUPABASE_ANON_KEY` in the environment. No live database was modified.

## Limitations and Follow-up

- Do not mark task 002 complete or unblock task 003 until
  `supabase/migrations/add_profiles.sql` is applied and the authenticated
  `upsert_app_state_if_newer` and storage policies are exercised against a safe
  Supabase test project.
- If the `luis` synthetic Auth user does not exist when the migration runs,
  profile provisioning must associate that Auth user ID with the `luis` row.
- The existing media bucket remains public to preserve previously stored photo
  URLs; access to a known public media URL is unchanged.
