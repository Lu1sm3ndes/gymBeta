import { computed, reactive, watch } from 'vue'
import { currentProfileSlug } from './auth'
import { getProfileStorageKey } from './profileData'
import { isSupabaseConfigured, supabase } from './supabase'

export type CloudSyncStatus = 'synced' | 'offline' | 'saving'

const MODULE_KEYS = ['settings', 'nutrition', 'workout', 'tasks', 'progress'] as const
type ModuleKey = (typeof MODULE_KEYS)[number]

const moduleStatuses = reactive<Record<ModuleKey, CloudSyncStatus>>({
  settings: 'offline',
  nutrition: 'offline',
  workout: 'offline',
  tasks: 'offline',
  progress: 'offline',
})
const syncControllers = new Set<{
  syncNow: () => Promise<void>
  flushPending: () => Promise<void>
  refresh: (preferRemote?: boolean) => Promise<void>
}>()

export async function forceSyncAll(): Promise<void> {
  await Promise.all([...syncControllers].map((controller) => controller.syncNow()))
}

export async function flushPendingSync(): Promise<void> {
  await Promise.all([...syncControllers].map((controller) => controller.flushPending()))
}

export async function refreshSyncAll(preferRemote = false): Promise<void> {
  await Promise.all(
    [...syncControllers].map((controller) => controller.refresh(preferRemote)),
  )
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushPendingSync())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushPendingSync()
  })
}

export const cloudSyncStatus = computed<CloudSyncStatus>(() => {
  if (!isSupabaseConfigured || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return 'offline'
  }
  if (MODULE_KEYS.some((key) => moduleStatuses[key] === 'saving')) return 'saving'
  if (MODULE_KEYS.every((key) => moduleStatuses[key] === 'synced')) return 'synced'
  return 'offline'
})

interface OfflineSyncOptions<T> {
  moduleKey: ModuleKey
  storageKey: string
  loadState: () => T
  getState: () => T
  applyCloudState: (value: unknown) => boolean
  afterCloudSave?: (value: unknown, profileSlug: string) => Promise<void>
}

interface AppStateRow {
  data: unknown
  updated_at: string
}

function isAppStateRow(value: unknown): value is AppStateRow {
  return (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    'updated_at' in value &&
    typeof value.updated_at === 'string'
  )
}

function cloneState<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function replacePhotoData(value: unknown, replacements: Map<string, string>): void {
  if (Array.isArray(value)) {
    value.forEach((item) => replacePhotoData(item, replacements))
    return
  }
  if (typeof value !== 'object' || value === null) return

  const record = value as Record<string, unknown>
  for (const [key, nestedValue] of Object.entries(record)) {
    if (key === 'photo' && typeof nestedValue === 'string') {
      const replacement = replacements.get(nestedValue)
      if (replacement) {
        record[key] = replacement
        continue
      }
    }
    replacePhotoData(nestedValue, replacements)
  }
}

async function uploadEmbeddedPhotos(
  value: unknown,
  profileSlug: string,
  syncKey: string,
  moduleKey: ModuleKey,
): Promise<Map<string, string>> {
  const replacements = new Map<string, string>()
  const uploads = new Map<string, Promise<string>>()
  if (!supabase) throw new Error('Supabase is not configured.')
  const client = supabase

  async function visit(item: unknown): Promise<void> {
    if (Array.isArray(item)) {
      await Promise.all(item.map(visit))
      return
    }
    if (typeof item !== 'object' || item === null) return

    await Promise.all(
      Object.entries(item).map(async ([key, nestedValue]) => {
        if (
          key !== 'photo' ||
          typeof nestedValue !== 'string' ||
          !nestedValue.startsWith('data:image/')
        ) {
          await visit(nestedValue)
          return
        }
        const existingUrl = replacements.get(nestedValue)
        if (existingUrl) return

        let upload = uploads.get(nestedValue)
        if (!upload) {
          upload = (async () => {
            const response = await fetch(nestedValue)
            if (!response.ok) throw new Error('Unable to decode the compressed photo.')
            const blob = await response.blob()
            const extension = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg'
            const fileName = `${profileSlug}/${syncKey}/${moduleKey}/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`
            const { error } = await client.storage.from('app-media').upload(fileName, blob, {
              contentType: blob.type || 'image/jpeg',
              upsert: false,
            })
            if (error) throw error

            return client.storage.from('app-media').getPublicUrl(fileName).data.publicUrl
          })()
          uploads.set(nestedValue, upload)
        }
        replacements.set(nestedValue, await upload)
      }),
    )
  }

  await visit(value)
  return replacements
}

export function createOfflineSync<T>(options: OfflineSyncOptions<T>) {
  const { moduleKey, storageKey, loadState, getState, applyCloudState, afterCloudSave } = options
  let generation = 0
  let isApplyingCloudState = false
  let started = false
  let syncing = false
  let retryAfterSync = false
  let retryAttempt = 0
  let debounceTimer: ReturnType<typeof setTimeout> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  function isTransientSyncError(error: unknown): boolean {
    if (error instanceof TypeError) return true
    if (typeof error !== 'object' || error === null) return false
    const record = error as { status?: unknown; code?: unknown; name?: unknown }
    return (
      record.name === 'AbortError' ||
      (typeof record.status === 'number' &&
        (record.status === 0 || record.status === 408 || record.status === 429 || record.status >= 500)) ||
      (typeof record.code === 'string' && record.code.startsWith('08'))
    )
  }

  function scheduleRetry(action: () => Promise<void>): void {
    if (
      typeof navigator === 'undefined' ||
      !navigator.onLine ||
      retryTimer !== undefined
    ) {
      return
    }
    const delay = Math.min(1000 * 2 ** retryAttempt, 30_000)
    retryAttempt += 1
    retryTimer = setTimeout(() => {
      retryTimer = undefined
      void action()
    }, delay)
  }

  function writeLocalTimestamp(timestamp: string, profileSlug = currentProfileSlug.value): void {
    const scopedStorageKey = getProfileStorageKey(storageKey, profileSlug)
    if (!scopedStorageKey) return
    try {
      window.localStorage.setItem(`${scopedStorageKey}:updated_at`, timestamp)
    } catch (error) {
      console.error(`Unable to save ${moduleKey} local sync timestamp.`, error)
    }
  }

  function persistLocalState(profileSlug = currentProfileSlug.value): void {
    const scopedStorageKey = getProfileStorageKey(storageKey, profileSlug)
    if (!scopedStorageKey) return
    try {
      window.localStorage.setItem(scopedStorageKey, JSON.stringify(getState()))
    } catch (error) {
      console.error(`Unable to save ${moduleKey} data to localStorage.`, error)
    }
  }

  function scheduleUpload(): void {
    if (debounceTimer) clearTimeout(debounceTimer)
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = undefined
    retryAttempt = 0
    moduleStatuses[moduleKey] = 'saving'
    debounceTimer = setTimeout(() => {
      debounceTimer = undefined
      void uploadLatestState()
    }, 3500)
  }

  function saveLocalState(): void {
    if (typeof window === 'undefined' || !currentProfileSlug.value || isApplyingCloudState) return
    generation += 1
    persistLocalState()
    writeLocalTimestamp(new Date().toISOString())
    scheduleUpload()
  }

  async function uploadLatestState(profileSlug = currentProfileSlug.value): Promise<void> {
    if (!profileSlug || !supabase || typeof navigator === 'undefined' || !navigator.onLine) {
      moduleStatuses[moduleKey] = 'offline'
      return
    }
    if (syncing) {
      retryAfterSync = true
      return
    }

    syncing = true
    moduleStatuses[moduleKey] = 'saving'
    const uploadGeneration = generation

    try {
      const scopedModuleKey = `${profileSlug}:${moduleKey}`
      const stateSnapshot = cloneState(getState())
      const replacements = await uploadEmbeddedPhotos(
        stateSnapshot,
        profileSlug,
        profileSlug,
        moduleKey,
      )
      if (currentProfileSlug.value !== profileSlug) return
      if (generation !== uploadGeneration) {
        scheduleUpload()
        return
      }

      if (replacements.size) {
        isApplyingCloudState = true
        replacePhotoData(getState(), replacements)
        persistLocalState(profileSlug)
        isApplyingCloudState = false
      }

      const updatedAt = new Date().toISOString()
      const { data, error } = await supabase.rpc('upsert_app_state_if_newer', {
        p_profile_slug: profileSlug,
        p_module_key: scopedModuleKey,
        p_data: cloneState(getState()),
        p_updated_at: updatedAt,
      })
      if (error) throw error
      if (!isAppStateRow(data)) throw new Error('Supabase returned an invalid sync response.')
      if (currentProfileSlug.value !== profileSlug) return
      await afterCloudSave?.(data.data, profileSlug)
      if (currentProfileSlug.value !== profileSlug) return

      retryAttempt = 0
      if (generation === uploadGeneration) {
        writeLocalTimestamp(data.updated_at, profileSlug)
        if (
          Date.parse(data.updated_at) > Date.parse(updatedAt) ||
          (Date.parse(data.updated_at) === Date.parse(updatedAt) &&
            JSON.stringify(data.data) !== JSON.stringify(getState()))
        ) {
          await applyRemoteRow(data, profileSlug)
          return
        }
        moduleStatuses[moduleKey] = 'synced'
      } else {
        scheduleUpload()
      }
    } catch (error) {
      console.error(`Unable to synchronize ${moduleKey} with Supabase.`, error)
      moduleStatuses[moduleKey] = 'offline'
      if (isTransientSyncError(error)) {
        scheduleRetry(() => uploadLatestState(profileSlug))
      }
    } finally {
      isApplyingCloudState = false
      syncing = false
      if (retryAfterSync) {
        retryAfterSync = false
        scheduleUpload()
      }
    }
  }

  async function reconcileWithCloud(preferRemote = false): Promise<void> {
    const profileSlug = currentProfileSlug.value
    if (!profileSlug || !supabase || typeof navigator === 'undefined' || !navigator.onLine) {
      moduleStatuses[moduleKey] = 'offline'
      return
    }

    moduleStatuses[moduleKey] = 'saving'
    const startingGeneration = generation
    try {
      const scopedModuleKey = `${profileSlug}:${moduleKey}`
      const { data: canonicalData, error } = await supabase
        .from('app_state')
        .select('data, updated_at')
        .eq('profile_slug', profileSlug)
        .eq('module_key', scopedModuleKey)
        .maybeSingle()
      if (error) throw error
      if (currentProfileSlug.value !== profileSlug) return

      let remoteData = canonicalData
      if (!remoteData) {
        const { data: legacyData, error: legacyError } = await supabase
          .from('app_state')
          .select('data, updated_at')
          .eq('profile_slug', profileSlug)
          .like('module_key', `%:${moduleKey}`)
          .neq('module_key', scopedModuleKey)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (legacyError) throw legacyError
        remoteData = legacyData
      }
      if (currentProfileSlug.value !== profileSlug) return

      const scopedStorageKey = getProfileStorageKey(storageKey, profileSlug)
      if (!scopedStorageKey) return
      const hasLocalData = window.localStorage.getItem(scopedStorageKey) !== null
      const localTimestamp = window.localStorage.getItem(`${scopedStorageKey}:updated_at`)
      const remoteRow = isAppStateRow(remoteData) ? remoteData : null

      if (remoteRow && preferRemote && generation === startingGeneration) {
        await applyRemoteRow(remoteRow, profileSlug)
        return
      }

      if (
        remoteRow &&
        generation === startingGeneration &&
        !hasLocalData
      ) {
        await applyRemoteRow(remoteRow, profileSlug)
        return
      }

      if (
        remoteRow &&
        generation === startingGeneration &&
        localTimestamp &&
        Date.parse(remoteRow.updated_at) > Date.parse(localTimestamp)
      ) {
        await applyRemoteRow(remoteRow, profileSlug)
        return
      }

      await uploadLatestState(profileSlug)
    } catch (error) {
      console.error(`Unable to load ${moduleKey} from Supabase.`, error)
      moduleStatuses[moduleKey] = 'offline'
      if (isTransientSyncError(error)) {
        scheduleRetry(() => reconcileWithCloud(preferRemote))
      }
    }
  }

  async function applyRemoteRow(row: AppStateRow, profileSlug: string): Promise<void> {
    if (currentProfileSlug.value !== profileSlug) return
    isApplyingCloudState = true
    try {
      if (!applyCloudState(row.data)) {
        console.error(`Supabase returned invalid ${moduleKey} data; local data was kept.`)
        isApplyingCloudState = false
        void uploadLatestState()
        return
      }
      persistLocalState(profileSlug)
      writeLocalTimestamp(row.updated_at, profileSlug)
    } finally {
      isApplyingCloudState = false
    }
    await afterCloudSave?.(row.data, profileSlug)
    if (currentProfileSlug.value === profileSlug) moduleStatuses[moduleKey] = 'synced'
  }

  function start(): void {
    if (started || typeof window === 'undefined') return
    started = true
    void reconcileWithCloud()
  }

  function retry(): void {
    if (!started || !currentProfileSlug.value) return
    void reconcileWithCloud()
  }

  async function syncNow(): Promise<void> {
    const profileSlug = currentProfileSlug.value
    if (!profileSlug) {
      moduleStatuses[moduleKey] = 'offline'
      return
    }
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = undefined
    generation += 1
    persistLocalState(profileSlug)
    writeLocalTimestamp(new Date().toISOString(), profileSlug)
    await uploadLatestState(profileSlug)
  }

  async function flushPending(): Promise<void> {
    if (!debounceTimer) return
    clearTimeout(debounceTimer)
    debounceTimer = undefined
    await uploadLatestState()
  }

  syncControllers.add({ syncNow, flushPending, refresh: reconcileWithCloud })

  watch(currentProfileSlug, (profileSlug, previousSlug) => {
    if (!started || profileSlug === previousSlug) return
    generation += 1
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = undefined

    if (!profileSlug) {
      moduleStatuses[moduleKey] = 'offline'
      return
    }

    isApplyingCloudState = true
    try {
      if (!applyCloudState(loadState())) {
        console.error(`Unable to load local ${moduleKey} data for profile ${profileSlug}.`)
      }
    } finally {
      isApplyingCloudState = false
    }
    void reconcileWithCloud()
  })

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      if (retryTimer) clearTimeout(retryTimer)
      retryTimer = undefined
      retryAttempt = 0
      retry()
    })
    window.addEventListener('offline', () => {
      moduleStatuses[moduleKey] = 'offline'
    })
  }

  return { saveLocalState, start }
}
