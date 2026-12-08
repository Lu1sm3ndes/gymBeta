import authHandler from '../src/server/handlers/auth.js'
import profilesHandler, { ownPasswordHandler } from '../src/server/handlers/profiles.js'
import updateProfileGoalsHandler from '../src/server/handlers/updateProfileGoals.js'

interface ApiRequest {
  method?: string
  query?: Record<string, string | string[] | undefined>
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

type Handler = (req: ApiRequest, res: ApiResponse) => Promise<void>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getAction(req: ApiRequest): string | null {
  const queryAction = req.query?.action
  if (typeof queryAction === 'string') return queryAction
  if (isRecord(req.body) && typeof req.body.action === 'string') return req.body.action
  return null
}

const handlers: Record<string, Handler> = {
  auth: authHandler,
  'admin-users': profilesHandler,
  profiles: profilesHandler,
  'change-password': ownPasswordHandler,
  'update-profile-goals': updateProfileGoalsHandler,
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const action = getAction(req)
  const actionHandler = action ? handlers[action] : undefined
  if (!actionHandler) {
    res.status(400).json({ error: 'Ação de perfil não válida.' })
    return
  }
  try {
    await actionHandler(req, res)
  } catch (error) {
    console.error('Unhandled error in the profile API endpoint.', error)
    res.status(500).json({ error: 'Ocorreu um erro inesperado ao gerir o perfil.' })
  }
}
