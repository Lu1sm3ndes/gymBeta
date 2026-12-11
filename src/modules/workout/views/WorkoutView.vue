<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import {
  Check,
  Clock3,
  Copy,
  Dumbbell,
  History,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-vue-next'
import { useSettingsStore } from '../../settings/stores/useSettingsStore'
import { currentProfileSlug, profileSession } from '../../../lib/auth'
import {
  useWorkoutStore,
  type ExerciseInput,
  type SessionExercise,
  type WorkoutExercise,
  type WorkoutPlanDayInput,
  type WorkoutRoutine,
  type WorkoutSession,
} from '../stores/useWorkoutStore'

const settings = useSettingsStore()
const workout = useWorkoutStore()
const selectedRoutine = computed(() => workout.selectedRoutine)
const errorMessage = ref('')
const routineFormOpen = ref(false)
const editingRoutineId = ref<string | null>(null)
const routineName = ref('')
const exerciseFormOpen = ref(false)
const editingExerciseId = ref<string | null>(null)
const exerciseForm = ref<ExerciseInput>(emptyExerciseInput())
const planObjective = ref('')
const planDaysPerWeek = ref(3)
const isGeneratingPlan = ref(false)
const planError = ref('')
const planNotice = ref('')

const restPresets = [60, 90, 120]
const selectedRestDuration = ref(90)
const secondsRemaining = ref(90)
const timerRunning = ref(false)
const restFinished = ref(false)
let timerInterval: number | undefined
let restEndsAt: number | null = null

function emptyExerciseInput(): ExerciseInput {
  return {
    name: '',
    equipment: '',
    activityType: 'strength',
    targetSets: 3,
    targetReps: '8-12',
    restSeconds: 90,
    targetDurationMinutes: null,
    technicalNote: '',
  }
}

function showError(error: unknown): void {
  errorMessage.value =
    error instanceof Error ? error.message : 'Não foi possível guardar a alteração.'
}

function resetForms(): void {
  routineFormOpen.value = false
  editingRoutineId.value = null
  routineName.value = ''
  exerciseFormOpen.value = false
  editingExerciseId.value = null
  exerciseForm.value = emptyExerciseInput()
  errorMessage.value = ''
}

function openCreateRoutine(): void {
  resetForms()
  routineFormOpen.value = true
}

function openEditRoutine(routine: WorkoutRoutine): void {
  resetForms()
  editingRoutineId.value = routine.id
  routineName.value = routine.name
  routineFormOpen.value = true
}

function saveRoutine(): void {
  errorMessage.value = ''
  try {
    if (editingRoutineId.value) {
      workout.updateRoutine(editingRoutineId.value, routineName.value)
    } else {
      workout.addRoutine(routineName.value)
    }
    resetForms()
  } catch (error) {
    showError(error)
  }
}

function deleteRoutine(routine: WorkoutRoutine): void {
  if (!window.confirm(`Apagar a rotina "${routine.name}" e os exercícios associados?`)) return
  workout.removeRoutine(routine.id)
  resetForms()
}

function selectRoutine(id: string): void {
  workout.selectRoutine(id)
  resetForms()
}

function openCreateExercise(): void {
  resetForms()
  exerciseFormOpen.value = true
}

function openEditExercise(exercise: WorkoutExercise): void {
  resetForms()
  editingExerciseId.value = exercise.id
  exerciseForm.value = {
    name: exercise.name,
    equipment: exercise.equipment,
    activityType: exercise.activityType,
    targetSets: exercise.targetSets,
    targetReps: exercise.targetReps,
    restSeconds: exercise.restSeconds,
    targetDurationMinutes: exercise.targetDurationMinutes,
    technicalNote: exercise.technicalNote,
  }
  exerciseFormOpen.value = true
}

function saveExercise(): void {
  if (!selectedRoutine.value) return
  errorMessage.value = ''
  try {
    if (editingExerciseId.value) {
      workout.updateExercise(selectedRoutine.value.id, editingExerciseId.value, exerciseForm.value)
    } else {
      workout.addExercise(selectedRoutine.value.id, exerciseForm.value)
    }
    resetForms()
  } catch (error) {
    showError(error)
  }
}

function deleteExercise(exercise: WorkoutExercise): void {
  if (!selectedRoutine.value) return
  if (!window.confirm(`Apagar "${exercise.name}" desta rotina?`)) return
  workout.removeExercise(selectedRoutine.value.id, exercise.id)
}

function startSession(): void {
  if (!selectedRoutine.value) return
  errorMessage.value = ''
  try {
    workout.startSession(selectedRoutine.value.id)
    resetRest()
  } catch (error) {
    showError(error)
  }
}

function startCardioSession(): void {
  errorMessage.value = ''
  try {
    workout.startCardioSession()
    resetRest()
  } catch (error) {
    showError(error)
  }
}

function updateCardioValue(
  exerciseId: string,
  field: 'durationMinutes' | 'distanceKm',
  event: Event,
): void {
  const rawValue = (event.target as HTMLInputElement).value.trim().replace(',', '.')
  if (rawValue && !/^\d*\.?\d*$/.test(rawValue)) {
    errorMessage.value =
      field === 'durationMinutes'
        ? 'A duração tem de ser um número inteiro de minutos.'
        : 'A distância tem de ser um número em quilómetros.'
    return
  }
  const value = rawValue ? Number(rawValue) : null
  if (
    value !== null &&
    (!Number.isFinite(value) || (field === 'durationMinutes' && !Number.isInteger(value)))
  ) {
    errorMessage.value =
      field === 'durationMinutes'
        ? 'A duração tem de ser um número inteiro de minutos.'
        : 'Indica uma distância válida em quilómetros.'
    return
  }
  errorMessage.value = ''
  workout.updateCardio(exerciseId, { [field]: value })
}

function updateWeight(exerciseId: string, setId: string, event: Event): void {
  const rawValue = (event.target as HTMLInputElement).value.trim().replace(',', '.')
  if (rawValue && !/^\d*\.?\d*$/.test(rawValue)) {
    errorMessage.value = 'Indica o peso em kg usando números e uma vírgula ou ponto decimal.'
    return
  }
  const weight = rawValue ? Number(rawValue) : null
  if (weight !== null && !Number.isFinite(weight)) return
  errorMessage.value = ''
  workout.updateSet(exerciseId, setId, { weight })
}

function updateReps(exerciseId: string, setId: string, event: Event): void {
  const rawValue = (event.target as HTMLInputElement).value.trim()
  if (rawValue && !/^\d+$/.test(rawValue)) {
    errorMessage.value = 'As repetições têm de ser um número inteiro.'
    return
  }
  errorMessage.value = ''
  workout.updateSet(exerciseId, setId, { reps: rawValue ? Number(rawValue) : null })
}

function toggleSet(exercise: SessionExercise, setId: string): void {
  const set = exercise.sets.find((item) => item.id === setId)
  if (!set) return
  const wasCompleted = set.completed
  workout.toggleSetCompleted(exercise.exerciseId, setId)
  if (!wasCompleted) startRest()
}

function completeSession(): void {
  if (!window.confirm('Concluir e guardar esta sessão no histórico?')) return
  workout.finishSession()
  resetRest()
}

function discardSession(): void {
  if (!window.confirm('Descartar a sessão atual? Esta ação não pode ser anulada.')) return
  workout.discardActiveSession()
  resetRest()
}

function selectRestPreset(seconds: number): void {
  selectedRestDuration.value = seconds
  resetRest()
}

function playRestAlert(): void {
  if (typeof window === 'undefined' || !window.AudioContext) return
  try {
    const audio = new window.AudioContext()
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = 880
    gain.gain.value = 0.12
    oscillator.connect(gain)
    gain.connect(audio.destination)
    oscillator.start()
    oscillator.stop(audio.currentTime + 0.35)
    oscillator.addEventListener('ended', () => void audio.close(), { once: true })
  } catch (error) {
    console.error('Unable to play the rest timer alert.', error)
  }
}

function startRest(seconds = selectedRestDuration.value): void {
  if (timerInterval !== undefined) window.clearInterval(timerInterval)
  selectedRestDuration.value = seconds
  restEndsAt = Date.now() + seconds * 1000
  secondsRemaining.value = seconds
  restFinished.value = false
  timerRunning.value = true
  timerInterval = window.setInterval(() => {
    updateRestTimer()
  }, 1000)
}

function updateRestTimer(): void {
  if (!timerRunning.value || restEndsAt === null) return
  secondsRemaining.value = Math.max(0, Math.ceil((restEndsAt - Date.now()) / 1000))
  if (secondsRemaining.value > 0) return

  timerRunning.value = false
  restFinished.value = true
  restEndsAt = null
  if (timerInterval !== undefined) window.clearInterval(timerInterval)
  timerInterval = undefined
  playRestAlert()
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(200)
}

function pauseRest(): void {
  updateRestTimer()
  if (timerInterval !== undefined) window.clearInterval(timerInterval)
  timerInterval = undefined
  timerRunning.value = false
  restEndsAt = null
}

function resetRest(): void {
  if (timerInterval !== undefined) window.clearInterval(timerInterval)
  timerInterval = undefined
  timerRunning.value = false
  restEndsAt = null
  restFinished.value = false
  secondsRemaining.value = selectedRestDuration.value
}

function refreshRestTimerOnResume(): void {
  updateRestTimer()
}

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}

function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat('pt-PT', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(timestamp)
}

function sessionDuration(session: WorkoutSession): string {
  if (!session.completedAt) return ''
  const minutes = Math.max(1, Math.round((session.completedAt - session.startedAt) / 60000))
  return `${minutes} min`
}

function lastReferenceFor(
  exerciseId: string,
  exerciseName: string,
): {
  date: string
  sets: SessionExercise['sets']
} | null {
  const session = workout.getLastExerciseReference(exerciseId, exerciseName)
  if (!session?.completedAt) return null
  const exercise =
    session.exercises.find((item) => item.exerciseId === exerciseId) ??
    session.exercises.find(
      (item) =>
        item.name.trim().toLocaleLowerCase('pt-PT') ===
        exerciseName.trim().toLocaleLowerCase('pt-PT'),
    )
  if (!exercise) return null
  return {
    date: formatDate(session.completedAt),
    sets: exercise.sets.filter((set) => set.completed),
  }
}

function lastExerciseSummary(exerciseId: string, exerciseName: string): string | null {
  const sets = lastReferenceFor(exerciseId, exerciseName)?.sets ?? []
  const lastSet = sets[sets.length - 1]
  return lastSet ? `${lastSet.weight ?? '—'} kg × ${lastSet.reps ?? '—'}` : null
}

function restartRest(): void {
  startRest(selectedRestDuration.value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseGeneratedPlan(value: unknown): { id: string; days: WorkoutPlanDayInput[] } | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !Array.isArray(value.days) ||
    value.days.length !== planDaysPerWeek.value
  ) {
    return null
  }

  const days = value.days.map((day: unknown) => {
    if (
      !isRecord(day) ||
      typeof day.day !== 'string' ||
      typeof day.name !== 'string' ||
      !Array.isArray(day.exercises)
    ) {
      return null
    }
    const exercises = day.exercises.map((exercise: unknown) => {
      if (
        !isRecord(exercise) ||
        typeof exercise.name !== 'string' ||
        typeof exercise.equipment !== 'string' ||
        typeof exercise.sets !== 'number' ||
        !isRecord(exercise.reps) ||
        typeof exercise.reps.min !== 'number' ||
        typeof exercise.reps.max !== 'number' ||
        typeof exercise.restSeconds !== 'number' ||
        typeof exercise.technicalNote !== 'string'
      ) {
        return null
      }
      return {
        name: exercise.name,
        equipment: exercise.equipment,
        sets: exercise.sets,
        reps: { min: exercise.reps.min, max: exercise.reps.max },
        restSeconds: exercise.restSeconds,
        technicalNote: exercise.technicalNote,
      }
    })
    if (exercises.some((exercise) => exercise === null)) return null
    return {
      day: day.day,
      name: day.name,
      exercises: exercises.filter(
        (exercise): exercise is NonNullable<typeof exercise> => exercise !== null,
      ),
    }
  })

  if (days.some((day) => day === null)) return null
  return {
    id: value.id,
    days: days.filter((day): day is WorkoutPlanDayInput => day !== null),
  }
}

async function generateWorkoutPlan(): Promise<void> {
  planError.value = ''
  planNotice.value = ''
  const sessionProfile = profileSession.value
  if (!sessionProfile?.accessCode) {
    planError.value = 'Inicia sessão para gerar um plano.'
    return
  }
  if (!planObjective.value.trim()) {
    planError.value = 'Indica o objetivo do plano.'
    return
  }

  isGeneratingPlan.value = true
  try {
    const response = await fetch('/api/ai-tools', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'generate-workout',
        profileSlug: sessionProfile.slug,
        accessCode: sessionProfile.accessCode,
        objective: planObjective.value.trim(),
        daysPerWeek: planDaysPerWeek.value,
        profileNotes: settings.coachNotes,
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
        isRecord(result) && typeof result.error === 'string'
          ? result.error
          : 'Não foi possível gerar o plano de treino.'
      throw new Error(message)
    }
    const plan = parseGeneratedPlan(result)
    if (!plan) throw new Error('A resposta do plano de treino está incompleta.')
    if (currentProfileSlug.value !== sessionProfile.slug) return
    workout.addWorkoutPlan(plan.id, plan.days)
    planNotice.value = 'Plano guardado nas tuas rotinas de treino.'
  } catch (error) {
    planError.value =
      error instanceof TypeError
        ? 'Sem ligação à internet. Tenta novamente quando estiveres online.'
        : error instanceof Error
          ? error.message
          : 'Não foi possível gerar o plano de treino.'
  } finally {
    isGeneratingPlan.value = false
  }
}

function copyPreviousSets(exercise: SessionExercise): void {
  try {
    const copied = workout.copyLastExerciseSets(exercise.exerciseId)
    if (!copied) {
      errorMessage.value = 'A sessão anterior não tem séries concluídas para copiar.'
      return
    }
    errorMessage.value = `${copied} ${copied === 1 ? 'série copiada' : 'séries copiadas'} da sessão anterior.`
  } catch (error) {
    showError(error)
  }
}

function completedSetCount(session: WorkoutSession): number {
  return session.exercises.reduce(
    (total, exercise) => total + exercise.sets.filter((set) => set.completed).length,
    0,
  )
}

function completedCardioCount(session: WorkoutSession): number {
  return session.exercises.filter(
    (exercise) => exercise.activityType === 'cardio' && exercise.cardioCompleted,
  ).length
}

onUnmounted(() => {
  if (timerInterval !== undefined) window.clearInterval(timerInterval)
  window.removeEventListener('focus', refreshRestTimerOnResume)
  document.removeEventListener('visibilitychange', refreshRestTimerOnResume)
})

window.addEventListener('focus', refreshRestTimerOnResume)
document.addEventListener('visibilitychange', refreshRestTimerOnResume)
</script>

<template>
  <section class="space-y-6 bg-zinc-950 text-zinc-100" :class="{ 'pb-32': workout.activeSession }">
    <aside
      v-if="workout.activeSession"
      aria-label="Cronómetro de descanso"
      class="fixed inset-x-0 bottom-24 z-40 mx-auto max-w-xl px-3 sm:px-5"
    >
      <div
        class="space-y-3 rounded-2xl border border-zinc-700 bg-zinc-900/95 p-3.5 shadow-xl shadow-black/40 backdrop-blur"
        :class="{ 'border-amber-400/60 bg-amber-950/95': restFinished }"
      >
        <div class="flex items-center justify-between gap-3">
          <span class="text-xs font-medium text-zinc-400" role="status" aria-live="polite">
            {{ restFinished ? 'Descanso terminado' : 'Descanso' }}
          </span>
          <span
            class="font-mono text-2xl font-semibold tabular-nums"
            :class="restFinished ? 'text-amber-300' : 'text-zinc-100'"
            aria-live="off"
          >
            {{ formatTime(secondsRemaining) }}
          </span>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              v-for="preset in restPresets"
              :key="preset"
              type="button"
              class="min-h-11 min-w-11 rounded-lg border px-3 py-2 text-xs font-semibold transition"
              :class="
                selectedRestDuration === preset
                  ? 'border-lime-300 bg-lime-300/10 text-lime-200'
                  : 'border-zinc-700 text-zinc-400 hover:border-zinc-500'
              "
              @click="startRest(preset)"
            >
              {{ preset }}s
            </button>
          </div>
          <div class="flex items-center gap-1.5">
            <button
              v-if="timerRunning"
              type="button"
              aria-label="Pausar cronómetro"
              class="flex h-11 min-h-11 min-w-11 items-center justify-center rounded-lg bg-zinc-800 px-3 text-zinc-100 hover:bg-zinc-700"
              @click="pauseRest"
            >
              <Pause :size="17" />
            </button>
            <button
              v-else
              type="button"
              :aria-label="restFinished ? 'Reiniciar cronómetro' : 'Retomar cronómetro'"
              class="flex h-11 min-h-11 min-w-11 items-center justify-center rounded-lg bg-lime-300 px-3 text-zinc-950 hover:bg-lime-200 font-bold"
              @click="startRest(secondsRemaining || selectedRestDuration)"
            >
              <Play :size="17" />
            </button>
            <button
              type="button"
              aria-label="Reiniciar cronómetro"
              class="flex h-11 min-h-11 min-w-11 items-center justify-center rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-800"
              @click="restartRest"
            >
              <RotateCcw :size="17" />
            </button>
          </div>
        </div>
      </div>
    </aside>
    <header>
      <p class="text-sm font-medium text-zinc-500">Movimento e consistência</p>
      <h1 class="mt-1 text-3xl font-semibold tracking-tight">Treino</h1>
      <p class="mt-2 text-sm text-zinc-400">{{ settings.gymName }}</p>
      <p class="mt-1 text-xs text-zinc-500">
        Equipamento maioritariamente {{ settings.equipmentBrand }}
      </p>
    </header>

    <section
      aria-labelledby="ai-workout-plan-title"
      class="min-w-0 space-y-4 rounded-3xl border border-violet-300/20 bg-zinc-900 p-4 sm:p-5"
    >
      <div>
        <p class="text-xs font-semibold uppercase tracking-wide text-violet-200">Coach IA</p>
        <h2 id="ai-workout-plan-title" class="mt-1 text-lg font-semibold">Gerar plano semanal</h2>
        <p class="mt-1 text-xs leading-5 text-zinc-400">
          Cria até 5 planos por dia. As limitações do perfil são incluídas automaticamente.
        </p>
      </div>
      <form class="space-y-3" @submit.prevent="generateWorkoutPlan">
        <label class="block space-y-1.5 text-sm">
          <span class="text-xs text-zinc-400">Objetivo</span>
          <input
            v-model="planObjective"
            type="text"
            maxlength="200"
            required
            placeholder="Ex.: ganhar força e massa muscular"
            class="w-full min-w-0 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-base outline-none focus:border-violet-300"
          />
        </label>
        <label class="block space-y-1.5 text-sm">
          <span class="text-xs text-zinc-400">Dias disponíveis por semana</span>
          <select
            v-model.number="planDaysPerWeek"
            class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-base outline-none focus:border-violet-300"
          >
            <option :value="3">3 dias</option>
            <option :value="4">4 dias</option>
            <option :value="5">5 dias</option>
          </select>
        </label>
        <p class="break-words rounded-xl bg-zinc-950 px-3 py-2.5 text-xs leading-5 text-zinc-500">
          Restrições: {{ settings.coachNotes || 'Sem limitações indicadas no perfil.' }}
        </p>
        <button
          type="submit"
          :disabled="isGeneratingPlan"
          class="min-h-12 w-full rounded-xl bg-violet-200 px-4 py-3 text-sm font-bold text-zinc-950 transition hover:bg-violet-100 disabled:cursor-wait disabled:opacity-50"
        >
          {{ isGeneratingPlan ? 'A gerar plano seguro…' : 'Gerar e guardar plano' }}
        </button>
      </form>
      <p v-if="planError" role="alert" class="text-sm text-rose-300">{{ planError }}</p>
      <p v-else-if="planNotice" role="status" class="text-sm text-lime-200">{{ planNotice }}</p>
    </section>

    <section
      v-if="workout.activeSession"
      aria-labelledby="active-workout-title"
      class="space-y-4 rounded-3xl border border-lime-300/30 bg-zinc-900 p-4 sm:p-5"
    >
      <header class="flex items-start justify-between gap-3">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wide text-lime-300">Sessão ativa</p>
          <h2 id="active-workout-title" class="mt-1 text-xl font-semibold">
            {{ workout.activeSession.routineName }}
          </h2>
          <p class="mt-1 text-xs text-zinc-500">
            Iniciada {{ formatDate(workout.activeSession.startedAt) }}
          </p>
        </div>
        <button
          type="button"
          aria-label="Descartar sessão"
          class="flex h-11 w-11 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-800 hover:text-red-300"
          @click="discardSession"
        >
          <X :size="18" />
        </button>
      </header>

      <article
        v-for="exercise in workout.activeSession.exercises"
        :key="exercise.exerciseId"
        class="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-3 sm:p-4"
      >
        <div>
          <h3 class="font-semibold">{{ exercise.name }}</h3>
          <p v-if="exercise.equipment" class="mt-1 text-xs text-zinc-400">
            {{ exercise.equipment }}
          </p>
          <p v-if="exercise.activityType === 'strength'" class="mt-1 text-xs text-zinc-500">
            {{ exercise.targetSets }} séries · {{ exercise.targetReps }} reps ·
            {{ exercise.restSeconds }}s descanso
          </p>
          <p v-else class="mt-1 text-xs text-zinc-500">
            Cardio<span v-if="exercise.targetDurationMinutes">
              · objetivo {{ exercise.targetDurationMinutes }} min</span
            >
          </p>
          <p
            v-if="lastExerciseSummary(exercise.exerciseId, exercise.name)"
            class="mt-1 text-xs text-zinc-500"
          >
            Última vez: {{ lastExerciseSummary(exercise.exerciseId, exercise.name) }}
          </p>
          <p v-if="exercise.technicalNote" class="mt-2 text-sm text-amber-200/80">
            Nota: {{ exercise.technicalNote }}
          </p>
        </div>

        <div
          v-if="
            exercise.activityType === 'strength' &&
            lastReferenceFor(exercise.exerciseId, exercise.name)
          "
          class="space-y-2 rounded-xl bg-zinc-900 px-3 py-2 text-xs text-zinc-400"
        >
          <p class="font-medium text-lime-200">
            Última sessão · {{ lastReferenceFor(exercise.exerciseId, exercise.name)?.date }}
          </p>
          <p class="mt-1">
            {{
              lastReferenceFor(exercise.exerciseId, exercise.name)
                ?.sets.map((set) => `${set.weight ?? '—'} kg × ${set.reps ?? '—'}`)
                .join(' · ') || 'Sem séries concluídas'
            }}
          </p>
          <button
            v-if="lastReferenceFor(exercise.exerciseId, exercise.name)?.sets.length"
            type="button"
            class="inline-flex min-h-11 items-center gap-1.5 font-medium text-lime-300"
            @click="copyPreviousSets(exercise)"
          >
            <Copy :size="13" /> Copiar séries anteriores
          </button>
        </div>

        <div v-if="exercise.activityType === 'cardio'" class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <label class="block space-y-1.5 text-xs">
              <span class="text-zinc-400">Duração (min)</span>
              <input
                :value="exercise.durationMinutes ?? ''"
                type="text"
                inputmode="numeric"
                autocomplete="off"
                aria-label="Duração do cardio em minutos"
                placeholder="0"
                class="min-h-11 w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-lime-300"
                @input="updateCardioValue(exercise.exerciseId, 'durationMinutes', $event)"
              />
            </label>
            <label class="block space-y-1.5 text-xs">
              <span class="text-zinc-400">Distância (km)</span>
              <input
                :value="exercise.distanceKm ?? ''"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                aria-label="Distância do cardio em quilómetros"
                placeholder="0,0"
                class="min-h-11 w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-lime-300"
                @input="updateCardioValue(exercise.exerciseId, 'distanceKm', $event)"
              />
            </label>
          </div>
          <button
            type="button"
            :aria-pressed="exercise.cardioCompleted"
            class="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition"
            :class="
              exercise.cardioCompleted
                ? 'border-lime-300 bg-lime-300 text-zinc-950'
                : 'border-zinc-700 text-zinc-300 hover:border-lime-300'
            "
            @click="workout.toggleCardioCompleted(exercise.exerciseId)"
          >
            <Check :size="16" />
            {{ exercise.cardioCompleted ? 'Cardio concluído' : 'Marcar cardio como concluído' }}
          </button>
        </div>

        <template v-else>
          <div class="space-y-2">
            <div
              class="hidden sm:grid sm:grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem_2.75rem] sm:items-center sm:gap-2 px-1 text-[10px] font-semibold uppercase text-zinc-500"
            >
              <span>Série</span>
              <span>Peso (kg)</span>
              <span>Reps</span>
              <span class="sr-only">Concluída</span>
              <span class="sr-only">Remover</span>
            </div>
            <div
              v-for="(set, index) in exercise.sets"
              :key="set.id"
              class="flex flex-col gap-2 rounded-xl bg-zinc-900/60 p-2.5 sm:bg-transparent sm:p-0 sm:grid sm:grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem_2.75rem] sm:items-center sm:gap-2"
            >
              <div class="flex items-center justify-between sm:contents">
                <span class="flex items-center text-xs font-semibold text-zinc-400 sm:text-sm">
                  <span class="sm:hidden mr-1.5 text-[10px] uppercase text-zinc-500">Série</span> {{ index + 1 }}
                </span>
                <div class="flex items-center gap-1 sm:hidden">
                  <button
                    type="button"
                    :aria-label="
                      set.completed ? `Desmarcar série ${index + 1}` : `Concluir série ${index + 1}`
                    "
                    :aria-pressed="set.completed"
                    class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition"
                    :class="
                      set.completed
                        ? 'border-lime-300 bg-lime-300 text-zinc-950'
                        : 'border-zinc-700 text-zinc-400 hover:border-lime-300'
                    "
                    @click="toggleSet(exercise, set.id)"
                  >
                    <Check :size="17" />
                  </button>
                  <button
                    type="button"
                    :aria-label="`Remover série ${index + 1} de ${exercise.name}`"
                    :disabled="exercise.sets.length <= 1"
                    class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-800 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-30"
                    @click="workout.removeSet(exercise.exerciseId, set.id)"
                  >
                    <X :size="15" />
                  </button>
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2 sm:contents">
                <label class="block space-y-1 sm:space-y-0">
                  <span class="text-[10px] uppercase text-zinc-500 sm:hidden block">Peso (kg)</span>
                  <input
                    :value="set.weight ?? ''"
                    type="text"
                    inputmode="decimal"
                    autocomplete="off"
                    :aria-label="`Peso da série ${index + 1} de ${exercise.name} em kg`"
                    placeholder="0"
                    class="min-h-11 w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-sm text-zinc-100 outline-none focus:border-lime-300"
                    @input="updateWeight(exercise.exerciseId, set.id, $event)"
                  />
                </label>
                <label class="block space-y-1 sm:space-y-0">
                  <span class="text-[10px] uppercase text-zinc-500 sm:hidden block">Reps</span>
                  <input
                    :value="set.reps ?? ''"
                    type="text"
                    inputmode="numeric"
                    autocomplete="off"
                    :aria-label="`Repetições da série ${index + 1} de ${exercise.name}`"
                    placeholder="0"
                    class="min-h-11 w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-sm text-zinc-100 outline-none focus:border-lime-300"
                    @input="updateReps(exercise.exerciseId, set.id, $event)"
                  />
                </label>
              </div>
              <button
                type="button"
                :aria-label="
                  set.completed ? `Desmarcar série ${index + 1}` : `Concluir série ${index + 1}`
                "
                :aria-pressed="set.completed"
                class="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition"
                :class="
                  set.completed
                    ? 'border-lime-300 bg-lime-300 text-zinc-950'
                    : 'border-zinc-700 text-zinc-400 hover:border-lime-300'
                "
                @click="toggleSet(exercise, set.id)"
              >
                <Check :size="17" />
              </button>
              <button
                type="button"
                :aria-label="`Remover série ${index + 1} de ${exercise.name}`"
                :disabled="exercise.sets.length <= 1"
                class="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-800 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-30"
                @click="workout.removeSet(exercise.exerciseId, set.id)"
              >
                <X :size="15" />
              </button>
            </div>
          </div>

          <button
            type="button"
            class="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-lime-300 hover:text-lime-200 pt-1"
            @click="workout.addSet(exercise.exerciseId)"
          >
            <Plus :size="15" /> Adicionar série
          </button>
        </template>
      </article>

      <div class="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          class="flex-1 rounded-xl bg-lime-300 px-4 py-3 text-sm font-bold text-zinc-950 hover:bg-lime-200"
          @click="completeSession"
        >
          Concluir treino
        </button>
        <button
          type="button"
          class="rounded-xl border border-zinc-700 px-4 py-3 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
          @click="discardSession"
        >
          Descartar
        </button>
      </div>
    </section>

    <section
      v-if="!workout.activeSession"
      aria-labelledby="rest-timer-title"
      class="rounded-3xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5"
      :class="{ 'border-amber-400/60 bg-amber-950/30': restFinished }"
    >
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2 id="rest-timer-title" class="flex items-center gap-2 font-semibold">
            <Clock3 :size="18" class="text-lime-300" /> Descanso
          </h2>
          <p class="mt-1 text-xs text-zinc-500" role="status" aria-live="polite">
            {{ restFinished ? 'Descanso terminado — próxima série!' : 'Cronómetro entre séries' }}
          </p>
        </div>
        <p
          class="font-mono text-3xl font-semibold tabular-nums"
          :class="restFinished ? 'text-amber-300' : 'text-zinc-100'"
          aria-live="off"
        >
          {{ formatTime(secondsRemaining) }}
        </p>
      </div>
      <div class="mt-4 flex flex-wrap items-center gap-2">
        <button
          v-for="preset in restPresets"
          :key="preset"
          type="button"
          class="min-h-11 rounded-lg border px-3 py-2 text-xs font-semibold transition"
          :class="
            selectedRestDuration === preset
              ? 'border-lime-300 bg-lime-300/10 text-lime-200'
              : 'border-zinc-700 text-zinc-400 hover:border-zinc-500'
          "
          @click="selectRestPreset(preset)"
        >
          {{ preset }}s
        </button>
        <div class="ml-auto flex gap-2">
          <button
            v-if="timerRunning"
            type="button"
            class="flex min-h-11 items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-2 text-xs font-semibold hover:bg-zinc-700"
            @click="pauseRest"
          >
            <Pause :size="14" /> Pausar
          </button>
          <button
            v-else
            type="button"
            class="flex min-h-11 items-center gap-1.5 rounded-lg bg-lime-300 px-3 py-2 text-xs font-bold text-zinc-950 hover:bg-lime-200"
            @click="startRest(secondsRemaining || selectedRestDuration)"
          >
            <Play :size="14" /> {{ restFinished ? 'Reiniciar' : 'Iniciar' }}
          </button>
          <button
            type="button"
            aria-label="Reiniciar cronómetro"
            class="flex h-11 w-11 items-center justify-center rounded-lg border border-zinc-700 text-zinc-400 hover:bg-zinc-800"
            @click="resetRest"
          >
            <RotateCcw :size="15" />
          </button>
        </div>
      </div>
    </section>

    <section aria-labelledby="routines-title" class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="routines-title" class="text-lg font-semibold">Rotinas</h2>
          <p class="mt-0.5 text-xs text-zinc-500">Organiza os exercícios por dia de treino.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            :disabled="Boolean(workout.activeSession)"
            class="flex min-h-11 items-center gap-1.5 rounded-full border border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
            @click="startCardioSession"
          >
            <Play :size="14" /> Cardio livre
          </button>
          <button
            type="button"
            class="flex min-h-11 items-center gap-1.5 rounded-full bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
            @click="openCreateRoutine"
          >
            <Plus :size="15" /> Nova rotina
          </button>
        </div>
      </div>

      <form
        v-if="routineFormOpen"
        class="space-y-3 rounded-2xl border border-zinc-700 bg-zinc-900 p-4"
        @submit.prevent="saveRoutine"
      >
        <label for="routine-name" class="block text-sm font-medium">Nome da rotina</label>
        <input
          id="routine-name"
          v-model="routineName"
          required
          maxlength="60"
          autocomplete="off"
          placeholder="Ex.: Push, Pull, Legs ou Upper"
          class="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-lime-300"
        />
        <div class="flex gap-2">
          <button
            type="submit"
            class="rounded-xl bg-lime-300 px-4 py-2.5 text-sm font-bold text-zinc-950 hover:bg-lime-200"
          >
            {{ editingRoutineId ? 'Guardar alterações' : 'Criar rotina' }}
          </button>
          <button
            type="button"
            class="rounded-xl px-4 py-2.5 text-sm text-zinc-400 hover:bg-zinc-800"
            @click="resetForms"
          >
            Cancelar
          </button>
        </div>
      </form>

      <p
        v-if="errorMessage"
        role="alert"
        class="rounded-xl bg-red-950/50 px-3 py-2 text-sm text-red-200"
      >
        {{ errorMessage }}
      </p>

      <div v-if="workout.routines.length" class="flex gap-2 overflow-x-auto pb-1">
        <button
          v-for="routine in workout.routines"
          :key="routine.id"
          type="button"
          class="min-h-11 shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition"
          :class="
            routine.id === workout.selectedRoutineId
              ? 'border-lime-300 bg-lime-300 text-zinc-950'
              : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500'
          "
          @click="selectRoutine(routine.id)"
        >
          {{ routine.name }}
          <span class="ml-1 opacity-70">· {{ routine.exercises.length }}</span>
        </button>
      </div>

      <article
        v-if="selectedRoutine"
        class="overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900"
      >
        <div class="flex items-center justify-between gap-3 border-b border-zinc-800 p-4">
          <div class="min-w-0">
            <h3 class="truncate text-lg font-semibold">{{ selectedRoutine.name }}</h3>
            <p class="text-xs text-zinc-500">{{ selectedRoutine.exercises.length }} exercícios</p>
          </div>
          <div class="flex shrink-0 gap-1">
            <button
              type="button"
              :aria-label="`Editar rotina ${selectedRoutine.name}`"
              class="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              @click="openEditRoutine(selectedRoutine)"
            >
              <Pencil :size="16" />
            </button>
            <button
              type="button"
              :aria-label="`Apagar rotina ${selectedRoutine.name}`"
              class="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-red-300"
              @click="deleteRoutine(selectedRoutine)"
            >
              <Trash2 :size="16" />
            </button>
          </div>
        </div>

        <div v-if="exerciseFormOpen" class="space-y-3 border-b border-zinc-800 bg-zinc-950/60 p-4">
          <h4 class="font-semibold">
            {{ editingExerciseId ? 'Editar exercício' : 'Adicionar exercício' }}
          </h4>
          <form class="space-y-3" @submit.prevent="saveExercise">
            <label class="block space-y-1.5 text-sm">
              <span class="text-zinc-300">Tipo de atividade</span>
              <select
                v-model="exerciseForm.activityType"
                class="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 outline-none focus:border-lime-300"
              >
                <option value="strength">Força</option>
                <option value="cardio">Cardio</option>
              </select>
            </label>
            <label class="block space-y-1.5 text-sm">
              <span class="text-zinc-300">Nome do exercício</span>
              <input
                v-model="exerciseForm.name"
                required
                maxlength="80"
                autocomplete="off"
                placeholder="Ex.: Chest press"
                class="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 outline-none focus:border-lime-300"
              />
            </label>
            <label class="block space-y-1.5 text-sm">
              <span class="text-zinc-300">Equipamento ou máquina</span>
              <input
                v-model="exerciseForm.equipment"
                maxlength="100"
                autocomplete="off"
                placeholder="Ex.: Precor, cabo ou halteres"
                class="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 outline-none focus:border-lime-300"
              />
            </label>
            <label
              v-if="exerciseForm.activityType === 'strength'"
              class="block max-w-40 space-y-1.5 text-sm"
            >
              <span class="text-zinc-300">Séries alvo</span>
              <input
                v-model.number="exerciseForm.targetSets"
                type="number"
                min="1"
                max="20"
                required
                class="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 outline-none focus:border-lime-300"
              />
            </label>
            <div v-if="exerciseForm.activityType === 'strength'" class="grid grid-cols-2 gap-3">
              <label class="block space-y-1.5 text-sm">
                <span class="text-zinc-300">Repetições alvo</span>
                <input
                  v-model="exerciseForm.targetReps"
                  type="text"
                  inputmode="numeric"
                  maxlength="5"
                  placeholder="8-12"
                  class="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 outline-none focus:border-lime-300"
                />
              </label>
              <label class="block space-y-1.5 text-sm">
                <span class="text-zinc-300">Descanso (seg)</span>
                <input
                  v-model.number="exerciseForm.restSeconds"
                  type="number"
                  min="30"
                  max="300"
                  class="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 outline-none focus:border-lime-300"
                />
              </label>
            </div>
            <label v-else class="block max-w-48 space-y-1.5 text-sm">
              <span class="text-zinc-300">Duração alvo (min)</span>
              <input
                v-model.number="exerciseForm.targetDurationMinutes"
                type="number"
                min="1"
                max="1440"
                placeholder="Opcional"
                class="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 outline-none focus:border-lime-300"
              />
            </label>
            <label class="block space-y-1.5 text-sm">
              <span class="text-zinc-300">Nota técnica</span>
              <textarea
                v-model="exerciseForm.technicalNote"
                rows="2"
                maxlength="300"
                placeholder="Ex.: limitar amplitude; banco na posição 3; pega neutra"
                class="w-full resize-y rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 outline-none focus:border-lime-300"
              />
            </label>
            <div class="flex gap-2">
              <button
                type="submit"
                class="rounded-xl bg-lime-300 px-4 py-2.5 text-sm font-bold text-zinc-950 hover:bg-lime-200"
              >
                Guardar exercício
              </button>
              <button
                type="button"
                class="rounded-xl px-4 py-2.5 text-sm text-zinc-400 hover:bg-zinc-800"
                @click="resetForms"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>

        <div v-if="selectedRoutine.exercises.length" class="divide-y divide-zinc-800">
          <article
            v-for="exercise in selectedRoutine.exercises"
            :key="exercise.id"
            class="flex items-start justify-between gap-3 p-4"
          >
            <div class="min-w-0">
              <h4 class="font-medium">{{ exercise.name }}</h4>
              <p v-if="exercise.activityType === 'strength'" class="mt-1 text-xs text-zinc-400">
                {{ exercise.targetSets }} séries · {{ exercise.targetReps }} reps ·
                {{ exercise.restSeconds }}s descanso
                <span v-if="exercise.equipment"> · {{ exercise.equipment }}</span>
              </p>
              <p v-else class="mt-1 text-xs text-zinc-400">
                Cardio<span v-if="exercise.targetDurationMinutes">
                  · objetivo {{ exercise.targetDurationMinutes }} min</span
                ><span v-if="exercise.equipment"> · {{ exercise.equipment }}</span>
              </p>
              <p v-if="exercise.technicalNote" class="mt-2 text-sm text-amber-200/80">
                {{ exercise.technicalNote }}
              </p>
            </div>
            <div class="flex shrink-0">
              <button
                type="button"
                :aria-label="`Editar exercício ${exercise.name}`"
                class="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                @click="openEditExercise(exercise)"
              >
                <Pencil :size="15" />
              </button>
              <button
                type="button"
                :aria-label="`Apagar exercício ${exercise.name}`"
                class="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-red-300"
                @click="deleteExercise(exercise)"
              >
                <Trash2 :size="15" />
              </button>
            </div>
          </article>
        </div>
        <p v-else class="px-4 py-6 text-center text-sm text-zinc-500">
          Esta rotina ainda não tem exercícios.
        </p>

        <div class="border-t border-zinc-800 p-4">
          <div class="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              class="flex items-center justify-center gap-2 rounded-xl border border-zinc-700 px-4 py-3 text-sm font-semibold text-zinc-200 hover:bg-zinc-800"
              @click="openCreateExercise"
            >
              <Plus :size="17" /> Adicionar exercício
            </button>
            <button
              type="button"
              :disabled="!selectedRoutine.exercises.length || Boolean(workout.activeSession)"
              class="flex flex-1 items-center justify-center gap-2 rounded-xl bg-lime-300 px-4 py-3 text-sm font-bold text-zinc-950 hover:bg-lime-200 disabled:cursor-not-allowed disabled:opacity-40"
              @click="startSession"
            >
              <Dumbbell :size="17" />
              {{ workout.activeSession ? 'Treino em curso' : 'Começar esta rotina' }}
            </button>
          </div>
        </div>
      </article>

      <div
        v-else-if="!routineFormOpen"
        class="rounded-2xl border border-dashed border-zinc-800 px-4 py-8 text-center"
      >
        <Dumbbell :size="24" class="mx-auto text-zinc-600" />
        <p class="mt-3 font-medium">Ainda sem rotinas</p>
        <p class="mt-1 text-sm text-zinc-500">
          Cria uma rotina como Push, Pull, Legs ou Upper/Lower.
        </p>
        <button
          type="button"
          class="mt-4 rounded-xl bg-lime-300 px-4 py-2.5 text-sm font-bold text-zinc-950 hover:bg-lime-200"
          @click="openCreateRoutine"
        >
          Criar primeira rotina
        </button>
      </div>
    </section>

    <section aria-labelledby="history-title" class="space-y-3">
      <div>
        <h2 id="history-title" class="flex items-center gap-2 text-lg font-semibold">
          <History :size="18" class="text-zinc-400" /> Histórico
        </h2>
        <p class="mt-0.5 text-xs text-zinc-500">
          As sessões concluídas ficam guardadas neste dispositivo.
        </p>
      </div>
      <div v-if="workout.sessions.length" class="space-y-2">
        <article
          v-for="session in [...workout.sessions].sort(
            (a, b) => (b.completedAt ?? b.startedAt) - (a.completedAt ?? a.startedAt),
          )"
          :key="session.id"
          class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
        >
          <div class="flex items-start justify-between gap-3">
            <div>
              <h3 class="font-semibold">{{ session.routineName }}</h3>
              <p class="mt-1 text-sm text-zinc-400">
                {{ formatDate(session.completedAt ?? session.startedAt) }}
              </p>
            </div>
            <span class="shrink-0 rounded-full bg-zinc-800 px-2.5 py-1 text-xs text-zinc-300">
              {{ sessionDuration(session) }}
            </span>
          </div>
          <p class="mt-3 text-xs text-zinc-500">
            {{ session.exercises.length }} atividades · {{ completedSetCount(session) }} séries
            concluídas<span v-if="completedCardioCount(session)">
              · {{ completedCardioCount(session) }} atividades de cardio concluídas</span
            >
          </p>
          <div class="mt-3 space-y-2 border-t border-zinc-800 pt-3">
            <div v-for="exercise in session.exercises" :key="exercise.exerciseId" class="text-xs">
              <p class="font-medium text-zinc-300">{{ exercise.name }}</p>
              <p v-if="exercise.activityType === 'strength'" class="mt-0.5 text-zinc-500">
                {{
                  exercise.sets
                    .filter((set) => set.completed)
                    .map((set) => `${set.weight ?? '—'} kg × ${set.reps ?? '—'}`)
                    .join(' · ') || 'Sem séries concluídas'
                }}
              </p>
              <p v-else class="mt-0.5 text-zinc-500">
                <span v-if="exercise.durationMinutes !== null"
                  >{{ exercise.durationMinutes }} min</span
                >
                <span v-if="exercise.distanceKm !== null">
                  <span v-if="exercise.durationMinutes !== null"> · </span>
                  {{ exercise.distanceKm }} km
                </span>
                <span v-if="!exercise.cardioCompleted"> · Não concluído</span>
                <span v-else-if="exercise.durationMinutes === null && exercise.distanceKm === null">
                  Cardio concluído
                </span>
              </p>
            </div>
          </div>
        </article>
      </div>
      <div v-else class="rounded-2xl border border-dashed border-zinc-800 px-4 py-7 text-center">
        <p class="text-sm text-zinc-500">Os teus treinos concluídos vão aparecer aqui.</p>
      </div>
    </section>
  </section>
</template>
