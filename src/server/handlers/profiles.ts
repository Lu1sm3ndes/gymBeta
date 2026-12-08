import { createClient } from '@supabase/supabase-js'
import {
  createOwnPasswordHandler,
  createProfileManagementHandler,
  ProfileConflictError,
  ProfileServiceUnavailableError,
} from '../profileManagement.js'
import type { ProfileManagementStore } from '../profileManagement.js'
import {
  hashAccessCode,
  PROFILE_EMAIL_DOMAIN,
  verifyAccessCode,
} from '../profileSecurity.js'

function createProfileStore(): ProfileManagementStore {
  const supabaseUrl = process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!supabaseUrl || !serviceRoleKey) throw new ProfileServiceUnavailableError()

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  })

  return {
    async authenticate(accessToken) {
      const { data, error } = await supabase.auth.getUser(accessToken)
      if (error || !data.user) return null
      return { id: data.user.id }
    },

    async findProfileByAuthUserId(userId) {
      const { data, error } = await supabase
        .from('profiles')
        .select('profile_slug, role')
        .eq('auth_user_id', userId)
        .maybeSingle()
      if (error) throw error
      return data ? { profile_slug: data.profile_slug, role: data.role } : null
    },

    async findProfileCredentialsByAuthUserId(userId) {
      const { data, error } = await supabase
        .from('profiles')
        .select('profile_slug, access_code')
        .eq('auth_user_id', userId)
        .maybeSingle()
      if (error) throw error
      return data ? { profile_slug: data.profile_slug, access_code: data.access_code } : null
    },

    async listProfiles() {
      const { data, error } = await supabase
        .from('profiles')
        .select('profile_slug, display_name, role, daily_goals, notes, created_at')
        .order('profile_slug', { ascending: true })
      if (error) throw error

      const { data: settingsRows, error: settingsError } = await supabase
        .from('app_state')
        .select('profile_slug, data, updated_at')
        .like('module_key', '%:settings')
        .order('updated_at', { ascending: false })
      if (settingsError) {
        console.error('Unable to load optional settings while listing profiles.', settingsError)
      }

      const currentSettings = new Map<string, { daily_goals?: unknown; notes?: unknown }>()
      for (const row of settingsRows ?? []) {
        if (currentSettings.has(row.profile_slug)) continue
        const state = row.data
        if (typeof state === 'object' && state !== null && !Array.isArray(state)) {
          currentSettings.set(row.profile_slug, {
            daily_goals: 'dailyGoals' in state ? state.dailyGoals : undefined,
            notes: 'coachNotes' in state ? state.coachNotes : undefined,
          })
        }
      }

      return (data ?? []).map((profile) => ({
        profile_slug: profile.profile_slug,
        display_name: profile.display_name,
        role: profile.role,
        daily_goals: currentSettings.get(profile.profile_slug)?.daily_goals ?? profile.daily_goals,
        notes: currentSettings.get(profile.profile_slug)?.notes ?? profile.notes,
        created_at: profile.created_at,
      }))
    },

    async createProfile(slug, name, password, dailyGoals) {
      const { data, error } = await supabase.auth.admin.createUser({
        email: `${slug}@${PROFILE_EMAIL_DOMAIN}`,
        password,
        email_confirm: true,
        user_metadata: { name },
      })

      if (error) {
        if (error.code === 'email_exists' || error.code === 'user_already_exists') {
          throw new ProfileConflictError()
        }
        throw error
      }
      if (!data.user) throw new Error('Supabase Auth did not return the created user.')

      const { error: profileError } = await supabase.from('profiles').insert({
        slug,
        profile_slug: slug,
        display_name: name,
        role: 'user',
        access_code: hashAccessCode(password),
        daily_goals: dailyGoals,
        target_kcal: dailyGoals.calories,
        notes: '',
        auth_user_id: data.user.id,
      })

      if (profileError) {
        await supabase.auth.admin.deleteUser(data.user.id)
        if (profileError.code === '23505') throw new ProfileConflictError()
        throw profileError
      }
    },

    async findAuthUserIdBySlug(slug) {
      const { data, error } = await supabase
        .from('profiles')
        .select('auth_user_id')
        .eq('profile_slug', slug)
        .maybeSingle()
      if (error) throw error
      return data?.auth_user_id ?? null
    },

    async changePassword(slug, userId, password) {
      const { error: passwordError } = await supabase.auth.admin.updateUserById(userId, {
        password,
      })
      if (passwordError) throw passwordError

      const { error: profileError } = await supabase
        .from('profiles')
        .update({ access_code: hashAccessCode(password) })
        .eq('profile_slug', slug)
      if (profileError) throw profileError
    },

    async deleteUser(userId) {
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('profile_slug')
        .eq('auth_user_id', userId)
        .maybeSingle()
      if (profileError) throw profileError
      if (!profile) throw new Error('The profile does not exist.')

      async function removeProfileMedia(prefix: string): Promise<void> {
        const limit = 1000
        while (true) {
          const { data, error } = await supabase.storage
            .from('app-media')
            .list(prefix, { limit, offset: 0 })
          if (error) throw error
          if (!data?.length) return

          const files: string[] = []
          const folders: string[] = []
          for (const item of data) {
            const path = `${prefix}/${item.name}`
            if (item.id === null) folders.push(path)
            else files.push(path)
          }

          if (files.length) {
            const { error: removeError } = await supabase.storage.from('app-media').remove(files)
            if (removeError) throw removeError
          }
          await Promise.all(folders.map(removeProfileMedia))
        }
      }

      await removeProfileMedia(profile.profile_slug)
      const { error } = await supabase.auth.admin.deleteUser(userId)
      if (error) throw error
    },
  }
}

const handler = createProfileManagementHandler(createProfileStore)
export const ownPasswordHandler = createOwnPasswordHandler(createProfileStore, verifyAccessCode)

export default handler
