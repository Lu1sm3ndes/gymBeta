import { authorizeAiRequest } from '../aiAccess.js'

interface ApiRequest {
  method?: string
  body?: unknown
}

interface ApiResponse {
  status(code: number): ApiResponse
  json(body: unknown): void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Método não permitido. Usa POST.' })
      return
    }

    const authorization = await authorizeAiRequest(req)
    if (!authorization.ok) {
      res.status(authorization.status).json({ error: authorization.error })
      return
    }

    const client = authorization.value.service.client
    const { data: settingsRows, error: settingsError } = await client
      .from('app_state')
      .select('data')
      .eq('profile_slug', 'luis')
      .like('module_key', '%:settings')
      .order('updated_at', { ascending: false })
      .limit(1)
    if (settingsError) throw settingsError

    const { data: workoutRows, error: workoutError } = await client
      .from('app_state')
      .select('data')
      .eq('profile_slug', 'luis')
      .like('module_key', '%:workout')
      .order('updated_at', { ascending: false })
      .limit(1)
    if (workoutError) throw workoutError

    const settings = settingsRows?.[0]?.data
    const workout = workoutRows?.[0]?.data
    const equipment = new Set<string>()
    if (isRecord(settings) && Array.isArray(settings.equipment)) {
      for (const item of settings.equipment) {
        if (typeof item === 'string' && item.trim()) equipment.add(item.trim().slice(0, 80))
      }
    }
    if (isRecord(workout) && Array.isArray(workout.routines)) {
      for (const routine of workout.routines) {
        if (!isRecord(routine) || !Array.isArray(routine.exercises)) continue
        for (const exercise of routine.exercises) {
          if (isRecord(exercise) && typeof exercise.equipment === 'string' && exercise.equipment.trim()) {
            equipment.add(exercise.equipment.trim().slice(0, 80))
          }
        }
      }
    }

    res.status(200).json({
      gymName: isRecord(settings) && typeof settings.gymName === 'string' ? settings.gymName : 'Ginásio partilhado com Luis',
      equipmentBrand: isRecord(settings) && typeof settings.equipmentBrand === 'string' ? settings.equipmentBrand : 'Variado',
      equipment: [...equipment],
    })
  } catch (error) {
    console.error('Unable to copy the luis gym equipment.', error)
    res.status(500).json({ error: 'Não foi possível copiar o equipamento do perfil luis.' })
  }
}
