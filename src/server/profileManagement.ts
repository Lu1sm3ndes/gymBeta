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

interface ProfileSummary {
  profile_slug: string
  display_name: string
  role: 'admin' | 'user'
  daily_goals: {
    calories: number
    protein: number
    carbs: number
    fat: number
  }
  notes: string
  created_at: string
}

export interface ProfileManagementStore {
  authenticate(accessToken: string): Promise<{ id: string } | null>
  findProfileByAuthUserId(userId: string): Promise<{ profile_slug: string; role: string } | null>
  findProfileCredentialsByAuthUserId(
    userId: string,
  ): Promise<{ profile_slug: string; access_code: string } | null>
  listProfiles(): Promise<ProfileSummary[]>
  createProfile(
    slug: string,
    name: string,
    password: string,
    dailyGoals: ProfileSummary['daily_goals'],
  ): Promise<void>
  findAuthUserIdBySlug(slug: string): Promise<string | null>
  changePassword(slug: string, userId: string, password: string): Promise<void>
  deleteUser(userId: string): Promise<void>
}

export class ProfileServiceUnavailableError extends Error {
  constructor() {
    super('Profile administration is not configured.')
    this.name = 'ProfileServiceUnavailableError'
  }
}

export class ProfileConflictError extends Error {
  constructor() {
    super('The profile already exists.')
    this.name = 'ProfileConflictError'
  }
}

const PROFILE_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseBearerToken(req: ApiRequest): string | null {
  const authorization = req.headers?.authorization
  if (typeof authorization !== 'string') return null

  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization)
  return match?.[1] ?? null
}

function getProfileSlug(name: string): string | null {
  const slug = name
    .trim()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('en-US')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return PROFILE_SLUG_PATTERN.test(slug) ? slug : null
}

function isValidPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && value.length <= 128
}

function isDailyGoals(value: unknown): value is ProfileSummary['daily_goals'] {
  return (
    isRecord(value) &&
    ['calories', 'protein', 'carbs', 'fat'].every(
      (key) =>
        typeof value[key] === 'number' &&
        Number.isFinite(value[key]) &&
        (value[key] as number) >= 0,
    )
  )
}

function sendError(res: ApiResponse, status: number, error: string): void {
  res.status(status).json({ error })
}

export function createOwnPasswordHandler(
  loadStore: () => Promise<ProfileManagementStore> | ProfileManagementStore,
  verifyCurrentPassword: (password: string, storedHash: string) => boolean,
) {
  return async function ownPasswordHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Authorization')

    if (req.method !== 'PUT') {
      res.setHeader('Allow', 'PUT')
      sendError(res, 405, 'Método não permitido.')
      return
    }

    const accessToken = parseBearerToken(req)
    if (!accessToken) {
      sendError(res, 401, 'É necessária uma sessão autenticada.')
      return
    }
    if (
      !isRecord(req.body) ||
      typeof req.body.currentPassword !== 'string' ||
      !isValidPassword(req.body.newPassword)
    ) {
      sendError(res, 400, 'Indica a palavra-passe atual e uma nova palavra-passe válida.')
      return
    }

    try {
      const store = await loadStore()
      const user = await store.authenticate(accessToken)
      if (!user) {
        sendError(res, 401, 'A sessão não é válida.')
        return
      }

      const profile = await store.findProfileCredentialsByAuthUserId(user.id)
      if (!profile) {
        sendError(res, 403, 'A conta não está associada a um perfil.')
        return
      }
      if (!verifyCurrentPassword(req.body.currentPassword, profile.access_code)) {
        sendError(res, 403, 'A palavra-passe atual está incorreta.')
        return
      }

      await store.changePassword(profile.profile_slug, user.id, req.body.newPassword)
      res.status(200).json({ updated: true })
    } catch (error) {
      console.error('Unable to change the authenticated profile password.', error)
      if (error instanceof ProfileServiceUnavailableError) {
        sendError(res, 503, 'A gestão de perfis não está configurada no servidor.')
        return
      }

      sendError(res, 500, 'Ocorreu um erro ao alterar a palavra-passe.')
    }
  }
}

export function createProfileManagementHandler(
  loadStore: () => Promise<ProfileManagementStore> | ProfileManagementStore,
) {
  return async function profileManagementHandler(
    req: ApiRequest,
    res: ApiResponse,
  ): Promise<void> {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Authorization')

    const accessToken = parseBearerToken(req)
    if (!accessToken) {
      sendError(res, 401, 'É necessária uma sessão autenticada.')
      return
    }

    try {
      const store = await loadStore()
      const user = await store.authenticate(accessToken)
      if (!user) {
        sendError(res, 401, 'A sessão não é válida.')
        return
      }

      const profile = await store.findProfileByAuthUserId(user.id)
      if (profile?.role !== 'admin') {
        sendError(res, 403, 'Apenas o administrador pode gerir perfis.')
        return
      }

      switch (req.method) {
        case 'GET': {
          const profiles = await store.listProfiles()
          res.status(200).json({
            profiles: profiles.map(({ profile_slug, display_name, role, daily_goals, notes }) => ({
              profile_slug,
              display_name,
              role,
              daily_goals,
              notes,
            })),
          })
          return
        }
        case 'POST': {
          if (!isRecord(req.body) || typeof req.body.name !== 'string') {
            sendError(res, 400, 'Indica um nome de perfil válido.')
            return
          }

          const name = req.body.name.trim()
          if (!name || name.length > 64) {
            sendError(res, 400, 'O nome deve ter entre 3 e 64 caracteres.')
            return
          }

          const profileSlug = getProfileSlug(name)
          if (!profileSlug) {
            sendError(
              res,
              400,
              'O nome deve resultar num perfil com 3 a 64 letras, números ou hífen.',
            )
            return
          }
          if (!isValidPassword(req.body.password)) {
            sendError(res, 400, 'A palavra-passe deve ter entre 8 e 128 caracteres.')
            return
          }
          if (!isDailyGoals(req.body.dailyGoals)) {
            sendError(res, 400, 'Indica metas válidas de calorias e macronutrientes.')
            return
          }

          await store.createProfile(profileSlug, name, req.body.password, req.body.dailyGoals)
          res.status(201).json({
            profile: { profile_slug: profileSlug, display_name: name, role: 'user' },
          })
          return
        }
        case 'PUT': {
          if (
            !isRecord(req.body) ||
            typeof req.body.profile_slug !== 'string' ||
            !PROFILE_SLUG_PATTERN.test(req.body.profile_slug) ||
            !isValidPassword(req.body.password)
          ) {
            sendError(res, 400, 'Indica um perfil e uma palavra-passe válidos.')
            return
          }

          const userId = await store.findAuthUserIdBySlug(req.body.profile_slug)
          if (!userId) {
            sendError(res, 404, 'O perfil não existe ou ainda não está associado.')
            return
          }

          await store.changePassword(req.body.profile_slug, userId, req.body.password)
          res.status(200).json({ profile_slug: req.body.profile_slug, updated: true })
          return
        }
        case 'DELETE': {
          if (
            !isRecord(req.body) ||
            typeof req.body.profile_slug !== 'string' ||
            !PROFILE_SLUG_PATTERN.test(req.body.profile_slug)
          ) {
            sendError(res, 400, 'Indica um perfil válido.')
            return
          }

          const targetUserId = await store.findAuthUserIdBySlug(req.body.profile_slug)
          if (!targetUserId) {
            sendError(res, 404, 'O perfil não existe ou ainda não está associado.')
            return
          }

          const targetProfile = await store.findProfileByAuthUserId(targetUserId)
          if (!targetProfile) {
            sendError(res, 404, 'O perfil não existe ou ainda não está associado.')
            return
          }
          if (targetProfile.role !== 'user') {
            sendError(res, 409, 'Não é possível remover uma conta administradora.')
            return
          }

          await store.deleteUser(targetUserId)
          res.status(200).json({ profile_slug: req.body.profile_slug, deleted: true })
          return
        }
        default:
          res.setHeader('Allow', 'GET, POST, PUT, DELETE')
          sendError(res, 405, 'Método não permitido.')
      }
    } catch (error) {
      console.error('Profile administration request failed.', error)
      if (error instanceof ProfileServiceUnavailableError) {
        sendError(res, 503, 'A gestão de perfis não está configurada no servidor.')
        return
      }
      if (error instanceof ProfileConflictError) {
        sendError(res, 409, 'Já existe um perfil com esse nome.')
        return
      }

      sendError(res, 500, 'Ocorreu um erro ao gerir os perfis.')
    }
  }
}
