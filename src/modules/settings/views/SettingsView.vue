<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronRight, CloudUpload, Copy, Download, Plus, Trash2, Upload, UserRound } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'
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
  refreshSyncAll,
} from '../../../lib/offlineSync'
import { profileSyncKey, setProfileSyncKey } from '../../../lib/supabase'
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
const syncKeyDraft = ref(profileSyncKey.value)
const syncMessage = ref('')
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
const backupKeys = [
  SETTINGS_KEY,
  NUTRITION_KEY,
  WORKOUT_KEY,
  TASKS_KEY,
  PROGRESS_KEY,
] as const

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

async function copySyncKey(): Promise<void> {
  try {
    await navigator.clipboard.writeText(profileSyncKey.value)
    syncMessage.value = 'Código copiado.'
  } catch (error) {
    console.error('Unable to copy the profile sync key.', error)
    syncMessage.value = 'Não foi possível copiar. Seleciona o código manualmente.'
  }
}

async function applySyncKey(): Promise<void> {
  syncMessage.value = ''
  try {
    const newSyncKey = syncKeyDraft.value.trim().toLocaleLowerCase('en-US')
    const keyChanged = newSyncKey !== profileSyncKey.value
    setProfileSyncKey(syncKeyDraft.value)
    isSyncingNow.value = true
    await refreshSyncAll(keyChanged)
    syncMessage.value =
      cloudSyncStatus.value === 'synced'
        ? 'Código aplicado. A sincronização foi atualizada.'
        : 'Código guardado, mas não foi possível sincronizar. Verifica a ligação e a configuração Supabase.'
  } catch (error) {
    syncMessage.value =
      error instanceof Error ? error.message : 'Não foi possível aplicar o código.'
  } finally {
    isSyncingNow.value = false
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
        tasks: tasks.tasks,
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
      [SETTINGS_KEY, parsed.states.settings],
      [NUTRITION_KEY, parsed.states.nutrition],
      [WORKOUT_KEY, parsed.states.workout],
      [TASKS_KEY, parsed.states.tasks],
      [PROGRESS_KEY, parsed.states.progress],
    ])
    const storedKeys = backupKeys.flatMap((key) => [key, `${key}:updated_at`])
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
      <p
        role="status"
        aria-live="polite"
        class="mt-3 inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-400"
      >
        <span class="h-1.5 w-1.5 rounded-full" :class="syncStatusColor" />
        {{ syncStatusLabel }}
      </p>
    </header>

    <section aria-labelledby="sync-key-title" class="space-y-3 rounded-3xl border border-zinc-800 bg-zinc-900 p-5">
      <div>
        <h2 id="sync-key-title" class="text-lg font-semibold">Sincronização por código</h2>
        <p class="mt-1 text-sm text-zinc-500">
          Usa o mesmo código nos teus dispositivos. Quem o tiver pode aceder aos dados sincronizados.
        </p>
      </div>
      <label class="block space-y-2">
        <span class="text-sm text-zinc-400">Código do perfil</span>
        <input
          v-model="syncKeyDraft"
          type="text"
          minlength="3"
          maxlength="64"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 font-mono text-sm outline-none focus:border-lime-300"
        />
      </label>
      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="flex items-center justify-center gap-2 rounded-xl border border-zinc-700 px-3 py-3 text-sm font-medium text-zinc-300"
          @click="copySyncKey"
        >
          <Copy :size="16" /> Copiar
        </button>
        <button
          type="button"
          :disabled="isSyncingNow"
          class="rounded-xl bg-lime-300 px-3 py-3 text-sm font-semibold text-zinc-950 disabled:opacity-50"
          @click="applySyncKey"
        >
          Aplicar
        </button>
      </div>
      <button
        type="button"
        :disabled="isSyncingNow"
        class="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 px-3 py-3 text-sm font-medium text-zinc-300 disabled:opacity-50"
        @click="synchronizeNow"
      >
        <CloudUpload :size="17" />
        {{ isSyncingNow ? 'A sincronizar…' : 'Forçar Sincronização Agora' }}
      </button>
      <p v-if="syncMessage" role="status" aria-live="polite" class="text-sm text-zinc-400">
        {{ syncMessage }}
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
          class="flex items-center justify-center gap-2 rounded-xl border border-zinc-700 px-3 py-3 text-sm font-medium text-zinc-300"
          @click="exportBackup"
        >
          <Download :size="16" /> Exportar JSON
        </button>
        <button
          type="button"
          class="flex items-center justify-center gap-2 rounded-xl border border-zinc-700 px-3 py-3 text-sm font-medium text-zinc-300"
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
          A maioria das máquinas do ginásio são Precor.
        </span>
      </label>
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
                class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-red-400/10 hover:text-red-300"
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
              <div class="grid grid-cols-[minmax(0,1fr)_4.5rem_4rem_2rem] gap-2 px-2 text-[10px] text-zinc-500">
                <span>Elemento</span>
                <span>Peso (%)</span>
                <span>Nota</span>
                <span class="sr-only">Ações</span>
              </div>
              <div
                v-for="assessment in course.assessments"
                :key="assessment.id"
                class="grid grid-cols-[minmax(0,1fr)_4.5rem_4rem_2rem] items-center gap-2"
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
                  class="flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 hover:text-red-300"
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
