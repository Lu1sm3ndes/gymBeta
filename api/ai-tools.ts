import generateWorkoutHandler from '../src/server/handlers/generateWorkout.js'
import planPersonalTasksHandler from '../src/server/handlers/planPersonalTasks.js'
import copyGymEquipmentHandler from '../src/server/handlers/copyGymEquipment.js'
import suggestMealHandler from '../src/server/handlers/suggestMeal.js'

interface ApiRequest {
  method?: string
  query?: Record<string, string | string[] | undefined>
  body?: unknown
}

interface ApiResponse {
  status(code: number): ApiResponse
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
  'suggest-meal': suggestMealHandler,
  'generate-workout': generateWorkoutHandler,
  'plan-personal-tasks': planPersonalTasksHandler,
  'copy-gym-equipment': copyGymEquipmentHandler,
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const action = getAction(req)
  const actionHandler = action ? handlers[action] : undefined
  if (!actionHandler) {
    res.status(400).json({ error: 'Ação de ferramenta IA não válida.' })
    return
  }
  try {
    await actionHandler(req, res)
  } catch (error) {
    console.error(`Unhandled error in the ${action} AI endpoint.`, error)
    res.status(500).json({ error: 'Ocorreu um erro inesperado na ferramenta de IA.' })
  }
}
