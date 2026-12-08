import { ref } from 'vue'
import { createClient } from '@supabase/supabase-js'

const SYNC_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/

export const profileSyncKey = ref('')

export function setProfileSyncKey(value: string): void {
  const syncKey = value.trim().toLocaleLowerCase('en-US')
  if (syncKey && !SYNC_KEY_PATTERN.test(syncKey)) {
    throw new Error('A identidade da conta não é válida para sincronização.')
  }
  profileSyncKey.value = syncKey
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
  if (!profileSyncKey.value) return fetch(request)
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
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null
