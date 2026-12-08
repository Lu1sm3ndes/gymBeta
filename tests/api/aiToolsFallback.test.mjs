import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { default: aiToolsHandler } = await jiti.import('../../api/ai-tools.ts')

async function invoke(body) {
  let statusCode = 0
  let responseBody
  await aiToolsHandler(
    { method: 'POST', body },
    {
      status(code) {
        statusCode = code
        return this
      },
      json(value) {
        responseBody = value
      },
    },
  )
  return { statusCode, body: responseBody }
}

async function runAiTool(body, generatedText, extraParts = []) {
  const savedEnvironment = {
    supabaseUrl: process.env.SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    geminiApiKey: process.env.GEMINI_API_KEY,
  }
  const originalFetch = globalThis.fetch
  const originalConsoleError = console.error
  const requests = []
  const logs = []
  let geminiRequest
  const service = createServer(async (req, res) => {
    let rawBody = ''
    for await (const chunk of req) rawBody += chunk
    const requestBody = rawBody ? JSON.parse(rawBody) : undefined
    const url = new URL(req.url, 'http://127.0.0.1')
    requests.push({ method: req.method, path: url.pathname, body: requestBody })

    const json = (status, value) => {
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(value))
    }

    if (url.pathname === '/rest/v1/profiles' && req.method === 'GET') {
      json(200, {
        profile_slug: 'luis',
        display_name: 'Luis',
        role: 'admin',
        access_code: 'valid-access-code',
        daily_goals: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
        notes: 'Manter tarefas realistas.',
      })
      return
    }
    if (url.pathname === '/rest/v1/app_state' && req.method === 'GET') {
      json(400, { code: '42703', message: 'column app_state.profile_slug does not exist' })
      return
    }
    if (url.pathname === '/rest/v1/rpc/check_profile_ai_quota') {
      json(200, true)
      return
    }
    if (url.pathname === '/rest/v1/rpc/consume_profile_ai_quota') {
      json(200, 1)
      return
    }
    if (url.pathname === '/rest/v1/profile_workout_plans' && req.method === 'POST') {
      json(201, { id: 'plan-id', created_at: '2026-12-08T20:00:00Z' })
      return
    }
    json(404, { message: 'Unexpected Supabase request' })
  })

  service.listen(0, '127.0.0.1')
  await once(service, 'listening')
  const address = service.address()
  assert.ok(address && typeof address === 'object')
  process.env.SUPABASE_URL = `http://127.0.0.1:${address.port}`
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role-key'
  process.env.GEMINI_API_KEY = 'test-only-gemini-key'
  console.error = (...args) => logs.push(args)
  globalThis.fetch = async (input, init) => {
    const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url
    if (url.startsWith('https://generativelanguage.googleapis.com/')) {
      geminiRequest = JSON.parse(init.body)
      return Response.json({
        candidates: [{ content: { parts: [...extraParts, { text: generatedText }] } }],
      })
    }
    return originalFetch(input, init)
  }

  try {
    const response = await invoke({
      profileSlug: 'luis',
      accessCode: 'valid-access-code',
      ...body,
    })
    return { ...response, logs, requests, geminiRequest }
  } finally {
    service.close()
    await once(service, 'close')
    globalThis.fetch = originalFetch
    console.error = originalConsoleError
    if (savedEnvironment.supabaseUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = savedEnvironment.supabaseUrl
    if (savedEnvironment.serviceRoleKey === undefined)
      delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = savedEnvironment.serviceRoleKey
    if (savedEnvironment.geminiApiKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = savedEnvironment.geminiApiKey
  }
}

test('personal task planning falls back to profile notes when optional app state is unavailable', async () => {
  const result = await runAiTool(
    {
      action: 'plan-personal-tasks',
      context: 'Organizar tarefas pessoais desta semana.',
      existingTasks: [],
    },
    JSON.stringify({
      suggestions: [
        { title: 'Planear a semana', priority: 'medium', reason: 'Ajuda a definir prioridades.' },
        { title: 'Preparar refeições', priority: 'low', reason: 'Facilita os dias ocupados.' },
        { title: 'Fazer uma pausa', priority: 'low', reason: 'Ajuda a manter equilíbrio.' },
      ],
      recommendations: [],
    }),
  )

  assert.equal(result.statusCode, 200)
  assert.equal(result.body.suggestions.length, 3)
  assert.ok(
    result.geminiRequest.contents[0].parts[0].text.includes('Manter tarefas realistas.'),
  )
  assert.ok(result.logs.some(([message]) => message.includes('optional profile settings')))
  assert.ok(
    result.requests.some(
      ({ path, body }) =>
        path === '/rest/v1/rpc/check_profile_ai_quota' &&
        body.p_endpoint === 'plan-personal-tasks',
    ),
  )
})

test('workout generation uses safe equipment defaults when optional profile state is unavailable', async () => {
  const days = [1, 2, 3].map((number) => ({
    day: `Dia ${number}`,
    name: `Treino ${number}`,
    exercises: [
      {
        name: 'Agachamento livre',
        equipment: 'Peso corporal',
        sets: 3,
        reps: { min: 8, max: 12 },
        restSeconds: 60,
        technicalNote: '',
      },
    ],
  }))
  const result = await runAiTool(
    {
      action: 'generate-workout',
      objective: 'Melhorar a condição física',
      daysPerWeek: 3,
      profileNotes: '',
    },
    JSON.stringify({ days }),
    [{ text: 'thinking...', thought: true }],
  )

  assert.equal(result.statusCode, 200)
  assert.equal(result.body.days.length, 3)
  assert.ok(result.logs.some(([message]) => message.includes('optional profile settings')))
  assert.ok(result.logs.some(([message]) => message.includes('optional workout history')))
  assert.ok(
    result.requests.some(
      ({ path, body }) =>
        path === '/rest/v1/rpc/check_profile_ai_quota' &&
        body.p_endpoint === 'generate-workout',
    ),
  )
})

test('workout generation returns a structured error for truncated or invalid Gemini JSON', async () => {
  const result = await runAiTool(
    {
      action: 'generate-workout',
      objective: 'Melhorar a condição física',
      daysPerWeek: 3,
      profileNotes: '',
    },
    '{"days":',
  )

  assert.equal(result.statusCode, 502)
  assert.match(result.body.error, /formato inválido/)
  assert.equal(
    result.requests.some(({ path }) => path === '/rest/v1/rpc/consume_profile_ai_quota'),
    false,
  )
})
