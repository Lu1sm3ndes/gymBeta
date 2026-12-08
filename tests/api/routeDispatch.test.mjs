import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { default: aiToolsHandler } = await jiti.import('../../api/ai-tools.ts')
const { default: profileHandler } = await jiti.import('../../api/profile.ts')

async function invoke(handler, req) {
  let statusCode = 0
  let body
  await handler(req, {
    status(code) {
      statusCode = code
      return this
    },
    setHeader() {},
    json(value) {
      body = value
    },
  })
  return { statusCode, body }
}

test('dispatches both AI tool actions and rejects unknown actions', async () => {
  const suggestion = await invoke(aiToolsHandler, {
    method: 'GET',
    query: { action: 'suggest-meal' },
  })
  assert.equal(suggestion.statusCode, 405)
  assert.match(suggestion.body.error, /POST/)

  const workout = await invoke(aiToolsHandler, {
    method: 'GET',
    body: { action: 'generate-workout' },
  })
  assert.equal(workout.statusCode, 405)
  assert.match(workout.body.error, /POST/)

  const tasks = await invoke(aiToolsHandler, {
    method: 'GET',
    body: { action: 'plan-personal-tasks' },
  })
  assert.equal(tasks.statusCode, 405)
  assert.match(tasks.body.error, /POST/)

  const unknown = await invoke(aiToolsHandler, {
    method: 'POST',
    body: { action: 'unknown' },
  })
  assert.equal(unknown.statusCode, 400)
})

test('dispatches profile actions and rejects unknown actions', async () => {
  const auth = await invoke(profileHandler, {
    method: 'PATCH',
    query: { action: 'auth' },
  })
  assert.equal(auth.statusCode, 405)

  const goals = await invoke(profileHandler, {
    method: 'GET',
    body: { action: 'update-profile-goals' },
  })
  assert.equal(goals.statusCode, 405)

  const admin = await invoke(profileHandler, {
    method: 'GET',
    query: { action: 'admin-users' },
  })
  assert.equal(admin.statusCode, 401)

  const password = await invoke(profileHandler, {
    method: 'GET',
    query: { action: 'change-password' },
  })
  assert.equal(password.statusCode, 405)

  const unknown = await invoke(profileHandler, {
    method: 'GET',
    query: { action: 'unknown' },
  })
  assert.equal(unknown.statusCode, 400)
})
