import { createClient } from '@supabase/supabase-js'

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

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null

let anonymousUserPromise: Promise<string> | null = null

export function getAnonymousUserId(): Promise<string> {
  if (!supabase) {
    return Promise.reject(new Error('Supabase is not configured.'))
  }

  if (!anonymousUserPromise) {
    anonymousUserPromise = (async () => {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) throw sessionError
      if (sessionData.session?.user.id) return sessionData.session.user.id

      const { data, error } = await supabase.auth.signInAnonymously()
      if (error) throw error
      if (!data.user) throw new Error('Supabase did not return an anonymous user.')
      return data.user.id
    })().catch((error: unknown) => {
      anonymousUserPromise = null
      throw error
    })
  }

  return anonymousUserPromise
}
