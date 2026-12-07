import { currentProfileSlug } from './auth'

const LEGACY_PROFILE_SLUG = 'luis'

/**
 * Returns a browser storage key scoped to the signed-in profile. The original
 * unscoped keys are copied once to luis's namespace to preserve its existing
 * data without making it visible to newly created profiles.
 */
export function getProfileStorageKey(
  baseKey: string,
  profileSlug = currentProfileSlug.value,
): string | null {
  if (!profileSlug) return null

  const scopedKey = `${baseKey}:profile:${profileSlug}`
  if (typeof window === 'undefined' || profileSlug !== LEGACY_PROFILE_SLUG) return scopedKey

  const migrationKey = `${baseKey}:profile-migrated:${LEGACY_PROFILE_SLUG}`
  try {
    if (window.localStorage.getItem(migrationKey) === '1') return scopedKey
    if (window.localStorage.getItem(scopedKey) === null) {
      const legacyValue = window.localStorage.getItem(baseKey)
      if (legacyValue !== null) window.localStorage.setItem(scopedKey, legacyValue)

      const legacyTimestamp = window.localStorage.getItem(`${baseKey}:updated_at`)
      if (legacyTimestamp !== null) {
        window.localStorage.setItem(`${scopedKey}:updated_at`, legacyTimestamp)
      }
    }
    window.localStorage.setItem(migrationKey, '1')
  } catch (error) {
    console.error(`Unable to migrate local ${profileSlug} data for ${baseKey}.`, error)
  }

  return scopedKey
}
