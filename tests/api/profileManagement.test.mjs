import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { createJiti } from 'jiti'
import {
  createOwnPasswordHandler,
  createProfileManagementHandler,
} from '../../src/server/profileManagement.ts'
import { hashAccessCode, verifyAccessCode } from '../../src/server/profileSecurity.ts'

const jiti = createJiti(import.meta.url)

function createStore(overrides = {}) {
  const calls = []
  const store = {
    authenticate: async (token) => (token === 'valid-token' ? { id: 'auth-luis' } : null),
    findProfileByAuthUserId: async (userId) =>
      userId === 'auth-luis'
        ? { profile_slug: 'luis', role: 'admin' }
        : { profile_slug: 'ana', role: 'user' },
    listProfiles: async () => [
      {
        profile_slug: 'luis',
        display_name: 'Luis',
        role: 'admin',
        daily_goals: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
        notes: '',
        created_at: '2026-12-01T00:00:00Z',
        access_code: 'must-not-leak',
      },
    ],
    createProfile: async (...args) => calls.push(['createProfile', ...args]),
    findAuthUserIdBySlug: async (slug) => (slug === 'luis' ? 'auth-luis' : 'auth-target'),
    changePassword: async (...args) => calls.push(['changePassword', ...args]),
    deleteUser: async (...args) => calls.push(['deleteUser', ...args]),
    ...overrides,
  }

  return { calls, store }
}

async function request(store, { method = 'GET', token = 'valid-token', body } = {}) {
  let statusCode = 0
  let responseBody
  const headers = {}
  const response = {
    status(code) {
      statusCode = code
      return this
    },
    setHeader(name, value) {
      headers[name] = value
    },
    json(value) {
      responseBody = value
    },
  }
  const req = {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body,
  }

  await createProfileManagementHandler(() => store)(req, response)
  return { statusCode, body: responseBody, headers }
}

async function requestOwnPassword(store, { method = 'PUT', token = 'valid-token', body } = {}) {
  let statusCode = 0
  let responseBody
  const headers = {}
  const response = {
    status(code) {
      statusCode = code
      return this
    },
    setHeader(name, value) {
      headers[name] = value
    },
    json(value) {
      responseBody = value
    },
  }
  const req = {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body,
  }

  await createOwnPasswordHandler(() => store, verifyAccessCode)(req, response)
  return { statusCode, body: responseBody, headers }
}

test('requires a bearer token before accessing profile management', async () => {
  const { store } = createStore()
  const response = await request(store, { token: null })

  assert.equal(response.statusCode, 401)
  assert.equal(response.headers['Cache-Control'], 'no-store')
})

test('rejects authenticated profiles without the admin role', async () => {
  const { calls, store } = createStore({
    findProfileByAuthUserId: async () => ({ profile_slug: 'ana', role: 'user' }),
  })
  const response = await request(store)

  assert.equal(response.statusCode, 403)
  assert.deepEqual(calls, [])
})

test('lists only safe profile fields after administrator authorization', async () => {
  const { store } = createStore()
  const response = await request(store)

  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.body, {
    profiles: [
      {
        profile_slug: 'luis',
        display_name: 'Luis',
        role: 'admin',
        daily_goals: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
        notes: '',
      },
    ],
  })
  assert.equal(JSON.stringify(response.body).includes('must-not-leak'), false)
})

test('creates a normalized profile without returning its password', async () => {
  const { calls, store } = createStore()
  const response = await request(store, {
    method: 'POST',
    body: {
      name: 'João Silva',
      password: 'strong-pass-123',
      dailyGoals: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
    },
  })

  assert.equal(response.statusCode, 201)
  assert.deepEqual(response.body, {
    profile: { profile_slug: 'joao-silva', display_name: 'João Silva', role: 'user' },
  })
  assert.deepEqual(calls, [
    [
      'createProfile',
      'joao-silva',
      'João Silva',
      'strong-pass-123',
      { calories: 2000, protein: 150, carbs: 200, fat: 65 },
    ],
  ])
  assert.equal(JSON.stringify(response.body).includes('strong-pass-123'), false)
})

test('changes a profile password without returning it', async () => {
  const { calls, store } = createStore()
  const response = await request(store, {
    method: 'PUT',
    body: { profile_slug: 'ana', password: 'changed-pass-123' },
  })

  assert.equal(response.statusCode, 200)
  assert.deepEqual(calls, [['changePassword', 'ana', 'auth-target', 'changed-pass-123']])
  assert.equal(JSON.stringify(response.body).includes('changed-pass-123'), false)
})

test('allows an authenticated user to change only their own password after verification', async () => {
  const { calls, store } = createStore({
    findProfileCredentialsByAuthUserId: async (userId) =>
      userId === 'auth-luis'
        ? { profile_slug: 'luis', access_code: hashAccessCode('current-pass-123') }
        : null,
  })
  const response = await requestOwnPassword(store, {
    body: { currentPassword: 'current-pass-123', newPassword: 'new-pass-123' },
  })

  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.body, { updated: true })
  assert.deepEqual(calls, [['changePassword', 'luis', 'auth-luis', 'new-pass-123']])
  assert.equal(JSON.stringify(response.body).includes('new-pass-123'), false)
})

test('rejects an incorrect current password without updating the profile', async () => {
  const { calls, store } = createStore({
    findProfileCredentialsByAuthUserId: async () => ({
      profile_slug: 'luis',
      access_code: hashAccessCode('current-pass-123'),
    }),
  })
  const response = await requestOwnPassword(store, {
    body: { currentPassword: 'wrong-pass-123', newPassword: 'new-pass-123' },
  })

  assert.equal(response.statusCode, 403)
  assert.match(response.body.error, /atual está incorreta/)
  assert.deepEqual(calls, [])
})

test('does not allow deleting the administrator profile', async () => {
  const { calls, store } = createStore()
  const response = await request(store, {
    method: 'DELETE',
    body: { profile_slug: 'luis' },
  })

  assert.equal(response.statusCode, 409)
  assert.deepEqual(calls, [])
})

test('deletes another linked profile through its Auth account', async () => {
  const { calls, store } = createStore()
  const response = await request(store, {
    method: 'DELETE',
    body: { profile_slug: 'ana' },
  })

  assert.equal(response.statusCode, 200)
  assert.deepEqual(calls, [['deleteUser', 'auth-target']])
})

test('rejects unsupported methods', async () => {
  const { store } = createStore()
  const response = await request(store, { method: 'PATCH' })

  assert.equal(response.statusCode, 405)
  assert.equal(response.headers.Allow, 'GET, POST, PUT, DELETE')
})

test('serves all CRUD operations over HTTP with successful authorized responses', async () => {
  const { store } = createStore()
  const handler = createProfileManagementHandler(() => store)
  const server = createServer(async (req, res) => {
    let body
    if (req.method !== 'GET') {
      let rawBody = ''
      for await (const chunk of req) rawBody += chunk
      body = rawBody ? JSON.parse(rawBody) : undefined
    }

    await handler({ method: req.method, headers: req.headers, body }, {
      status(code) {
        res.statusCode = code
        return this
      },
      setHeader(name, value) {
        res.setHeader(name, value)
      },
      json(value) {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(value))
      },
    })
  })

  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const endpoint = `http://127.0.0.1:${address.port}/api/profile?action=admin-users`

  try {
    const cases = [
      ['GET', undefined],
      [
        'POST',
        {
          name: 'Maria Costa',
          password: 'strong-pass-123',
          dailyGoals: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
        },
      ],
      ['PUT', { profile_slug: 'ana', password: 'changed-pass-123' }],
      ['DELETE', { profile_slug: 'ana' }],
    ]

    for (const [method, body] of cases) {
      const response = await fetch(endpoint, {
        method,
        headers: {
          Authorization: 'Bearer valid-token',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
      assert.equal(response.status, method === 'POST' ? 201 : 200, `${method} status`)
      const responseText = await response.text()
      assert.equal(responseText.includes('access_code'), false)
      assert.equal(responseText.includes('strong-pass-123'), false)
      assert.equal(responseText.includes('changed-pass-123'), false)
    }
  } finally {
    server.close()
    await once(server, 'close')
  }
})

test('serverless route protects profile CRUD against a local Supabase-compatible service', async () => {
  const savedUrl = process.env.SUPABASE_URL
  const savedKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const users = new Map([
    [
      '00000000-0000-4000-8000-000000000001',
      {
        id: '00000000-0000-4000-8000-000000000001',
        email: 'luis@profiles.gym-macro-tracker.invalid',
      },
    ],
  ])
  const serviceRequests = []
  const serviceResponses = []
  const profiles = [
    {
      profile_slug: 'luis',
      display_name: 'Luis',
      role: 'admin',
      access_code: 'legacy-code',
      daily_goals: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
      notes: '',
      auth_user_id: '00000000-0000-4000-8000-000000000001',
      created_at: '2026-12-01T00:00:00Z',
    },
  ]
  const service = createServer(async (req, res) => {
    let body
    let rawBody = ''
    for await (const chunk of req) rawBody += chunk
    if (rawBody) body = JSON.parse(rawBody)
    const url = new URL(req.url, 'http://127.0.0.1')
    serviceRequests.push({ method: req.method, path: url.pathname, query: url.search })
    const json = (status, value) => {
      serviceResponses.push({ method: req.method, path: url.pathname, status })
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(value))
    }

    if (url.pathname === '/auth/v1/user' && req.method === 'GET') {
      json(
        req.headers.authorization === 'Bearer valid-token'
          ? 200
          : 401,
        users.get('00000000-0000-4000-8000-000000000001'),
      )
      return
    }
    if (url.pathname === '/auth/v1/admin/users' && req.method === 'POST') {
      const user = {
        id: '00000000-0000-4000-8000-000000000002',
        email: body.email,
        user_metadata: body.user_metadata,
      }
      users.set(user.id, user)
      json(200, user)
      return
    }
    if (
      url.pathname === '/auth/v1/admin/users/00000000-0000-4000-8000-000000000002' &&
      req.method === 'GET'
    ) {
      json(200, users.get('00000000-0000-4000-8000-000000000002'))
      return
    }
    if (
      url.pathname === '/auth/v1/admin/users/00000000-0000-4000-8000-000000000002' &&
      req.method === 'PUT'
    ) {
      json(200, { ...users.get('00000000-0000-4000-8000-000000000002'), password: body.password })
      return
    }
    if (
      url.pathname === '/auth/v1/admin/users/00000000-0000-4000-8000-000000000002' &&
      req.method === 'DELETE'
    ) {
      users.delete('00000000-0000-4000-8000-000000000002')
      const index = profiles.findIndex(
        (profile) => profile.auth_user_id === '00000000-0000-4000-8000-000000000002',
      )
      if (index >= 0) profiles.splice(index, 1)
      json(200, {})
      return
    }
    if (url.pathname === '/rest/v1/profiles' && req.method === 'GET') {
      const userId = url.searchParams.get('auth_user_id')?.replace(/^eq\./, '')
      const slug = url.searchParams.get('profile_slug')?.replace(/^eq\./, '')
      if (userId) {
        const profile = profiles.find((item) => item.auth_user_id === userId)
        json(profile ? 200 : 406, profile ?? { message: 'Not found' })
        return
      }
      if (slug) {
        const profile = profiles.find((item) => item.profile_slug === slug)
        json(profile ? 200 : 406, profile ?? { message: 'Not found' })
        return
      }
      json(
        200,
        profiles.map(({ profile_slug, display_name, role, daily_goals, notes, created_at }) => ({
          profile_slug,
          display_name,
          role,
          daily_goals,
          notes,
          created_at,
        })),
      )
      return
    }
    if (url.pathname === '/rest/v1/profiles' && req.method === 'POST') {
      const newProfile = Array.isArray(body) ? body[0] : body
      profiles.push({ ...newProfile, created_at: '2026-12-07T18:00:00Z' })
      res.statusCode = 201
      serviceResponses.push({ method: req.method, path: url.pathname, status: 201 })
      res.end()
      return
    }
    if (url.pathname === '/rest/v1/profiles' && req.method === 'PATCH') {
      const slug = url.searchParams.get('profile_slug')?.replace(/^eq\./, '')
      const profile = profiles.find((item) => item.profile_slug === slug)
      if (!profile) {
        json(404, { message: 'Not found' })
        return
      }
      Object.assign(profile, body)
      res.statusCode = 204
      serviceResponses.push({ method: req.method, path: url.pathname, status: 204 })
      res.end()
      return
    }
    if (url.pathname === '/rest/v1/app_state' && req.method === 'GET') {
      json(400, {
        code: '42703',
        message: 'column app_state.profile_slug does not exist',
      })
      return
    }
    if (url.pathname === '/storage/v1/object/list/app-media' && req.method === 'POST') {
      json(200, [])
      return
    }

    json(404, { message: 'Unexpected Supabase request' })
  })

  service.listen(0, '127.0.0.1')
  await once(service, 'listening')
  const serviceAddress = service.address()
  assert.ok(serviceAddress && typeof serviceAddress === 'object')
  process.env.SUPABASE_URL = `http://127.0.0.1:${serviceAddress.port}`
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role-key'

  let handler
  try {
    handler = (await jiti.import('../../api/profile.ts')).default
    const api = createServer(async (req, res) => {
      let rawBody = ''
      for await (const chunk of req) rawBody += chunk
      const body = rawBody ? JSON.parse(rawBody) : undefined
      const url = new URL(req.url, 'http://127.0.0.1')
      await handler(
        {
          method: req.method,
          headers: req.headers,
          body,
          query: Object.fromEntries(url.searchParams.entries()),
        },
        {
          status(code) {
            res.statusCode = code
            return this
          },
          setHeader(name, value) {
            res.setHeader(name, value)
          },
          json(value) {
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(value))
          },
        },
      )
    })

    api.listen(0, '127.0.0.1')
    await once(api, 'listening')
    const apiAddress = api.address()
    assert.ok(apiAddress && typeof apiAddress === 'object')
    const endpoint = `http://127.0.0.1:${apiAddress.port}/api/profile?action=admin-users`
    try {
      const publicResponse = await fetch(endpoint)
      assert.equal(publicResponse.status, 401)
      assert.equal((await publicResponse.text()).includes('profiles'), false)

      const requests = [
        ['GET', undefined, 200],
        [
          'POST',
          {
            name: 'Ana Costa',
            password: 'strong-pass-123',
            dailyGoals: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
          },
          201,
        ],
        ['PUT', { profile_slug: 'ana-costa', password: 'changed-pass-123' }, 200],
        ['DELETE', { profile_slug: 'ana-costa' }, 200],
      ]

      for (const [method, body, expectedStatus] of requests) {
        const response = await fetch(endpoint, {
          method,
          headers: {
            Authorization: 'Bearer valid-token',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        })
        const responseText = await response.text()
        assert.equal(
          response.status,
          expectedStatus,
          `${method} status; Supabase requests: ${JSON.stringify(serviceRequests)}; responses: ${JSON.stringify(serviceResponses)}; profiles: ${JSON.stringify(profiles)}`,
        )
        assert.equal(responseText.includes('access_code'), false)
        assert.equal(responseText.includes('strong-pass-123'), false)
        assert.equal(responseText.includes('changed-pass-123'), false)
      }
    } finally {
      api.close()
      await once(api, 'close')
    }
  } finally {
    service.close()
    await once(service, 'close')
    if (savedUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = savedUrl
    if (savedKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = savedKey
  }
})
