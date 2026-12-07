# Supabase Name Auth Mapping

Supabase password auth takes an email or phone, so a name-only login needs a deterministic server-provisioned identity mapping.

## What Happened

In Gym & Macro Tracker task `001-private-profile-auth`, the UI requires a profile name rather than an email, while Supabase `signInWithPassword` accepts email/password or phone/password. The frontend maps an NFKD-normalized, accent-stripped, lowercase, hyphenated slug to `<slug>@profiles.gym-macro-tracker.invalid`. Supabase sessions persist in browser storage, and logout explicitly uses local scope.

## Takeaway

Keep the name-to-email mapping identical in client login and server-side account provisioning. Create/confirm Auth users with that synthetic email and set `user_metadata.name`; do not expose a profile list or access code to the client. Treat profile data isolation and API authorization as separate work.

## History

- 2026-12-07 (`Gym & Macro Tracker/001-private-profile-auth`): initial
