import type { User } from '@supabase/supabase-js'
import {
  createProfileSessionToken,
  createServiceClient,
  hashAccessCode,
  isProfileSlug,
  normalizeProfileSlug,
  PROFILE_EMAIL_DOMAIN,
  verifyAccessCode,
  type PrivateProfile,
} from '../profileSecurity.js'

interface ApiRequest {
  method?: string
  headers?: {
    authorization?: string | string[]
  }
  body?: unknown
}

interface ApiResponse {
  status(code: number): ApiResponse
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseBearerToken(req: ApiRequest): string | null {
  const authorization = req.headers?.authorization
  if (typeof authorization !== 'string') return null
  return /^Bearer\s+([^\s]+)$/i.exec(authorization)?.[1] ?? null
}

function publicProfile(profile: PrivateProfile, serviceRoleKey: string) {
  return {
    profile: {
      profile_slug: profile.profile_slug,
      display_name: profile.display_name,
      role: profile.role,
      daily_goals: profile.daily_goals,
      notes: profile.notes,
    },
    accessCode: createProfileSessionToken(profile, serviceRoleKey),
  }
}

function sendError(res: ApiResponse, status: number, error: string): void {
  res.status(status).json({ error })
}

async function synchronizeAuthAccount(
  client: ReturnType<typeof createServiceClient>['client'],
  profile: PrivateProfile,
  password: string,
): Promise<void> {
  let userId = profile.auth_user_id ?? null
  if (!userId) {
    const created = await client.auth.admin.createUser({
      email: `${profile.profile_slug}@${PROFILE_EMAIL_DOMAIN}`,
      password,
      email_confirm: true,
      user_metadata: { name: profile.display_name },
    })
    if (created.error) {
      if (created.error.code !== 'email_exists' && created.error.code !== 'user_already_exists') {
        throw created.error
      }
      const users = await client.auth.admin.listUsers({ page: 1, perPage: 1000 })
      if (users.error) throw users.error
      const existing = users.data.users.find(
        (user: User) =>
          user.email?.toLocaleLowerCase('en-US') ===
          `${profile.profile_slug}@${PROFILE_EMAIL_DOMAIN}`,
      )
      if (!existing) throw created.error
      userId = existing.id
    } else {
      if (!created.data.user) throw new Error('Supabase Auth did not return the profile user.')
      userId = created.data.user.id
    }

    const { error } = await client
      .from('profiles')
      .update({ auth_user_id: userId })
      .eq('profile_slug', profile.profile_slug)
    if (error) throw error
  }

  const { error } = await client.auth.admin.updateUserById(userId, {
    password,
    user_metadata: { name: profile.display_name },
  })
  if (error) throw error
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Authorization')

  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST')
    sendError(res, 405, 'Método não permitido.')
    return
  }

  try {
    const { client, serviceRoleKey } = createServiceClient()
    let profile: PrivateProfile | null = null
    let suppliedCode = ''

    if (req.method === 'POST') {
      if (
        !isRecord(req.body) ||
        typeof req.body.name !== 'string' ||
        typeof req.body.accessCode !== 'string'
      ) {
        sendError(res, 400, 'Indica o nome e a palavra-passe.')
        return
      }

      const name = req.body.name.trim()
      suppliedCode = req.body.accessCode
      if (!name || name.length > 64 || suppliedCode.length < 8 || suppliedCode.length > 128) {
        sendError(res, 400, 'O nome ou a palavra-passe não são válidos.')
        return
      }

      const slug = normalizeProfileSlug(name)
      if (!isProfileSlug(slug)) {
        sendError(res, 400, 'O nome deve conter entre 3 e 64 caracteres válidos.')
        return
      }

      const bySlug = await client
        .from('profiles')
        .select('profile_slug, display_name, role, access_code, daily_goals, notes, auth_user_id')
        .eq('profile_slug', slug)
        .maybeSingle()
      if (bySlug.error) throw bySlug.error
      profile = bySlug.data as PrivateProfile | null

      if (!profile) {
        const byName = await client
          .from('profiles')
          .select('profile_slug, display_name, role, access_code, daily_goals, notes, auth_user_id')
          .ilike('display_name', name)
          .limit(2)
        if (byName.error) throw byName.error
        const match = (byName.data ?? []).filter(
          (item) =>
            typeof item.display_name === 'string' &&
            item.display_name.toLocaleLowerCase('pt-PT') === name.toLocaleLowerCase('pt-PT'),
        )
        if (match.length === 1) profile = match[0] as PrivateProfile
      }

      if (profile && profile.profile_slug === 'luis' && !profile.access_code) {
        const initialAdminCode = process.env.INITIAL_ADMIN_ACCESS_CODE?.trim()
        if (initialAdminCode && verifyAccessCode(suppliedCode, initialAdminCode)) {
          const accessCode = hashAccessCode(suppliedCode)
          const { error } = await client
            .from('profiles')
            .update({ access_code: accessCode, role: 'admin' })
            .eq('profile_slug', 'luis')
          if (error) throw error
          profile = { ...profile, access_code: accessCode, role: 'admin' }
        }
      }

      if (!profile || !profile.access_code || !verifyAccessCode(suppliedCode, profile.access_code)) {
        sendError(res, 401, 'Nome ou palavra-passe incorretos.')
        return
      }
    } else {
      const token = parseBearerToken(req)
      if (!token) {
        sendError(res, 401, 'É necessária uma sessão autenticada.')
        return
      }

      const { data, error } = await client.auth.getUser(token)
      if (error || !data.user) {
        sendError(res, 401, 'A sessão não é válida.')
        return
      }
      const user: User = data.user
      const result = await client
        .from('profiles')
        .select('profile_slug, display_name, role, access_code, daily_goals, notes, auth_user_id')
        .eq('auth_user_id', user.id)
        .maybeSingle()
      if (result.error) throw result.error
      profile = result.data as PrivateProfile | null
      if (!profile) {
        sendError(res, 403, 'A conta não está associada a um perfil.')
        return
      }
      suppliedCode = profile.access_code
    }

    if (!profile || !profile.access_code || !isProfileSlug(profile.profile_slug)) {
      sendError(res, 401, 'O perfil não tem credenciais válidas.')
      return
    }
    if (profile.role !== 'admin' && profile.role !== 'user') {
      sendError(res, 403, 'O papel do perfil não é válido.')
      return
    }

    if (req.method === 'POST') {
      if (!profile.access_code.startsWith('scrypt$')) {
        const accessCode = hashAccessCode(suppliedCode)
        const { error } = await client
          .from('profiles')
          .update({ access_code: accessCode })
          .eq('profile_slug', profile.profile_slug)
        if (error) throw error
        profile = { ...profile, access_code: accessCode }
      }
      await synchronizeAuthAccount(client, profile, suppliedCode)
    }

    res.status(200).json(publicProfile(profile, serviceRoleKey))
  } catch (error) {
    console.error('Unable to authenticate a private profile.', error)
    sendError(res, 503, 'Não foi possível validar a conta neste momento.')
  }
}
