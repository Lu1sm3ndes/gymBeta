import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { createJiti } from 'jiti'
import {
  hashAccessCode,
  isValidProfileSessionToken,
} from '../../src/server/profileSecurity.ts'

const jiti = createJiti(import.meta.url)
const { default: handler } = await jiti.import('../../src/server/handlers/auth.ts')

test('authenticates a normalized name without exposing the stored access code', async () => {
  const savedUrl = process.env.SUPABASE_URL
  const savedKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const serviceRoleKey = 'test-only-service-role-key'
  const profile = {
    profile_slug: 'joao-silva',
    display_name: 'João Silva',
    role: 'user',
    access_code: hashAccessCode('private-password'),
    daily_goals: { calories: 1800, protein: 130, carbs: 170, fat: 55 },
    notes: 'Sem lacticínios',
    auth_user_id: '00000000-0000-4000-8000-000000000001',
  }
  const service = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (
      url.pathname === '/auth/v1/admin/users/00000000-0000-4000-8000-000000000001' &&
      req.method === 'PUT'
    ) {
      let rawBody = ''
      for await (const chunk of req) rawBody += chunk
      assert.equal(JSON.parse(rawBody).password, 'private-password')
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ user: { id: profile.auth_user_id } }))
      return
    }
    assert.equal(url.pathname, '/rest/v1/profiles')
    assert.equal(url.searchParams.get('profile_slug'), 'eq.joao-silva')
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(profile))
  })

  service.listen(0, '127.0.0.1')
  await once(service, 'listening')
  const address = service.address()
  assert.ok(address && typeof address === 'object')
  process.env.SUPABASE_URL = `http://127.0.0.1:${address.port}`
  process.env.SUPABASE_SERVICE_ROLE_KEY = serviceRoleKey

  const invoke = async (accessCode) => {
    let statusCode = 0
    let body
    await handler(
      {
        method: 'POST',
        body: { name: '  João Silva ', accessCode },
      },
      {
        status(code) {
          statusCode = code
          return this
        },
        setHeader() {},
        json(value) {
          body = value
        },
      },
    )
    return { statusCode, body }
  }

  try {
    const invalid = await invoke('incorrect-password')
    assert.equal(invalid.statusCode, 401)

    const response = await invoke('private-password')
    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.body.profile, {
      profile_slug: 'joao-silva',
      display_name: 'João Silva',
      role: 'user',
      daily_goals: { calories: 1800, protein: 130, carbs: 170, fat: 55 },
      notes: 'Sem lacticínios',
    })
    assert.equal(typeof response.body.accessCode, 'string')
    assert.equal(JSON.stringify(response.body).includes(profile.access_code), false)
    assert.equal(JSON.stringify(response.body).includes('auth_user_id'), false)
    assert.equal(
      isValidProfileSessionToken(response.body.accessCode, profile, serviceRoleKey),
      true,
    )
  } finally {
    service.close()
    await once(service, 'close')
    if (savedUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = savedUrl
    if (savedKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = savedKey
  }
})
