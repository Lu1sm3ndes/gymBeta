import {
  authorizeAiRequest,
  checkDailyAiQuota,
  consumeDailyAiQuota,
} from '../aiAccess.js'

interface ApiRequest {
  method?: string
  body?: unknown
}

interface ApiResponse {
  status(code: number): ApiResponse
  json(body: unknown): void
}

interface MealMacros {
  calories: number
  protein: number
  carbs: number
  fat: number
}

interface MealSuggestionItem {
  name: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
}

interface MealSuggestion {
  title: string
  items: MealSuggestionItem[]
}

const VALID_MEAL_TYPES = new Set([
  'Pequeno-almoço',
  'Almoço',
  'Lanche',
  'Jantar',
  'Ceia',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function normalizeItem(value: unknown): MealSuggestionItem | null {
  if (
    !isRecord(value) ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    value.name.length > 120 ||
    !isNonNegativeNumber(value.grams) ||
    value.grams <= 0 ||
    !isNonNegativeNumber(value.calories) ||
    !isNonNegativeNumber(value.protein) ||
    !isNonNegativeNumber(value.carbs) ||
    !isNonNegativeNumber(value.fat)
  ) {
    return null
  }
  return {
    name: value.name.trim(),
    grams: Number(value.grams.toFixed(1)),
    calories: Number(value.calories.toFixed(0)),
    protein: Number(value.protein.toFixed(1)),
    carbs: Number(value.carbs.toFixed(1)),
    fat: Number(value.fat.toFixed(1)),
  }
}

function normalizeSuggestion(value: unknown): MealSuggestion | null {
  if (
    !isRecord(value) ||
    typeof value.title !== 'string' ||
    !value.title.trim() ||
    value.title.length > 100 ||
    !Array.isArray(value.items) ||
    value.items.length === 0 ||
    value.items.length > 8
  ) {
    return null
  }
  const items = value.items.map(normalizeItem)
  if (items.some((item) => item === null)) return null
  return {
    title: value.title.trim(),
    items: items.filter((item): item is MealSuggestionItem => item !== null),
  }
}

function parseMacros(value: unknown): MealMacros | null {
  if (
    !isRecord(value) ||
    !isNonNegativeNumber(value.calories) ||
    !isNonNegativeNumber(value.protein) ||
    !isNonNegativeNumber(value.carbs) ||
    !isNonNegativeNumber(value.fat) ||
    value.calories > 10_000 ||
    value.protein > 1_000 ||
    value.carbs > 1_000 ||
    value.fat > 1_000
  ) {
    return null
  }
  return {
    calories: value.calories,
    protein: value.protein,
    carbs: value.carbs,
    fat: value.fat,
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido. Usa POST.' })
    return
  }

  const authorization = await authorizeAiRequest(req)
  if (!authorization.ok) {
    res.status(authorization.status).json({ error: authorization.error })
    return
  }

  if (
    !isRecord(req.body) ||
    typeof req.body.mealType !== 'string' ||
    !VALID_MEAL_TYPES.has(req.body.mealType)
  ) {
    res.status(400).json({ error: 'Seleciona um tipo de refeição válido.' })
    return
  }
  const remaining = parseMacros(req.body.remaining)
  if (!remaining) {
    res.status(400).json({ error: 'As metas restantes não são válidas.' })
    return
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    res.status(500).json({ error: 'A chave da API Gemini não está configurada no servidor.' })
    return
  }

  const quota = await checkDailyAiQuota(
    authorization.value.service,
    authorization.value.profile.profile_slug,
    'suggest-meal',
    7,
  )
  if (quota === 'limited') {
    res.status(429).json({ error: 'Atingiste o limite diário de 7 sugestões de refeição.' })
    return
  }
  if (quota === 'unavailable') {
    res.status(503).json({ error: 'Não foi possível verificar o limite diário de pedidos.' })
    return
  }

  const mealType = req.body.mealType.trim()
  const prompt = `Sugere exactamente duas opções práticas para a refeição "${mealType}" que ajudem a aproximar as metas diárias ainda em falta. As quantidades abaixo são o que resta para hoje: ${JSON.stringify(remaining)}.
Responde em português de Portugal. Usa alimentos comuns em Portugal, opções simples de preparar e gramagens exatas de cada ingrediente pronto a consumir (indica explicitamente cozinhado/cru quando relevante). As duas opções devem ser refeições completas diferentes e realistas. Não ultrapasses de forma significativa as calorias ou macros restantes; se algum macro já estiver a zero, mantém-no baixo. Usa estimativas nutricionais realistas para cada porção, com totais por ingrediente e não por 100 g.
Responde apenas com JSON válido, sem markdown, no formato {"options":[{"title":"...","items":[{"name":"...","grams":150,"calories":240,"protein":30,"carbs":20,"fat":5}]}]}. Devolve exatamente 2 opções, cada uma com 1 a 8 ingredientes e gramagens exatas.`

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15_000)
  try {
    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: 'És um assistente de nutrição. Gera exatamente duas sugestões realistas em português europeu e responde apenas com JSON válido.',
              },
            ],
          },
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 3500 },
        }),
        signal: controller.signal,
      },
    )
    if (!response.ok) {
      res.status(502).json({ error: `A API Gemini respondeu com HTTP ${response.status}.` })
      return
    }

    const responseBody: unknown = await response.json()
    const generatedText =
      isRecord(responseBody) &&
      Array.isArray(responseBody.candidates) &&
      isRecord(responseBody.candidates[0]) &&
      isRecord(responseBody.candidates[0].content) &&
      Array.isArray(responseBody.candidates[0].content.parts) &&
      isRecord(responseBody.candidates[0].content.parts[0]) &&
      typeof responseBody.candidates[0].content.parts[0].text === 'string'
        ? responseBody.candidates[0].content.parts[0].text
        : null
    if (!generatedText) {
      res.status(502).json({ error: 'A API Gemini não devolveu sugestões de refeição.' })
      return
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(
        generatedText
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/, '')
          .trim(),
      )
    } catch {
      res.status(502).json({ error: 'A API Gemini devolveu dados num formato inválido.' })
      return
    }
    if (!isRecord(parsed) || !Array.isArray(parsed.options) || parsed.options.length !== 2) {
      res.status(502).json({ error: 'A API Gemini não devolveu exatamente duas opções.' })
      return
    }
    const options = parsed.options.map(normalizeSuggestion)
    if (options.some((option) => option === null)) {
      res.status(502).json({ error: 'A API Gemini devolveu opções de refeição inválidas.' })
      return
    }

    const consumed = await consumeDailyAiQuota(
      authorization.value.service,
      authorization.value.profile.profile_slug,
      'suggest-meal',
      7,
    )
    if (consumed === 'limited') {
      res.status(429).json({ error: 'Atingiste o limite diário de 7 sugestões de refeição.' })
      return
    }
    if (consumed === 'unavailable') {
      res.status(503).json({ error: 'Não foi possível verificar o limite diário de pedidos.' })
      return
    }

    res.status(200).json({ options })
  } catch (error) {
    if (controller.signal.aborted) {
      res.status(504).json({ error: 'A API Gemini excedeu o tempo limite de 15 segundos.' })
      return
    }
    console.error('Unable to generate meal suggestions.', error)
    res.status(502).json({ error: 'Não foi possível contactar a API Gemini. Tenta novamente.' })
  } finally {
    clearTimeout(timeout)
  }
}
