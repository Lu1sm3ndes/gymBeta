import {
  createServiceClient,
  isProfileSlug,
  isValidProfileSessionToken,
  verifyAccessCode,
  type PrivateProfile,
} from './profileSecurity.js'

interface ApiRequest {
  body?: unknown
}

interface AiAccessResult {
  profile: PrivateProfile
  service: ReturnType<typeof createServiceClient>
}

export type DailyAiQuotaStatus = 'allowed' | 'limited' | 'unavailable'

export async function authorizeAiRequest(
  req: ApiRequest,
): Promise<
  | { ok: true; value: AiAccessResult }
  | { ok: false; status: number; error: string }
> {
  if (
    typeof req.body !== 'object' ||
    req.body === null ||
    Array.isArray(req.body) ||
    !('profileSlug' in req.body) ||
    !('accessCode' in req.body) ||
    typeof req.body.profileSlug !== 'string' ||
    typeof req.body.accessCode !== 'string' ||
    !isProfileSlug(req.body.profileSlug) ||
    !req.body.accessCode
  ) {
    return { ok: false, status: 401, error: 'É necessária uma sessão de perfil válida.' }
  }

  let service: ReturnType<typeof createServiceClient>
  try {
    service = createServiceClient()
  } catch (error) {
    console.error('Profile authentication is not configured for AI requests.', error)
    return { ok: false, status: 503, error: 'A autenticação não está configurada no servidor.' }
  }

  try {
    const { data, error } = await service.client
      .from('profiles')
      .select('profile_slug, display_name, role, access_code, daily_goals, notes')
      .eq('profile_slug', req.body.profileSlug)
      .maybeSingle()
    if (error) throw error

    const profile = data as PrivateProfile | null
    if (!profile || !profile.access_code) {
      return { ok: false, status: 401, error: 'A sessão de perfil não é válida.' }
    }

    const authorized =
      isValidProfileSessionToken(req.body.accessCode, profile, service.serviceRoleKey) ||
      verifyAccessCode(req.body.accessCode, profile.access_code)
    if (!authorized) {
      return { ok: false, status: 401, error: 'A sessão de perfil não é válida.' }
    }

    return { ok: true, value: { profile, service } }
  } catch (error) {
    console.error('Unable to verify an AI profile session.', error)
    return { ok: false, status: 503, error: 'Não foi possível validar a conta neste momento.' }
  }
}

export async function consumeDailyAiQuota(
  service: ReturnType<typeof createServiceClient>,
  profileSlug: string,
  endpoint: string,
  dailyLimit: number,
): Promise<'allowed' | 'limited' | 'unavailable'> {
  try {
    const { data, error } = await service.client.rpc('consume_profile_ai_quota', {
      p_profile_slug: profileSlug,
      p_endpoint: endpoint,
      p_daily_limit: dailyLimit,
    })
    if (error) throw error
    return data === null || data === false ? 'limited' : 'allowed'
  } catch (error) {
    console.error(`Unable to reserve the ${endpoint} AI quota.`, error)
    return 'unavailable'
  }
}

export async function checkDailyAiQuota(
  service: ReturnType<typeof createServiceClient>,
  profileSlug: string,
  endpoint: string,
  dailyLimit: number,
): Promise<DailyAiQuotaStatus> {
  try {
    const { data, error } = await service.client.rpc('check_profile_ai_quota', {
      p_profile_slug: profileSlug,
      p_endpoint: endpoint,
      p_daily_limit: dailyLimit,
    })
    if (error) throw error
    if (data === true) return 'allowed'
    if (data === false) return 'limited'
    throw new Error('The AI quota check returned an invalid response.')
  } catch (error) {
    console.error(`Unable to check the ${endpoint} AI quota.`, error)
    return 'unavailable'
  }
}
