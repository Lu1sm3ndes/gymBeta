# Profile-Scoped Sync

Profile ownership must be an explicit scope independent of the existing device sync key.

## What Happened

In Gym & Macro Tracker task `002-profile-data-isolation`, the existing sync key was user-editable and prefixed cloud `module_key`; it could not safely identify an authenticated account. The implementation retained that key for sync compatibility while adding `profile_slug` to cloud ownership and browser storage namespaces. Account changes also require rehydrating Pinia stores, not merely changing their storage key. New media paths include the profile slug while legacy public URLs remain intact.

## Takeaway

Use the authenticated synthetic email identity as the client-side profile slug, but enforce ownership server-side through a private profile-to-Auth-user mapping. Scope both local keys and cloud rows; preserve legacy single-profile rows by explicitly assigning them to `luis`. Re-verify Supabase RPC/RLS/storage behavior against a safe project before deploying.

## History
- 2026-12-07 (`Gym & Macro Tracker/002-profile-data-isolation`): initial
