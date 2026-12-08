import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createProfileSessionToken,
  hashAccessCode,
  isValidProfileSessionToken,
  normalizeProfileSlug,
  verifyAccessCode,
} from '../../src/server/profileSecurity.ts'

const profile = {
  profile_slug: 'luis',
  display_name: 'Luís',
  role: 'admin',
  access_code: hashAccessCode('private-password'),
  daily_goals: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
  notes: '',
}

test('normalizes Portuguese names into profile slugs', () => {
  assert.equal(normalizeProfileSlug('  João da Silva  '), 'joao-da-silva')
})

test('hashes profile passwords and rejects mismatches', () => {
  assert.notEqual(profile.access_code, 'private-password')
  assert.equal(verifyAccessCode('private-password', profile.access_code), true)
  assert.equal(verifyAccessCode('wrong-password', profile.access_code), false)
})

test('profile session tokens are bound to a profile and its current access code', () => {
  const serviceRoleKey = 'test-only-service-role-key'
  const token = createProfileSessionToken(profile, serviceRoleKey)
  assert.equal(isValidProfileSessionToken(token, profile, serviceRoleKey), true)
  assert.equal(
    isValidProfileSessionToken(token, { ...profile, profile_slug: 'ana' }, serviceRoleKey),
    false,
  )
  assert.equal(
    isValidProfileSessionToken(
      token,
      { ...profile, access_code: hashAccessCode('another-password') },
      serviceRoleKey,
    ),
    false,
  )
  assert.equal(isValidProfileSessionToken(token, profile, 'different-service-key'), false)
})
