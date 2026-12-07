import { computed, reactive } from 'vue'
import { getAnonymousUserId, isSupabaseConfigured, supabase } from './supabase'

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
  getState: () => T
  applyCloudState: (value: unknown) => boolean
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
  userId: string,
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
            const fileName = `${userId}/${moduleKey}/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`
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
  const { moduleKey, storageKey, getState, applyCloudState } = options
  const timestampKey = `${storageKey}:updated_at`
  let generation = 0
  let isApplyingCloudState = false
  let started = false
  let syncing = false
  let retryAfterSync = false
  let debounceTimer: ReturnType<typeof setTimeout> | undefined
  let scopedModuleKey: string | undefined

  function writeLocalTimestamp(timestamp: string): void {
    try {
      window.localStorage.setItem(timestampKey, timestamp)
    } catch (error) {
      console.error(`Unable to save ${moduleKey} local sync timestamp.`, error)
    }
  }

  function persistLocalState(): void {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(getState()))
    } catch (error) {
      console.error(`Unable to save ${moduleKey} data to localStorage.`, error)
    }
  }

  function scheduleUpload(): void {
    if (debounceTimer) clearTimeout(debounceTimer)
    moduleStatuses[moduleKey] = 'saving'
    debounceTimer = setTimeout(() => {
      debounceTimer = undefined
      void uploadLatestState()
    }, 800)
  }

  function saveLocalState(): void {
    if (typeof window === 'undefined' || isApplyingCloudState) return
    generation += 1
    persistLocalState()
    writeLocalTimestamp(new Date().toISOString())
    scheduleUpload()
  }

  async function uploadLatestState(): Promise<void> {
    if (!supabase || typeof navigator === 'undefined' || !navigator.onLine) {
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
      const userId = await getAnonymousUserId()
      scopedModuleKey ??= `${userId}:${moduleKey}`
      const stateSnapshot = cloneState(getState())
      const replacements = await uploadEmbeddedPhotos(stateSnapshot, userId, moduleKey)
      if (generation !== uploadGeneration) {
        scheduleUpload()
        return
      }

      if (replacements.size) {
        isApplyingCloudState = true
        replacePhotoData(getState(), replacements)
        persistLocalState()
        isApplyingCloudState = false
      }

      const updatedAt = new Date().toISOString()
      const { data, error } = await supabase
        .from('app_state')
        .upsert(
          { module_key: scopedModuleKey, data: cloneState(getState()), updated_at: updatedAt },
          { onConflict: 'module_key' },
        )
        .select('updated_at')
        .single()
      if (error) throw error

      if (generation === uploadGeneration) {
        writeLocalTimestamp(data.updated_at)
        moduleStatuses[moduleKey] = 'synced'
      } else {
        scheduleUpload()
      }
    } catch (error) {
      console.error(`Unable to synchronize ${moduleKey} with Supabase.`, error)
      moduleStatuses[moduleKey] = 'offline'
    } finally {
      isApplyingCloudState = false
      syncing = false
      if (retryAfterSync) {
        retryAfterSync = false
        scheduleUpload()
      }
    }
  }

  async function reconcileWithCloud(): Promise<void> {
    if (!supabase || typeof navigator === 'undefined' || !navigator.onLine) {
      moduleStatuses[moduleKey] = 'offline'
      return
    }

    moduleStatuses[moduleKey] = 'saving'
    const startingGeneration = generation
    try {
      const userId = await getAnonymousUserId()
      scopedModuleKey = `${userId}:${moduleKey}`
      const { data, error } = await supabase
        .from('app_state')
        .select('data, updated_at')
        .eq('module_key', scopedModuleKey)
        .maybeSingle()
      if (error) throw error

      const hasLocalData = window.localStorage.getItem(storageKey) !== null
      const localTimestamp = window.localStorage.getItem(timestampKey)
      const remoteRow = isAppStateRow(data) ? data : null

      if (
        remoteRow &&
        generation === startingGeneration &&
        !hasLocalData
      ) {
        applyRemoteRow(remoteRow)
        return
      }

      if (
        remoteRow &&
        generation === startingGeneration &&
        localTimestamp &&
        Date.parse(remoteRow.updated_at) > Date.parse(localTimestamp)
      ) {
        applyRemoteRow(remoteRow)
        return
      }

      await uploadLatestState()
    } catch (error) {
      console.error(`Unable to load ${moduleKey} from Supabase.`, error)
      moduleStatuses[moduleKey] = 'offline'
    }
  }

  function applyRemoteRow(row: AppStateRow): void {
    isApplyingCloudState = true
    try {
      if (!applyCloudState(row.data)) {
        console.error(`Supabase returned invalid ${moduleKey} data; local data was kept.`)
        isApplyingCloudState = false
        void uploadLatestState()
        return
      }
      persistLocalState()
      writeLocalTimestamp(row.updated_at)
      moduleStatuses[moduleKey] = 'synced'
    } finally {
      isApplyingCloudState = false
    }
  }

  function start(): void {
    if (started || typeof window === 'undefined') return
    started = true
    void reconcileWithCloud()
  }

  function retry(): void {
    if (!started) return
    void reconcileWithCloud()
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', retry)
    window.addEventListener('offline', () => {
      moduleStatuses[moduleKey] = 'offline'
    })
  }

  return { saveLocalState, start }
}
