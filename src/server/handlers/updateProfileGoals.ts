import { authorizeAiRequest } from '../aiAccess.js'

interface ApiRequest {
  method?: string
  body?: unknown
}

interface ApiResponse {
  status(code: number): ApiResponse
  json(body: unknown): void
}

interface DailyGoals {
  calories: number
  protein: number
  carbs: number
  fat: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isDailyGoals(value: unknown): value is DailyGoals {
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

function areProportionalGoals(current: DailyGoals, next: DailyGoals): boolean {
  if (
    current.calories <= 0 ||
    next.calories <= 0 ||
    Math.abs(Math.abs(next.calories - current.calories) - 100) > 0.001
  ) {
    return false
  }
  const factor = next.calories / current.calories
  return (['protein', 'carbs', 'fat'] as const).every(
    (key) => Math.abs(next[key] - Math.round(current[key] * factor)) <= 1,
  )
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido. Usa POST.' })
    return
  }

  const authorization = await authorizeAiRequest(req)
  if (authorization.ok === false) {
    res.status(authorization.status).json({ error: authorization.error })
    return
  }

  if (
    !isRecord(req.body) ||
    !isDailyGoals(req.body.currentGoals) ||
    !isDailyGoals(req.body.dailyGoals) ||
    !areProportionalGoals(req.body.currentGoals, req.body.dailyGoals)
  ) {
    res.status(400).json({ error: 'O ajuste de metas não é válido.' })
    return
  }

  try {
    const { error } = await authorization.value.service.client
      .from('profiles')
      .update({
        daily_goals: req.body.dailyGoals,
        target_kcal: req.body.dailyGoals.calories,
      })
      .eq('profile_slug', authorization.value.profile.profile_slug)
    if (error) throw error

    res.status(200).json({ dailyGoals: req.body.dailyGoals })
  } catch (error) {
    console.error('Unable to update the profile calorie goals.', error)
    res.status(500).json({ error: 'Não foi possível guardar as metas do perfil.' })
  }
}
