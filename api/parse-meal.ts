interface ApiRequest {
  method?: string
  body?: unknown
}

interface ApiResponse {
  status(code: number): ApiResponse
  json(body: unknown): void
}

interface ParsedFood {
  name: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isParsedFood(value: unknown): value is ParsedFood {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0 &&
    value.name.length <= 120 &&
    typeof value.grams === 'number' &&
    Number.isFinite(value.grams) &&
    value.grams > 0 &&
    ['calories', 'protein', 'carbs', 'fat'].every((key) => isNonNegativeNumber(value[key]))
  )
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido. Usa POST.' })
    return
  }

  if (
    !isRecord(req.body) ||
    typeof req.body.text !== 'string' ||
    !req.body.text.trim() ||
    req.body.text.length > 2000 ||
    (req.body.mealType !== undefined && typeof req.body.mealType !== 'string')
  ) {
    res.status(400).json({ error: 'Indica uma descrição de refeição válida.' })
    return
  }

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    res.status(500).json({ error: 'A chave da API Gemini não está configurada no servidor.' })
    return
  }

  const mealType =
    typeof req.body.mealType === 'string' && req.body.mealType.trim()
      ? req.body.mealType.trim().slice(0, 80)
      : 'não especificado'
  const prompt = `Estima a composição nutricional da refeição descrita, no contexto de uma pessoa em Portugal.
Tipo de refeição: ${mealType}.
Usa valores realistas para alimentos preparados e pesados prontos a comer (cozinhados/grelhados, salvo indicação em contrário), considerando receitas e produtos comuns em Portugal. Não confundas peso cru com cozinhado. Devolve uma estimativa para cada alimento, usando exatamente as quantidades em gramas indicadas pelo utilizador; se não forem indicadas, estima uma porção plausível e explícita.
Responde apenas com JSON neste formato: {"items":[{"name":"nome do alimento","grams":150,"calories":240,"protein":30,"carbs":20,"fat":5}]}.
Os valores de calorias e macronutrientes são totais para a quantidade indicada em grams, não valores por 100 g. Não inventes alimentos que não estejam descritos.`

  let geminiResponse: Response
  try {
    geminiResponse = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: 'És um assistente de estimativa nutricional. Responde exclusivamente com JSON válido e valores numéricos não negativos.',
              },
            ],
          },
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      },
    )
  } catch {
    res.status(502).json({ error: 'Não foi possível contactar a API Gemini. Tenta novamente.' })
    return
  }

  if (!geminiResponse.ok) {
    res.status(502).json({ error: 'A API Gemini não conseguiu calcular esta refeição.' })
    return
  }

  let responseBody: unknown
  try {
    responseBody = await geminiResponse.json()
  } catch {
    res.status(502).json({ error: 'A API Gemini devolveu uma resposta inválida.' })
    return
  }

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
    res.status(502).json({ error: 'A API Gemini não devolveu alimentos para esta descrição.' })
    return
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(generatedText)
  } catch {
    res.status(502).json({ error: 'A API Gemini devolveu dados num formato inválido.' })
    return
  }

  if (
    !isRecord(parsed) ||
    !Array.isArray(parsed.items) ||
    parsed.items.length === 0 ||
    parsed.items.length > 30 ||
    !parsed.items.every(isParsedFood)
  ) {
    res.status(502).json({ error: 'A API Gemini devolveu uma lista de alimentos inválida.' })
    return
  }

  res.status(200).json({ items: parsed.items })
}
