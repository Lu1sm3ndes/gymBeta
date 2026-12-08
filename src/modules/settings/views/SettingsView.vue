<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  ChevronRight,
  CloudUpload,
  Download,
  LogOut,
  Plus,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-vue-next'
import { RouterLink } from 'vue-router'
import {
  authSession,
  profileSession,
  refreshProfileSession,
  signOutCurrentSession,
} from '../../../lib/auth'
import { getProfileStorageKey } from '../../../lib/profileData'
import {
  getCourseGradeSummary,
  isValidSettingsState,
  useSettingsStore,
  type DailyGoals,
  type Semester,
} from '../stores/useSettingsStore'
import {
  cloudSyncStatus,
  forceSyncAll,
} from '../../../lib/offlineSync'
import { STORAGE_KEY as SETTINGS_KEY } from '../stores/useSettingsStore'
import {
  isValidNutritionState,
  STORAGE_KEY as NUTRITION_KEY,
  useNutritionStore,
} from '../../nutrition/stores/useNutritionStore'
import {
  isValidWorkoutState,
  STORAGE_KEY as WORKOUT_KEY,
  useWorkoutStore,
} from '../../workout/stores/useWorkoutStore'
import {
  isValidTasksState,
  STORAGE_KEY as TASKS_KEY,
  useTasksStore,
} from '../../tasks/stores/useTasksStore'
import {
  isValidProgressState,
  STORAGE_KEY as PROGRESS_KEY,
  useProgressStore,
} from '../../progress/stores/useProgressStore'

const settings = useSettingsStore()
const nutrition = useNutritionStore()
const workout = useWorkoutStore()
const tasks = useTasksStore()
const progress = useProgressStore()
const currentAccountName = computed(() => profileSession.value?.displayName ?? 'Conta autenticada')
const isAdmin = computed(() => profileSession.value?.role === 'admin')
interface ManagedProfile {
  profile_slug: string
  display_name: string
  role: 'admin' | 'user'
  daily_goals: DailyGoals
  notes: string
}
const managedProfiles = ref<ManagedProfile[]>([])
const newUserName = ref('')
const newUserPassword = ref('')
const newUserGoals = ref<DailyGoals>({
  calories: 2000,
  protein: 150,
  carbs: 200,
  fat: 65,
})
const passwordDrafts = ref<Record<string, string>>({})
const adminGoalKeys = ['calories', 'protein', 'carbs', 'fat'] as const
const userManagementMessage = ref('')
const userManagementError = ref('')
const isManagingUsers = ref(false)
const syncMessage = ref('')
const currentPassword = ref('')
const newPassword = ref('')
const confirmNewPassword = ref('')
const passwordChangeMessage = ref('')
const passwordChangeError = ref('')
const isChangingPassword = ref(false)
const backupMessage = ref('')
const backupInput = ref<HTMLInputElement | null>(null)
const isSyncingNow = ref(false)
const syncStatusLabel = computed(() => {
  if (cloudSyncStatus.value === 'synced') return 'Sincronizado'
  if (cloudSyncStatus.value === 'saving') return 'A guardar'
  return 'Offline'
})
const syncStatusColor = computed(() => {
  if (cloudSyncStatus.value === 'synced') return 'bg-lime-300'
  if (cloudSyncStatus.value === 'saving') return 'bg-amber-300'
  return 'bg-zinc-500'
})
const newCourseNames = ref<Record<Semester, string>>({
  '1.º Semestre': '',
  '2.º Semestre': '',
})
const semesters: Semester[] = ['1.º Semestre', '2.º Semestre']
const courseMessage = ref('')
const isSigningOut = ref(false)
const equipmentDraft = ref('')
const equipmentError = ref('')
const isCopyingGym = ref(false)
const commercialEquipment = [
  'Halteres',
  'Barra e discos',
  'Polia / cabos',
  'Leg press',
  'Cadeira extensora',
  'Cadeira flexora',
  'Banco e barra de supino',
  'Máquina de remada',
  'Puxada alta',
  'Bicicleta estática',
  'Passadeira',
]
const backupKeys = [
  SETTINGS_KEY,
  NUTRITION_KEY,
  WORKOUT_KEY,
  TASKS_KEY,
  PROGRESS_KEY,
] as const

async function requestAdminUsers(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  body?: Record<string, unknown>,
): Promise<unknown> {
  const token = authSession.value?.access_token
  if (!token) throw new Error('A sessão expirou. Inicia sessão novamente.')
  const response = await fetch('/api/profile?action=admin-users', {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  let result: unknown
  try {
    result = await response.json()
  } catch (error) {
    throw new Error('O servidor devolveu uma resposta inválida.', { cause: error })
  }
  if (!response.ok) {
    const message =
      typeof result === 'object' &&
      result !== null &&
      'error' in result &&
      typeof result.error === 'string'
        ? result.error
        : 'Não foi possível gerir os utilizadores.'
    throw new Error(message)
  }
  return result
}

async function loadManagedProfiles(): Promise<void> {
  if (!isAdmin.value) return
  try {
    const result = await requestAdminUsers('GET')
    if (
      typeof result !== 'object' ||
      result === null ||
      !('profiles' in result) ||
      !Array.isArray(result.profiles)
    ) {
      throw new Error('O servidor devolveu uma lista de utilizadores inválida.')
    }
    managedProfiles.value = result.profiles as ManagedProfile[]
  } catch (error) {
    userManagementError.value =
      error instanceof Error ? error.message : 'Não foi possível carregar os utilizadores.'
  }
}

onMounted(() => {
  void loadManagedProfiles()
})

async function createManagedProfile(): Promise<void> {
  userManagementError.value = ''
  userManagementMessage.value = ''
  isManagingUsers.value = true
  try {
    await requestAdminUsers('POST', {
      name: newUserName.value,
      password: newUserPassword.value,
      dailyGoals: newUserGoals.value,
    })
    newUserName.value = ''
    newUserPassword.value = ''
    await loadManagedProfiles()
    userManagementMessage.value = 'Utilizador criado.'
  } catch (error) {
    userManagementError.value =
      error instanceof Error ? error.message : 'Não foi possível criar o utilizador.'
  } finally {
    isManagingUsers.value = false
  }
}

async function changeManagedPassword(profile: ManagedProfile): Promise<void> {
  userManagementError.value = ''
  userManagementMessage.value = ''
  isManagingUsers.value = true
  try {
    await requestAdminUsers('PUT', {
      profile_slug: profile.profile_slug,
      password: passwordDrafts.value[profile.profile_slug] ?? '',
    })
    passwordDrafts.value[profile.profile_slug] = ''
    if (profile.profile_slug === profileSession.value?.slug) await refreshProfileSession()
    userManagementMessage.value = `Password atualizada para ${profile.display_name}.`
  } catch (error) {
    userManagementError.value =
      error instanceof Error ? error.message : 'Não foi possível alterar a password.'
  } finally {
    isManagingUsers.value = false
  }
}

async function removeManagedProfile(profile: ManagedProfile): Promise<void> {
  if (!window.confirm(`Remover a conta de ${profile.display_name}? Esta ação não pode ser anulada.`)) {
    return
  }
  userManagementError.value = ''
  userManagementMessage.value = ''
  isManagingUsers.value = true
  try {
    await requestAdminUsers('DELETE', { profile_slug: profile.profile_slug })
    managedProfiles.value = managedProfiles.value.filter(
      (item) => item.profile_slug !== profile.profile_slug,
    )
    userManagementMessage.value = `Utilizador ${profile.display_name} removido.`
  } catch (error) {
    userManagementError.value =
      error instanceof Error ? error.message : 'Não foi possível remover o utilizador.'
  } finally {
    isManagingUsers.value = false
  }
}

function updateNewUserGoal(key: keyof DailyGoals, event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  const value = Number(input.value)
  if (Number.isFinite(value) && value >= 0) newUserGoals.value[key] = value
}

function updateGoal(key: keyof DailyGoals, event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return

  const value = Number(input.value)
  if (Number.isFinite(value) && value >= 0) settings.dailyGoals[key] = value
}

function updateWeight(key: 'currentWeight' | 'targetWeight', event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return

  const value = input.value === '' ? null : Number(input.value)
  if (value === null || (Number.isFinite(value) && value >= 0)) settings[key] = value
}

function addCourse(semester: Semester): void {
  if (!settings.addCourse(newCourseNames.value[semester], semester)) {
    courseMessage.value = 'Indica o nome da cadeira.'
    return
  }

  newCourseNames.value[semester] = ''
  courseMessage.value = `Cadeira adicionada ao ${semester.toLocaleLowerCase()}.`
}

function removeCourse(id: string, name: string): void {
  settings.removeCourse(id)
  courseMessage.value = `${name} removida.`
}

function chooseCommercialGym(): void {
  settings.gymName = 'Ginásio Comercial Padrão'
  settings.equipmentBrand = 'Equipamento variado'
  settings.equipment = [...commercialEquipment]
  settings.setGymConfigured(true)
  equipmentError.value = ''
}

function chooseCustomGym(): void {
  settings.gymName = ''
  settings.equipmentBrand = ''
  settings.equipment = []
  settings.setGymConfigured(true)
  equipmentError.value = ''
}

async function copyLuisGym(): Promise<void> {
  const profile = profileSession.value
  if (!profile?.slug || !profile.accessCode) {
    equipmentError.value = 'Inicia sessão para copiar o equipamento.'
    return
  }
  isCopyingGym.value = true
  equipmentError.value = ''
  try {
    const response = await fetch('/api/ai-tools', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'copy-gym-equipment',
        profileSlug: profile.slug,
        accessCode: profile.accessCode,
      }),
    })
    let result: unknown
    try {
      result = await response.json()
    } catch (error) {
      throw new Error('O servidor devolveu uma resposta inválida.', { cause: error })
    }
    if (
      !response.ok ||
      typeof result !== 'object' ||
      result === null ||
      !('gymName' in result) ||
      typeof result.gymName !== 'string' ||
      !('equipmentBrand' in result) ||
      typeof result.equipmentBrand !== 'string' ||
      !('equipment' in result) ||
      !Array.isArray(result.equipment) ||
      !result.equipment.every((item: unknown) => typeof item === 'string')
    ) {
      const message =
        typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string'
          ? result.error
          : 'Não foi possível carregar o equipamento do perfil luis.'
      throw new Error(message)
    }
    settings.gymName = result.gymName
    settings.equipmentBrand = result.equipmentBrand
    settings.equipment = [...new Set(result.equipment.map((item: string) => item.trim()).filter(Boolean))]
    settings.setGymConfigured(true)
  } catch (error) {
    equipmentError.value =
      error instanceof Error ? error.message : 'Não foi possível copiar o equipamento.'
  } finally {
    isCopyingGym.value = false
  }
}

function addGymEquipment(): void {
  equipmentError.value = ''
  try {
    settings.addEquipment(equipmentDraft.value)
    equipmentDraft.value = ''
    settings.setGymConfigured(true)
  } catch (error) {
    equipmentError.value = error instanceof Error ? error.message : 'Não foi possível adicionar equipamento.'
  }
}

function updateAssessment(
  courseId: string,
  assessmentId: string,
  field: 'name' | 'weight' | 'grade',
  event: Event,
): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  try {
    const value =
      field === 'name'
        ? input.value
        : field === 'weight'
          ? Number(input.value)
          : input.value === ''
            ? null
            : Number(input.value)
    settings.updateAssessment(courseId, assessmentId, { [field]: value })
    courseMessage.value = ''
  } catch (error) {
    courseMessage.value = error instanceof Error ? error.message : 'Não foi possível atualizar a avaliação.'
  }
}

async function synchronizeNow(): Promise<void> {
  isSyncingNow.value = true
  syncMessage.value = ''
  try {
    await forceSyncAll()
    syncMessage.value =
      cloudSyncStatus.value === 'synced'
        ? 'Sincronização concluída.'
        : 'Não foi possível sincronizar. Verifica a ligação e a configuração Supabase.'
  } catch (error) {
    syncMessage.value =
      error instanceof Error ? error.message : 'Não foi possível sincronizar agora.'
  } finally {
    isSyncingNow.value = false
  }
}

async function changeOwnPassword(): Promise<void> {
  passwordChangeError.value = ''
  passwordChangeMessage.value = ''
  if (newPassword.value !== confirmNewPassword.value) {
    passwordChangeError.value = 'As palavras-passe novas não coincidem.'
    return
  }

  const token = authSession.value?.access_token
  if (!token) {
    passwordChangeError.value = 'A sessão expirou. Inicia sessão novamente.'
    return
  }

  isChangingPassword.value = true
  let passwordWasUpdated = false
  try {
    const response = await fetch('/api/profile?action=change-password', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        currentPassword: currentPassword.value,
        newPassword: newPassword.value,
      }),
    })
    let result: unknown
    try {
      result = await response.json()
    } catch (error) {
      throw new Error('O servidor devolveu uma resposta inválida.', { cause: error })
    }
    if (!response.ok) {
      const message =
        typeof result === 'object' &&
        result !== null &&
        'error' in result &&
        typeof result.error === 'string'
          ? result.error
          : 'Não foi possível alterar a palavra-passe.'
      throw new Error(message)
    }

    passwordWasUpdated = true
    await refreshProfileSession()
    passwordChangeMessage.value = 'Palavra-passe atualizada.'
  } catch (error) {
    passwordChangeError.value =
      passwordWasUpdated
        ? 'A palavra-passe foi alterada, mas não foi possível atualizar as credenciais da sessão.'
        : error instanceof Error
          ? error.message
          : 'Não foi possível alterar a palavra-passe.'
  } finally {
    currentPassword.value = ''
    newPassword.value = ''
    confirmNewPassword.value = ''
    isChangingPassword.value = false
  }
}

async function signOut(): Promise<void> {
  isSigningOut.value = true
  try {
    await signOutCurrentSession()
  } finally {
    isSigningOut.value = false
  }
}

function exportBackup(): void {
  try {
    const backup = {
      format: 'gym-macro-tracker-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      states: {
        settings: {
          gymName: settings.gymName,
          equipmentBrand: settings.equipmentBrand,
          equipment: settings.equipment,
          gymConfigured: settings.gymConfigured,
          dailyGoals: settings.dailyGoals,
          currentWeight: settings.currentWeight,
          targetWeight: settings.targetWeight,
          coachNotes: settings.coachNotes,
          courses: settings.courses,
        },
        nutrition: { foods: nutrition.foods, entries: nutrition.entries },
        workout: {
          routines: workout.routines,
          selectedRoutineId: workout.selectedRoutineId,
          sessions: workout.sessions,
          activeSession: workout.activeSession,
        },
        tasks: tasks.exportState(),
        progress: { weighIns: progress.weighIns, goals: progress.goals },
      },
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `gym-macro-tracker-${new Date().toISOString().slice(0, 10)}.json`
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    backupMessage.value = 'Cópia de segurança exportada.'
  } catch (error) {
    console.error('Unable to export the app backup.', error)
    backupMessage.value = 'Não foi possível exportar a cópia de segurança.'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isValidBackup(value: unknown): value is Record<string, unknown> {
  if (
    !isRecord(value) ||
    value.format !== 'gym-macro-tracker-backup' ||
    value.version !== 1 ||
    !isRecord(value.states)
  ) {
    return false
  }

  const states = value.states
  return (
    isValidSettingsState(states.settings) &&
    isValidNutritionState(states.nutrition) &&
    isValidWorkoutState(states.workout) &&
    isValidTasksState(states.tasks) &&
    isValidProgressState(states.progress)
  )
}

async function importBackup(event: Event): Promise<void> {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  const file = input.files?.[0]
  if (!file) return

  try {
    const parsed: unknown = JSON.parse(await file.text())
    if (!isValidBackup(parsed) || !isRecord(parsed.states)) {
      throw new Error('O ficheiro não é uma cópia válida desta aplicação.')
    }
    if (!window.confirm('Substituir todos os dados atuais pelos dados desta cópia?')) return

    const stateByKey = new Map<string, unknown>([
      [getRequiredProfileStorageKey(SETTINGS_KEY), parsed.states.settings],
      [getRequiredProfileStorageKey(NUTRITION_KEY), parsed.states.nutrition],
      [getRequiredProfileStorageKey(WORKOUT_KEY), parsed.states.workout],
      [getRequiredProfileStorageKey(TASKS_KEY), parsed.states.tasks],
      [getRequiredProfileStorageKey(PROGRESS_KEY), parsed.states.progress],
    ])
    const storedKeys = backupKeys.flatMap((key) => {
      const scopedKey = getRequiredProfileStorageKey(key)
      return [scopedKey, `${scopedKey}:updated_at`]
    })
    const originalValues = new Map(
      storedKeys.map((key) => [key, window.localStorage.getItem(key)] as const),
    )
    const timestamp = new Date().toISOString()
    try {
      for (const [key, state] of stateByKey) {
        window.localStorage.setItem(key, JSON.stringify(state))
        window.localStorage.setItem(`${key}:updated_at`, timestamp)
      }
    } catch (error) {
      for (const key of storedKeys) {
        const original = originalValues.get(key)
        if (original === null || original === undefined) window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, original)
      }
      throw error
    }

    backupMessage.value = 'Cópia importada. A aplicação vai reiniciar para carregar os dados.'
    window.location.reload()
  } catch (error) {
    console.error('Unable to import the app backup.', error)
    backupMessage.value =
      error instanceof Error ? error.message : 'Não foi possível importar a cópia.'
  } finally {
    input.value = ''
  }
}

function getRequiredProfileStorageKey(baseKey: string): string {
  const key = getProfileStorageKey(baseKey)
  if (!key) throw new Error('Inicia sessão antes de importar uma cópia de segurança.')
  return key
}
</script>

<template>
  <section class="space-y-6">
    <header>
      <RouterLink
        to="/dashboard"
        class="text-sm font-medium text-lime-300 transition hover:text-lime-200"
      >
        Voltar a Hoje
      </RouterLink>
      <h1 class="mt-4 text-3xl font-semibold tracking-tight">Definições</h1>
      <p class="mt-2 text-sm text-zinc-500">
        As alterações são guardadas automaticamente neste dispositivo.
      </p>
    </header>

    <section
      aria-labelledby="account-session-title"
      class="space-y-3 rounded-3xl border border-zinc-800 bg-zinc-900 p-5"
    >
      <div>
        <h2 id="account-session-title" class="text-lg font-semibold">Conta privada</h2>
        <p class="mt-1 text-sm text-zinc-400">{{ currentAccountName }}</p>
        <p class="mt-1 text-sm text-zinc-500">
          Para mudar de conta, termina a sessão e entra com outro nome.
        </p>
      </div>
      <p
        role="status"
        aria-live="polite"
        class="inline-flex items-center gap-2 self-start rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-400"
      >
        <span class="h-1.5 w-1.5 rounded-full" :class="syncStatusColor" />
        {{ syncStatusLabel }}
      </p>
      <button
        type="button"
        :disabled="isSyncingNow"
        class="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 px-3 py-3 text-sm font-medium text-zinc-300 disabled:opacity-50"
        @click="synchronizeNow"
      >
        <CloudUpload :size="17" />
        {{ isSyncingNow ? 'A sincronizar…' : 'Forçar Sincronização Agora' }}
      </button>
      <p v-if="syncMessage" role="status" aria-live="polite" class="text-sm text-zinc-400">
        {{ syncMessage }}
      </p>
      <details class="rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
        <summary class="cursor-pointer text-sm font-medium text-zinc-200">
          Alterar palavra-passe
        </summary>
        <form class="mt-4 space-y-3" @submit.prevent="changeOwnPassword">
          <label class="block min-w-0 space-y-1.5">
            <span class="text-xs text-zinc-400">Palavra-passe atual</span>
            <input
              v-model="currentPassword"
              type="password"
              required
              maxlength="128"
              autocomplete="current-password"
              class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base outline-none focus:border-lime-300"
            />
          </label>
          <label class="block min-w-0 space-y-1.5">
            <span class="text-xs text-zinc-400">Nova palavra-passe</span>
            <input
              v-model="newPassword"
              type="password"
              required
              minlength="8"
              maxlength="128"
              autocomplete="new-password"
              class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base outline-none focus:border-lime-300"
            />
          </label>
          <label class="block min-w-0 space-y-1.5">
            <span class="text-xs text-zinc-400">Confirmar nova palavra-passe</span>
            <input
              v-model="confirmNewPassword"
              type="password"
              required
              minlength="8"
              maxlength="128"
              autocomplete="new-password"
              class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base outline-none focus:border-lime-300"
            />
          </label>
          <p v-if="passwordChangeError" role="alert" class="text-sm text-red-300">
            {{ passwordChangeError }}
          </p>
          <p v-if="passwordChangeMessage" role="status" class="text-sm text-lime-200">
            {{ passwordChangeMessage }}
          </p>
          <button
            type="submit"
            :disabled="isChangingPassword"
            class="flex min-h-11 w-full items-center justify-center rounded-xl bg-lime-300 px-4 py-2.5 text-sm font-semibold text-zinc-950 disabled:opacity-50"
          >
            {{ isChangingPassword ? 'A atualizar…' : 'Guardar nova palavra-passe' }}
          </button>
        </form>
      </details>
      <button
        type="button"
        :disabled="isSigningOut"
        class="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 px-3 py-3 text-sm font-medium text-zinc-300 transition hover:border-red-400/50 hover:text-red-200 disabled:opacity-50"
        @click="signOut"
      >
        <LogOut :size="17" />
        {{ isSigningOut ? 'A terminar sessão…' : 'Sair / Trocar conta' }}
      </button>
    </section>

    <section
      v-if="isAdmin"
      aria-labelledby="user-management-title"
      class="min-w-0 space-y-4 rounded-3xl border border-lime-300/20 bg-zinc-900 p-4 sm:p-5"
    >
      <div>
        <h2 id="user-management-title" class="text-lg font-semibold">Gestão de Utilizadores</h2>
        <p class="mt-1 text-sm text-zinc-500">
          Cria contas privadas e gere as palavras-passe e metas iniciais.
        </p>
      </div>

      <form class="min-w-0 space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-3 sm:p-4" @submit.prevent="createManagedProfile">
        <h3 class="text-sm font-semibold text-zinc-200">Criar utilizador</h3>
        <div class="grid min-w-0 gap-3 sm:grid-cols-2">
          <label class="min-w-0 space-y-1.5">
            <span class="text-xs text-zinc-400">Nome</span>
            <input
              v-model="newUserName"
              type="text"
              required
              maxlength="64"
              autocomplete="off"
              class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base outline-none focus:border-lime-300"
            />
          </label>
          <label class="min-w-0 space-y-1.5">
            <span class="text-xs text-zinc-400">Password</span>
            <input
              v-model="newUserPassword"
              type="password"
              required
              minlength="8"
              maxlength="128"
              autocomplete="new-password"
              class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base outline-none focus:border-lime-300"
            />
          </label>
        </div>

        <p class="text-xs font-medium text-zinc-400">Metas iniciais</p>
        <div class="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
          <label v-for="goal in adminGoalKeys" :key="goal" class="min-w-0 space-y-1">
            <span class="text-xs text-zinc-500">{{ goal === 'calories' ? 'kcal' : goal === 'protein' ? 'Proteína (g)' : goal === 'carbs' ? 'Hidratos (g)' : 'Gordura (g)' }}</span>
            <input
              :value="newUserGoals[goal]"
              type="number"
              inputmode="decimal"
              min="0"
              step="1"
              class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2.5 text-base tabular-nums outline-none focus:border-lime-300"
              @input="updateNewUserGoal(goal, $event)"
            />
          </label>
        </div>
        <button
          type="submit"
          :disabled="isManagingUsers"
          class="min-h-11 w-full rounded-xl bg-lime-300 px-4 py-2.5 text-sm font-semibold text-zinc-950 disabled:opacity-50"
        >
          Criar conta
        </button>
      </form>

      <div class="space-y-3">
        <h3 class="text-sm font-semibold text-zinc-200">Contas existentes</h3>
        <p v-if="!managedProfiles.length" class="text-sm text-zinc-500">
          Ainda não existem contas para apresentar.
        </p>
        <article
          v-for="profile in managedProfiles"
          :key="profile.profile_slug"
          class="min-w-0 space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-3 sm:p-4"
        >
          <div class="flex min-w-0 items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="break-words font-medium text-zinc-100">{{ profile.display_name }}</p>
              <p class="mt-0.5 break-all font-mono text-xs text-zinc-500">
                {{ profile.profile_slug }} · {{ profile.role }}
              </p>
            </div>
            <button
              v-if="profile.role !== 'admin'"
              type="button"
              :disabled="isManagingUsers"
              :aria-label="`Remover ${profile.display_name}`"
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-red-400/10 hover:text-red-300 disabled:opacity-50"
              @click="removeManagedProfile(profile)"
            >
              <Trash2 :size="17" />
            </button>
          </div>
          <p class="break-words text-xs text-zinc-400">
            Metas: {{ profile.daily_goals.calories }} kcal · P {{ profile.daily_goals.protein }} g ·
            HC {{ profile.daily_goals.carbs }} g · G {{ profile.daily_goals.fat }} g
          </p>
          <div class="flex min-w-0 gap-2">
            <input
              v-model="passwordDrafts[profile.profile_slug]"
              type="password"
              minlength="8"
              maxlength="128"
              autocomplete="new-password"
              :aria-label="`Nova password para ${profile.display_name}`"
              placeholder="Nova password"
              class="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base outline-none focus:border-lime-300"
            />
            <button
              type="button"
              :disabled="isManagingUsers || !passwordDrafts[profile.profile_slug]"
              class="shrink-0 rounded-lg border border-zinc-700 px-3 py-2 text-sm font-medium text-zinc-300 disabled:opacity-40"
              @click="changeManagedPassword(profile)"
            >
              Guardar
            </button>
          </div>
        </article>
      </div>
      <p v-if="userManagementMessage" role="status" aria-live="polite" class="text-sm text-lime-200">
        {{ userManagementMessage }}
      </p>
      <p v-if="userManagementError" role="alert" class="text-sm text-red-300">
        {{ userManagementError }}
      </p>
    </section>

    <section aria-labelledby="backup-title" class="space-y-3 rounded-3xl border border-zinc-800 bg-zinc-900 p-5">
      <div>
        <h2 id="backup-title" class="text-lg font-semibold">Cópia de segurança</h2>
        <p class="mt-1 text-sm text-zinc-500">Exporta ou restaura os dados das cinco áreas da app.</p>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-zinc-700 px-3 py-3 text-sm font-medium text-zinc-300"
          @click="exportBackup"
        >
          <Download :size="16" /> Exportar JSON
        </button>
        <button
          type="button"
          class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-zinc-700 px-3 py-3 text-sm font-medium text-zinc-300"
          @click="backupInput?.click()"
        >
          <Upload :size="16" /> Importar JSON
        </button>
      </div>
      <input
        ref="backupInput"
        type="file"
        accept="application/json,.json"
        class="hidden"
        @change="importBackup"
      />
      <p v-if="backupMessage" role="status" aria-live="polite" class="text-sm text-zinc-400">
        {{ backupMessage }}
      </p>
    </section>

    <div class="flex items-center gap-4 rounded-3xl border border-zinc-800 bg-zinc-900 p-5">
      <span
        class="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800 text-zinc-300"
      >
        <UserRound :size="21" />
      </span>
      <div>
        <p class="font-semibold">Objetivos pessoais</p>
        <p class="mt-1 text-sm text-zinc-500">Ajusta as tuas metas diárias e de peso.</p>
      </div>
    </div>

    <section aria-labelledby="daily-goals-title" class="space-y-4">
      <div>
        <h2 id="daily-goals-title" class="text-lg font-semibold">Metas diárias</h2>
        <p class="mt-1 text-sm text-zinc-500">Calorias e macronutrientes</p>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Calorias (kcal)</span>
          <input
            type="number"
            min="0"
            step="50"
            :value="settings.dailyGoals.calories"
            class="w-full bg-transparent text-xl font-semibold outline-none"
            @input="updateGoal('calories', $event)"
          />
        </label>
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Proteína (g)</span>
          <input
            type="number"
            min="0"
            step="5"
            :value="settings.dailyGoals.protein"
            class="w-full bg-transparent text-xl font-semibold outline-none"
            @input="updateGoal('protein', $event)"
          />
        </label>
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Hidratos (g)</span>
          <input
            type="number"
            min="0"
            step="5"
            :value="settings.dailyGoals.carbs"
            class="w-full bg-transparent text-xl font-semibold outline-none"
            @input="updateGoal('carbs', $event)"
          />
        </label>
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Gordura (g)</span>
          <input
            type="number"
            min="0"
            step="5"
            :value="settings.dailyGoals.fat"
            class="w-full bg-transparent text-xl font-semibold outline-none"
            @input="updateGoal('fat', $event)"
          />
        </label>
      </div>
    </section>

    <section aria-labelledby="weight-goals-title" class="space-y-4">
      <div>
        <h2 id="weight-goals-title" class="text-lg font-semibold">Peso</h2>
        <p class="mt-1 text-sm text-zinc-500">Define o teu peso atual e o teu objetivo.</p>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Peso atual (kg)</span>
          <input
            type="number"
            min="0"
            step="0.1"
            :value="settings.currentWeight ?? ''"
            placeholder="—"
            class="w-full bg-transparent text-xl font-semibold outline-none placeholder:text-zinc-600"
            @input="updateWeight('currentWeight', $event)"
          />
        </label>
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Peso alvo (kg)</span>
          <input
            type="number"
            min="0"
            step="0.1"
            :value="settings.targetWeight ?? ''"
            placeholder="—"
            class="w-full bg-transparent text-xl font-semibold outline-none placeholder:text-zinc-600"
            @input="updateWeight('targetWeight', $event)"
          />
        </label>
      </div>
    </section>

    <section aria-labelledby="coach-notes-title" class="space-y-4">
      <div>
        <h2 id="coach-notes-title" class="text-lg font-semibold">Notas e restrições para o Coach IA</h2>
        <p class="mt-1 text-sm text-zinc-500">
          Objetivo, preferências e limitações físicas a respeitar nas recomendações.
        </p>
      </div>
      <label class="block space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <span class="sr-only">Notas e restrições para o Coach IA</span>
        <textarea
          v-model="settings.coachNotes"
          rows="4"
          maxlength="1000"
          placeholder="Ex.: objetivo de peso, mobilidade limitada do tornozelo, evitar agachamentos abaixo da paralela..."
          class="w-full resize-y bg-transparent text-sm leading-6 outline-none placeholder:text-zinc-600"
        />
      </label>
    </section>

    <section aria-labelledby="gym-profile-title" class="space-y-4">
      <div>
        <h2 id="gym-profile-title" class="text-lg font-semibold">Perfil do ginásio</h2>
        <p class="mt-1 text-sm text-zinc-500">Este contexto aparece junto ao teu treino.</p>
      </div>
      <div v-if="!settings.gymConfigured" class="grid gap-3">
        <button
          type="button"
          class="min-w-0 rounded-2xl border border-lime-300/30 bg-lime-300/10 p-4 text-left transition hover:border-lime-300"
          @click="chooseCommercialGym"
        >
          <span class="block font-semibold text-lime-200">Ginásio Comercial Padrão</span>
          <span class="mt-1 block text-sm text-zinc-400">
            Pré-carrega halteres, barra, cabos, máquinas de pernas e cardio.
          </span>
        </button>
        <button
          type="button"
          :disabled="isCopyingGym"
          class="min-w-0 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-left transition hover:border-zinc-600 disabled:opacity-50"
          @click="copyLuisGym"
        >
          <span class="block font-semibold">Mesmo ginásio que o luis (Copiar equipamento)</span>
          <span class="mt-1 block text-sm text-zinc-400">
            {{ isCopyingGym ? 'A copiar…' : 'Copia uma lista independente; o histórico continua separado.' }}
          </span>
        </button>
        <button
          type="button"
          class="min-w-0 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-left transition hover:border-zinc-600"
          @click="chooseCustomGym"
        >
          <span class="block font-semibold">Personalizado / Começar do zero</span>
          <span class="mt-1 block text-sm text-zinc-400">Define o teu ginásio e adiciona o equipamento manualmente.</span>
        </button>
      </div>
      <p v-if="equipmentError" role="alert" class="text-sm text-red-300">{{ equipmentError }}</p>
      <label class="block space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <span class="block text-sm text-zinc-400">Ginásio</span>
        <input
          v-model="settings.gymName"
          type="text"
          maxlength="80"
          class="w-full bg-transparent text-base font-medium outline-none"
        />
      </label>
      <label class="block space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <span class="block text-sm text-zinc-400">Marca do equipamento</span>
        <input
          v-model="settings.equipmentBrand"
          type="text"
          maxlength="60"
          class="w-full bg-transparent text-base font-medium outline-none"
        />
        <span class="block text-xs text-zinc-500">
          Indica a marca principal ou deixa em branco para um ginásio personalizado.
        </span>
      </label>
      <div class="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div>
          <h3 class="text-sm font-semibold">Equipamento disponível</h3>
          <p class="mt-1 text-xs text-zinc-500">
            O gerador de treinos usa apenas esta lista e o equipamento das rotinas deste perfil.
          </p>
        </div>
        <form class="flex min-w-0 gap-2" @submit.prevent="addGymEquipment">
          <input
            v-model="equipmentDraft"
            type="text"
            maxlength="80"
            aria-label="Adicionar equipamento"
            placeholder="Ex.: Polia dupla"
            class="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-lime-300"
          />
          <button type="submit" aria-label="Adicionar equipamento" class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-800 text-lime-300">
            <Plus :size="18" />
          </button>
        </form>
        <ul v-if="settings.equipment.length" class="flex flex-wrap gap-2">
          <li
            v-for="item in settings.equipment"
            :key="item"
            class="inline-flex max-w-full items-center gap-2 rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-300"
          >
            <span class="break-words">{{ item }}</span>
            <button type="button" :aria-label="`Remover ${item}`" class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:text-red-300" @click="settings.removeEquipment(item)">
              <Trash2 :size="13" />
            </button>
          </li>
        </ul>
        <p v-else class="text-xs text-zinc-500">Ainda não foi adicionado equipamento.</p>
      </div>
    </section>

    <section aria-labelledby="courses-title" class="space-y-4">
      <div>
        <h2 id="courses-title" class="text-lg font-semibold">Cadeiras</h2>
        <p class="mt-1 text-sm text-zinc-500">
          Organizadas por semestre. Altera os nomes e os métodos de avaliação quando quiseres.
        </p>
      </div>
      <p v-if="courseMessage" aria-live="polite" class="text-sm text-zinc-400">
        {{ courseMessage }}
      </p>
      <section
        v-for="semester in semesters"
        :key="semester"
        :aria-label="semester"
        class="space-y-3"
      >
        <h3 class="text-sm font-semibold text-zinc-300">{{ semester }}</h3>
        <ul
          v-if="settings.courses.some((course) => course.semester === semester)"
          class="space-y-3"
        >
          <li
            v-for="course in settings.courses.filter((item) => item.semester === semester)"
            :key="course.id"
            class="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
          >
            <div class="flex items-center gap-2">
              <input
                v-model="course.name"
                type="text"
                maxlength="60"
                :aria-label="`Nome da cadeira (${semester})`"
                class="min-w-0 flex-1 rounded-lg bg-zinc-950 px-3 py-2 text-sm font-medium outline-none focus:ring-1 focus:ring-lime-300"
              />
              <button
                type="button"
                :aria-label="`Remover ${course.name}`"
                class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-red-400/10 hover:text-red-300"
                @click="removeCourse(course.id, course.name)"
              >
                <Trash2 :size="17" />
              </button>
            </div>
            <label class="block space-y-2">
              <span class="text-xs text-zinc-500">Método de avaliação</span>
              <input
                v-model="course.evaluationMethod"
                type="text"
                maxlength="80"
                placeholder="Exame Final, Avaliação Contínua, Projeto + Teste..."
                :aria-label="`Método de avaliação de ${course.name}`"
                class="w-full rounded-lg bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:ring-1 focus:ring-lime-300"
              />
            </label>
            <div class="space-y-2 border-t border-zinc-800 pt-3">
              <div class="flex items-center justify-between gap-2">
                <p class="text-xs font-medium text-zinc-400">Elementos de avaliação · escala 0–20</p>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 text-xs font-medium text-lime-300"
                  @click="settings.addAssessment(course.id)"
                >
                  <Plus :size="14" /> Elemento
                </button>
              </div>
              <div class="grid grid-cols-[minmax(0,1fr)_4.5rem_4rem_2.75rem] gap-2 px-2 text-[10px] text-zinc-500">
                <span>Elemento</span>
                <span>Peso (%)</span>
                <span>Nota</span>
                <span class="sr-only">Ações</span>
              </div>
              <div
                v-for="assessment in course.assessments"
                :key="assessment.id"
                class="grid grid-cols-[minmax(0,1fr)_4.5rem_4rem_2.75rem] items-center gap-2"
              >
                <input
                  :value="assessment.name"
                  type="text"
                  maxlength="60"
                  :aria-label="`Nome do elemento de avaliação de ${course.name}`"
                  class="min-w-0 rounded-lg bg-zinc-950 px-2 py-2 text-xs outline-none focus:ring-1 focus:ring-lime-300"
                  @change="updateAssessment(course.id, assessment.id, 'name', $event)"
                />
                <label class="sr-only" :for="`weight-${assessment.id}`">Ponderação (%)</label>
                <input
                  :id="`weight-${assessment.id}`"
                  :value="assessment.weight"
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  :aria-label="`Ponderação de ${assessment.name} em percentagem`"
                  class="w-full rounded-lg bg-zinc-950 px-2 py-2 text-xs outline-none focus:ring-1 focus:ring-lime-300"
                  @change="updateAssessment(course.id, assessment.id, 'weight', $event)"
                />
                <label class="sr-only" :for="`grade-${assessment.id}`">Nota em 20 valores</label>
                <input
                  :id="`grade-${assessment.id}`"
                  :value="assessment.grade ?? ''"
                  type="number"
                  min="0"
                  max="20"
                  step="0.1"
                  placeholder="—"
                  :aria-label="`Nota de ${assessment.name} em 20 valores`"
                  class="w-full rounded-lg bg-zinc-950 px-2 py-2 text-xs outline-none focus:ring-1 focus:ring-lime-300"
                  @change="updateAssessment(course.id, assessment.id, 'grade', $event)"
                />
                <button
                  type="button"
                  :aria-label="`Remover ${assessment.name}`"
                  class="flex h-11 w-11 items-center justify-center rounded-full text-zinc-500 hover:text-red-300"
                  @click="settings.removeAssessment(course.id, assessment.id)"
                >
                  <Trash2 :size="14" />
                </button>
              </div>
              <p v-if="course.assessments.length" class="text-[11px] text-zinc-500">
                Total: {{ course.assessments.reduce((sum, item) => sum + item.weight, 0) }}% ·
                Nota garantida: {{ getCourseGradeSummary(course).guaranteed.toFixed(1) }}/20
              </p>
            </div>
          </li>
        </ul>
        <p
          v-else
          class="rounded-xl border border-dashed border-zinc-800 px-4 py-3 text-sm text-zinc-500"
        >
          Ainda sem cadeiras neste semestre.
        </p>
        <form class="flex gap-2" @submit.prevent="addCourse(semester)">
          <input
            v-model="newCourseNames[semester]"
            type="text"
            maxlength="60"
            :placeholder="`Nova cadeira — ${semester}`"
            :aria-label="`Nova cadeira (${semester})`"
            class="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm outline-none transition placeholder:text-zinc-600 focus:border-lime-300"
          />
          <button
            type="submit"
            class="rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-lime-200"
          >
            Adicionar
          </button>
        </form>
      </section>
    </section>

    <RouterLink
      to="/dashboard"
      class="flex items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-4 text-sm font-medium transition hover:border-zinc-700"
    >
      Voltar ao resumo de hoje
      <ChevronRight class="text-zinc-500" :size="18" />
    </RouterLink>
  </section>
</template>
