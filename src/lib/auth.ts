import { computed, ref } from 'vue'
import type { Session } from '@supabase/supabase-js'
import { setProfileSyncKey, supabase } from './supabase'

const PROFILE_EMAIL_DOMAIN = 'profiles.gym-macro-tracker.invalid'
const PROFILE_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/
const PROFILE_SESSION_STORAGE_KEY = 'gym-macro-tracker:private-profile'

export interface ProfileSession {
  slug: string
  displayName: string
  role: 'admin' | 'user'
  dailyGoals: {
    calories: number
    protein: number
    carbs: number
    fat: number
  }
  notes: string
  accessCode: string
}

export const authSession = ref<Session | null>(null)
export const authUser = computed(() => authSession.value?.user ?? null)
export const profileSession = ref<ProfileSession | null>(loadProfileSession())
export const currentProfileSlug = computed(
  () =>
    getSlugFromEmail(authUser.value?.email) ??
    (authInitialized.value ? profileSession.value?.slug ?? null : null),
)
export const authInitialized = ref(false)

let initialization: Promise<void> | null = null
let onlineRevalidationRegistered = false

class ProfileValidationUnavailableError extends Error {
  constructor() {
    super('A validação do perfil está temporariamente indisponível.')
    this.name = 'ProfileValidationUnavailableError'
  }
}

export class InvalidLoginNameError extends Error {
  constructor() {
    super('O nome deve ter entre 3 e 64 caracteres, usando letras, números ou hífen.')
    this.name = 'InvalidLoginNameError'
  }
}

function getSlugFromEmail(email: string | undefined): string | null {
  const normalizedEmail = email?.toLocaleLowerCase('en-US')
  const suffix = `@${PROFILE_EMAIL_DOMAIN}`
  if (!normalizedEmail?.endsWith(suffix)) return null

  const slug = normalizedEmail.slice(0, -suffix.length)
  return PROFILE_SLUG_PATTERN.test(slug) ? slug : null
}

function normalizeProfileSlug(name: string): string {
  return name
    .trim()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('en-US')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function getAuthEmailForName(name: string): string {
  const slug = normalizeProfileSlug(name)
  if (!PROFILE_SLUG_PATTERN.test(slug)) throw new InvalidLoginNameError()
  return `${slug}@${PROFILE_EMAIL_DOMAIN}`
}

function getAuthEmailForSlug(slug: string): string {
  if (!PROFILE_SLUG_PATTERN.test(slug)) throw new InvalidLoginNameError()
  return `${slug}@${PROFILE_EMAIL_DOMAIN}`
}

function parseProfileSession(value: unknown): ProfileSession | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const goals = record.daily_goals
  if (
    typeof record.profile_slug !== 'string' ||
    !PROFILE_SLUG_PATTERN.test(record.profile_slug) ||
    typeof record.display_name !== 'string' ||
    !record.display_name.trim() ||
    (record.role !== 'admin' && record.role !== 'user') ||
    typeof record.notes !== 'string' ||
    !goals ||
    typeof goals !== 'object' ||
    Array.isArray(goals) ||
    typeof record.accessCode !== 'string' ||
    !record.accessCode
  ) {
    return null
  }

  const dailyGoals = goals as Record<string, unknown>
  const goalKeys = ['calories', 'protein', 'carbs', 'fat'] as const
  if (
    !goalKeys.every(
      (key) =>
        typeof dailyGoals[key] === 'number' &&
        Number.isFinite(dailyGoals[key]) &&
        dailyGoals[key] >= 0,
    )
  ) {
    return null
  }

  return {
    slug: record.profile_slug,
    displayName: record.display_name,
    role: record.role,
    dailyGoals: {
      calories: dailyGoals.calories as number,
      protein: dailyGoals.protein as number,
      carbs: dailyGoals.carbs as number,
      fat: dailyGoals.fat as number,
    },
    notes: record.notes,
    accessCode: record.accessCode,
  }
}

function loadProfileSession(): ProfileSession | null {
  if (typeof window === 'undefined') return null
  try {
    const stored = window.localStorage.getItem(PROFILE_SESSION_STORAGE_KEY)
    if (!stored) return null
    const parsed: unknown = JSON.parse(stored)
    const session = parseProfileSession(parsed)
    if (!session) {
      window.localStorage.removeItem(PROFILE_SESSION_STORAGE_KEY)
      return null
    }
    return session
  } catch (error) {
    console.error('Unable to restore the private profile session.', error)
    return null
  }
}

function saveProfileSession(session: ProfileSession): void {
  if (typeof window === 'undefined') throw new Error('A sessão só pode ser guardada no navegador.')
  try {
    window.localStorage.setItem(PROFILE_SESSION_STORAGE_KEY, JSON.stringify(session))
    profileSession.value = session
  } catch (error) {
    console.error('Unable to save the private profile session.', error)
    throw new Error('Não foi possível guardar a sessão neste dispositivo.')
  }
}

function profileFromApi(value: unknown, accessCode: string): ProfileSession | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  return parseProfileSession({ ...record, accessCode })
}

async function restoreProfileFromApi(session: Session): Promise<void> {
  const response = await fetch('/api/profile?action=auth', {
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: 'no-store',
  })
  const result: unknown = await response.json()
  if (!response.ok) {
    if (response.status >= 500) throw new ProfileValidationUnavailableError()
    throw new Error('Não foi possível validar a conta atual.')
  }
  if (
    typeof result !== 'object' ||
    result === null ||
    !('profile' in result) ||
    !('accessCode' in result) ||
    typeof result.accessCode !== 'string'
  ) {
    throw new Error('O servidor devolveu dados de perfil inválidos.')
  }
  const profile = profileFromApi(result.profile, result.accessCode)
  if (!profile) throw new Error('O servidor devolveu dados de perfil inválidos.')
  if (getSlugFromEmail(session.user.email) !== profile.slug) {
    throw new Error('A conta autenticada não corresponde ao perfil indicado pelo servidor.')
  }
  saveProfileSession(profile)
}

function isTemporaryValidationFailure(error: unknown): boolean {
  return (
    (typeof navigator !== 'undefined' && !navigator.onLine) ||
    error instanceof TypeError ||
    error instanceof ProfileValidationUnavailableError
  )
}

function registerOnlineRevalidation(): void {
  if (typeof window === 'undefined' || onlineRevalidationRegistered) return
  onlineRevalidationRegistered = true
  window.addEventListener('online', () => {
    void (async () => {
      if (!supabase) return
      if (!authSession.value) {
        const { data, error } = await supabase.auth.getSession()
        if (error) throw error
        authSession.value = data.session
        setProfileSyncKey(getSlugFromEmail(data.session?.user.email ?? undefined) ?? '')
        if (!data.session && profileSession.value) {
          profileSession.value = null
          window.localStorage.removeItem(PROFILE_SESSION_STORAGE_KEY)
        }
      }
      if (authSession.value) await refreshProfileSession()
    })().catch((error: unknown) => {
      console.error('Unable to revalidate the cached profile session.', error)
    })
  })
}

export async function refreshProfileSession(): Promise<void> {
  const session = authSession.value
  if (!session) throw new Error('A sessão expirou. Inicia sessão novamente.')
  await restoreProfileFromApi(session)
}

export function initializeAuth(): Promise<void> {
  if (initialization) return initialization

  initialization = (async () => {
    setProfileSyncKey(profileSession.value?.slug ?? '')
    if (!supabase) {
      authSession.value = null
      profileSession.value = null
      return
    }

    supabase.auth.onAuthStateChange((_event, session) => {
      authSession.value = session
      setProfileSyncKey(getSlugFromEmail(session?.user.email ?? undefined) ?? '')
      if (!session) {
        profileSession.value = null
        window.localStorage.removeItem(PROFILE_SESSION_STORAGE_KEY)
      }
    })

    registerOnlineRevalidation()
    const { data: sessionData, error } = await supabase.auth.getSession()
    if (error) throw error
    authSession.value = sessionData.session
    setProfileSyncKey(getSlugFromEmail(sessionData.session?.user.email ?? undefined) ?? '')
    if (!sessionData.session && navigator.onLine && profileSession.value) {
      profileSession.value = null
      window.localStorage.removeItem(PROFILE_SESSION_STORAGE_KEY)
    }
    if (sessionData.session) {
      const sessionSlug = getSlugFromEmail(sessionData.session.user.email)
      try {
        await restoreProfileFromApi(sessionData.session)
      } catch (error) {
        if (
          !isTemporaryValidationFailure(error) ||
          profileSession.value?.slug !== sessionSlug
        ) {
          throw error
        }
        console.warn('Using the cached profile session until the connection is restored.', error)
      }
    }
  })()
    .catch((error: unknown) => {
      console.error('Unable to initialize authentication.', error)
      if (!isTemporaryValidationFailure(error)) {
        authSession.value = null
        profileSession.value = null
        setProfileSyncKey('')
      }
    })
    .finally(() => {
      authInitialized.value = true
    })

  return initialization
}

export async function signInWithName(name: string, password: string): Promise<void> {
  if (!supabase) throw new Error('A autenticação não está configurada neste ambiente.')

  const response = await fetch('/api/profile?action=auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, accessCode: password }),
  })
  let result: unknown
  try {
    result = await response.json()
  } catch (error) {
    throw new Error('O servidor devolveu uma resposta inválida.', { cause: error })
  }

  if (!response.ok) {
    const message =
      typeof result === 'object' &&
      result !== null &&
      'error' in result &&
      typeof result.error === 'string'
        ? result.error
        : 'Não foi possível validar a conta.'
    throw new Error(message)
  }

  if (
    typeof result !== 'object' ||
    result === null ||
    !('profile' in result) ||
    !('accessCode' in result) ||
    typeof result.accessCode !== 'string'
  ) {
    throw new Error('O servidor devolveu dados de perfil inválidos.')
  }

  const profile = profileFromApi(result.profile, result.accessCode)
  if (!profile) throw new Error('O servidor devolveu dados de perfil inválidos.')

  const { data, error } = await supabase.auth.signInWithPassword({
    email: getAuthEmailForSlug(profile.slug),
    password,
  })
  if (error) throw error
  authSession.value = data.session
  setProfileSyncKey(profile.slug)

  try {
    saveProfileSession(profile)
  } catch (error) {
    await supabase.auth.signOut({ scope: 'local' })
    authSession.value = null
    setProfileSyncKey('')
    throw error
  }
}

export async function signOutCurrentSession(): Promise<void> {
  try {
    if (supabase) {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) {
        console.warn('The local session ended, but server-side token revocation failed.', error)
      }
    }
  } finally {
    authSession.value = null
    setProfileSyncKey('')
    profileSession.value = null
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(PROFILE_SESSION_STORAGE_KEY)
    }
  }
}
