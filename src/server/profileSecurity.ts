import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

export const PROFILE_EMAIL_DOMAIN = 'profiles.gym-macro-tracker.invalid'
const PROFILE_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/
const API_TOKEN_LIFETIME_SECONDS = 60 * 60 * 24 * 7

export interface PrivateProfile {
  profile_slug: string
  display_name: string
  role: 'admin' | 'user'
  access_code: string
  daily_goals: {
    calories: number
    protein: number
    carbs: number
    fat: number
  }
  notes: string
  auth_user_id?: string | null
}

export function normalizeProfileSlug(name: string): string {
  return name
    .trim()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('en-US')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function isProfileSlug(value: string): boolean {
  return PROFILE_SLUG_PATTERN.test(value)
}

export function createServiceClient() {
  const supabaseUrl = process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.')
  }

  return {
    client: createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    }),
    serviceRoleKey,
  }
}

function getTokenSecret(serviceRoleKey: string): string {
  return process.env.PROFILE_SESSION_SECRET?.trim() || serviceRoleKey
}

export function hashAccessCode(accessCode: string): string {
  const salt = randomBytes(16)
  const derivedKey = scryptSync(accessCode, salt, 64)
  return `scrypt$${salt.toString('base64url')}$${derivedKey.toString('base64url')}`
}

export function verifyAccessCode(accessCode: string, storedCode: string): boolean {
  if (!storedCode.startsWith('scrypt$')) {
    const provided = Buffer.from(accessCode)
    const stored = Buffer.from(storedCode)
    return provided.length === stored.length && timingSafeEqual(provided, stored)
  }

  const [, saltText, expectedText] = storedCode.split('$')
  if (!saltText || !expectedText) return false
  try {
    const salt = Buffer.from(saltText, 'base64url')
    const expected = Buffer.from(expectedText, 'base64url')
    const actual = scryptSync(accessCode, salt, expected.length)
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  } catch {
    return false
  }
}

function profileCredentialFingerprint(profile: PrivateProfile, secret: string): string {
  return createHmac('sha256', secret).update(profile.access_code).digest('base64url')
}

export function createProfileSessionToken(
  profile: PrivateProfile,
  serviceRoleKey: string,
): string {
  const secret = getTokenSecret(serviceRoleKey)
  const payload = Buffer.from(
    JSON.stringify({
      slug: profile.profile_slug,
      exp: Math.floor(Date.now() / 1000) + API_TOKEN_LIFETIME_SECONDS,
      credential: profileCredentialFingerprint(profile, secret),
    }),
  ).toString('base64url')
  const signature = createHmac('sha256', secret).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

export function isValidProfileSessionToken(
  token: string,
  profile: PrivateProfile,
  serviceRoleKey: string,
): boolean {
  const [payload, signature, extra] = token.split('.')
  if (!payload || !signature || extra) return false

  const secret = getTokenSecret(serviceRoleKey)
  const expectedSignature = createHmac('sha256', secret).update(payload).digest()
  let actualSignature: Buffer
  let claims: unknown
  try {
    actualSignature = Buffer.from(signature, 'base64url')
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  } catch {
    return false
  }

  if (
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(actualSignature, expectedSignature) ||
    typeof claims !== 'object' ||
    claims === null ||
    !('slug' in claims) ||
    !('exp' in claims) ||
    !('credential' in claims)
  ) {
    return false
  }

  const session = claims as { slug: unknown; exp: unknown; credential: unknown }
  return (
    session.slug === profile.profile_slug &&
    typeof session.exp === 'number' &&
    session.exp > Math.floor(Date.now() / 1000) &&
    typeof session.credential === 'string' &&
    session.credential === profileCredentialFingerprint(profile, secret)
  )
}
