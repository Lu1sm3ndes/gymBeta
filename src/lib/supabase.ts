import { ref } from 'vue'
import { createClient } from '@supabase/supabase-js'

const SYNC_KEY_STORAGE = 'gym-macro-tracker:sync-key'
const SYNC_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/

function createSyncKey(): string {
  const bytes = new Uint8Array(4)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes)
  } else {
    bytes.forEach((_, index) => {
      bytes[index] = Math.floor(Math.random() * 256)
    })
  }
  const suffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `perfil-${suffix}`
}

function loadSyncKey(): string {
  if (typeof window === 'undefined') return createSyncKey()

  try {
    const stored = window.localStorage.getItem(SYNC_KEY_STORAGE)
    if (stored && SYNC_KEY_PATTERN.test(stored)) return stored
    const generated = createSyncKey()
    window.localStorage.setItem(SYNC_KEY_STORAGE, generated)
    return generated
  } catch (error) {
    console.error('Unable to load the profile sync key.', error)
    return createSyncKey()
  }
}

export const profileSyncKey = ref(loadSyncKey())

export function setProfileSyncKey(value: string): void {
  const syncKey = value.trim().toLocaleLowerCase('en-US')
  if (!SYNC_KEY_PATTERN.test(syncKey)) {
    throw new Error('A chave deve ter 3 a 64 caracteres: letras minúsculas, números e hífen.')
  }
  if (typeof window === 'undefined') throw new Error('A chave só pode ser guardada no navegador.')

  try {
    window.localStorage.setItem(SYNC_KEY_STORAGE, syncKey)
    profileSyncKey.value = syncKey
  } catch (error) {
    console.error('Unable to save the profile sync key.', error)
    throw new Error('Não foi possível guardar a chave neste dispositivo.')
  }
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

function isValidSupabaseUrl(value: string | undefined): value is string {
  if (!value) return false

  try {
    const url = new URL(value)
    return (
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) &&
      url.hostname.length > 0
    )
  } catch {
    return false
  }
}

export const isSupabaseConfigured = Boolean(isValidSupabaseUrl(supabaseUrl) && supabaseAnonKey)

if ((supabaseUrl || supabaseAnonKey) && !isSupabaseConfigured) {
  console.error('Supabase configuration is incomplete or VITE_SUPABASE_URL is invalid.')
}

async function fetchWithSyncKey(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init)
  const existingPrefer = request.headers.get('Prefer')
  const syncPreference = `sync-key=${profileSyncKey.value}`
  request.headers.set(
    'Prefer',
    existingPrefer ? `${existingPrefer},${syncPreference}` : syncPreference,
  )
  return fetch(request)
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      global: { fetch: fetchWithSyncKey },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    })
  : null
