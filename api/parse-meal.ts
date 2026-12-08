import {
  authorizeAiRequest,
  checkDailyAiQuota,
  consumeDailyAiQuota,
} from '../src/server/aiAccess.js'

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

  function toNonNegativeNumber(value: unknown, decimalPlaces: number): number | null {
    const number =
      typeof value === 'number'
        ? value
        : typeof value === 'string' && value.trim()
          ? Number(value)
          : Number.NaN

    if (!Number.isFinite(number) || number < 0) return null

    return Number(number.toFixed(decimalPlaces))
  }

  function normalizeParsedFood(value: unknown): ParsedFood | null {
    if (
      !isRecord(value) ||
      typeof value.name !== 'string' ||
      !value.name.trim() ||
      value.name.trim().length > 120
    ) {
      return null
    }

    const grams = toNonNegativeNumber(value.grams, 1)
    const calories = toNonNegativeNumber(value.calories, 0)
    const protein = toNonNegativeNumber(value.protein, 1)
    const carbs = toNonNegativeNumber(value.carbs, 1)
    const fat = toNonNegativeNumber(value.fat, 1)

    if (
      grams === null ||
      grams <= 0 ||
      calories === null ||
      protein === null ||
      carbs === null ||
      fat === null
    ) {
      return null
    }

    return { name: value.name.trim(), grams, calories, protein, carbs, fat }
  }

  async function getGeminiError(
    response: Response,
    apiKey: string,
    signal: AbortSignal,
  ): Promise<string> {
    let responseText = ''
    try {
      responseText = await response.text()
    } catch (error) {
      if (signal.aborted) throw error
      // The HTTP status still gives useful diagnostic information if the body is unavailable.
    }

    let message = responseText.trim()
    let apiStatus = ''
    try {
      const body: unknown = JSON.parse(responseText)
      if (isRecord(body) && isRecord(body.error)) {
        message = typeof body.error.message === 'string' ? body.error.message.trim() : message
        apiStatus = typeof body.error.status === 'string' ? body.error.status.trim() : ''
      }
    } catch {
      // Keep the plain-text response as the reason.
    }

    if (apiKey) message = message.split(apiKey).join('[redigida]')
    if (message.length > 500) message = `${message.slice(0, 500)}…`

    const status = apiStatus ? ` (${apiStatus})` : ''
    const reason = message ? `: ${message}` : ''
    return `A API Gemini respondeu com HTTP ${response.status}${status}${reason}`
  }

  export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
    try {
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

      const mealText = req.body.text.trim()
      const authorization = await authorizeAiRequest(req)
      if (!authorization.ok) {
        res.status(authorization.status).json({ error: authorization.error })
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
        'parse-meal',
        8,
      )
      if (quota === 'limited') {
        res.status(429).json({ error: 'Atingiste o limite diário de 8 pedidos para esta função.' })
        return
      }
      if (quota === 'unavailable') {
        res.status(503).json({ error: 'Não foi possível verificar o limite diário de pedidos.' })
        return
      }

      const mealType =
        typeof req.body.mealType === 'string' && req.body.mealType.trim()
          ? req.body.mealType.trim().slice(0, 80)
          : 'não especificado'
      const prompt = `Estima a composição nutricional da refeição descrita, no contexto de uma pessoa em Portugal.
  Tipo de refeição: ${mealType}.
  Descrição da refeição: """${mealText}"""
  Usa valores realistas para alimentos preparados e pesados prontos a comer (cozinhados/grelhados, salvo indicação em contrário), considerando receitas e produtos comuns em Portugal. Não confundas peso cru com cozinhado. Devolve uma estimativa para cada alimento, usando exatamente as quantidades em gramas indicadas pelo utilizador; se não forem indicadas, estima uma porção plausível e explícita.
  Responde apenas com JSON neste formato: {"items":[{"name":"nome do alimento","grams":150,"calories":240,"protein":30,"carbs":20,"fat":5}]}.
  Os valores de calorias e macronutrientes são totais para a quantidade indicada em grams, não valores por 100 g. Não inventes alimentos que não estejam descritos.`

      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 15_000)

      try {
        const geminiResponse = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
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
              generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 2500 },
            }),
            signal: controller.signal,
          },
        )

        if (!geminiResponse.ok) {
          const error = await getGeminiError(geminiResponse, apiKey, controller.signal)
          console.error('Gemini meal request failed.', error)
          res.status(502).json({ error })
          return
        }

        let responseBody: unknown
        try {
          responseBody = await geminiResponse.json()
        } catch (error) {
          if (controller.signal.aborted) throw error
          console.error('Unable to decode the Gemini meal response.', error)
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

        const cleanedText = generatedText
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/, '')
          .trim()

        let parsed: unknown
        try {
          parsed = JSON.parse(cleanedText)
        } catch (error) {
          console.error('Gemini returned invalid meal response JSON.', error)
          res.status(502).json({ error: 'A API Gemini devolveu dados num formato inválido.' })
          return
        }

        if (
          !isRecord(parsed) ||
          !Array.isArray(parsed.items) ||
          parsed.items.length === 0 ||
          parsed.items.length > 30
        ) {
          res.status(502).json({ error: 'A API Gemini devolveu uma lista de alimentos inválida.' })
          return
        }

        const items = parsed.items.map(normalizeParsedFood)
        if (items.some((item) => item === null)) {
          res.status(502).json({ error: 'A API Gemini devolveu uma lista de alimentos inválida.' })
          return
        }

        const quota = await consumeDailyAiQuota(
          authorization.value.service,
          authorization.value.profile.profile_slug,
          'parse-meal',
          8,
        )
        if (quota === 'limited') {
          res.status(429).json({ error: 'Atingiste o limite diário de 8 pedidos para esta função.' })
          return
        }
        if (quota === 'unavailable') {
          res.status(503).json({ error: 'Não foi possível verificar o limite diário de pedidos.' })
          return
        }

        res.status(200).json({ items })
      } catch (error) {
        if (controller.signal.aborted) {
          res.status(504).json({ error: 'A API Gemini excedeu o tempo limite de 15 segundos.' })
          return
        }
        console.error('Unable to generate a meal analysis.', error)
        res.status(502).json({ error: 'Não foi possível contactar a API Gemini. Tenta novamente.' })
      } finally {
        clearTimeout(timeout)
      }
    } catch (error) {
      console.error('Unexpected error in the meal analysis API endpoint.', error)
      res.status(500).json({ error: 'Ocorreu um erro inesperado ao calcular a refeição.' })
    }
  }
