<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ArrowUpRight,
  Check,
  Dumbbell,
  ListTodo,
  RefreshCw,
  Settings,
  Sparkles,
  Target,
  Utensils,
} from 'lucide-vue-next'
import { RouterLink, useRouter } from 'vue-router'
import { useNutritionStore } from '../../nutrition/stores/useNutritionStore'
import { useProgressStore } from '../../progress/stores/useProgressStore'
import { useSettingsStore } from '../../settings/stores/useSettingsStore'
import { useTasksStore, type Task } from '../../tasks/stores/useTasksStore'
import { useWorkoutStore } from '../../workout/stores/useWorkoutStore'
import { currentProfileSlug, profileSession } from '../../../lib/auth'
import { getProfileStorageKey } from '../../../lib/profileData'

const router = useRouter()
const settings = useSettingsStore()
const nutrition = useNutritionStore()
const workout = useWorkoutStore()
const taskStore = useTasksStore()
const progress = useProgressStore()

interface MacroTotals {
  calories: number
  protein: number
  carbs: number
  fat: number
}

interface CoachAnalysis {
  weeklySummary: string
  nutritionAdvice: string
  workoutAdvice: string
  priorityAction: string
  calorieAdjustment?: {
    direction: 'increase' | 'decrease'
    amount: 100
    rationale: string
  } | null
}

function isCoachAnalysis(value: unknown): value is CoachAnalysis {
  return (
    isRecord(value) &&
    typeof value.weeklySummary === 'string' &&
    typeof value.nutritionAdvice === 'string' &&
    typeof value.workoutAdvice === 'string' &&
    typeof value.priorityAction === 'string' &&
    (value.calorieAdjustment === undefined ||
      value.calorieAdjustment === null ||
      (isRecord(value.calorieAdjustment) &&
        (value.calorieAdjustment.direction === 'increase' ||
          value.calorieAdjustment.direction === 'decrease') &&
        value.calorieAdjustment.amount === 100 &&
        typeof value.calorieAdjustment.rationale === 'string'))
  )
}

interface StoredCoachAnalysis {
  generatedAt: string
  analysis: CoachAnalysis
}

const COACH_STORAGE_KEY = 'gym-macro-tracker:coach-analysis'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function loadCoachAnalysis(): StoredCoachAnalysis | null {
  try {
    const storageKey = getProfileStorageKey(COACH_STORAGE_KEY)
    if (!storageKey) return null
    const stored = window.localStorage.getItem(storageKey)
    if (!stored) return null
    const parsed: unknown = JSON.parse(stored)
    if (
      !isRecord(parsed) ||
      typeof parsed.generatedAt !== 'string' ||
      Number.isNaN(Date.parse(parsed.generatedAt)) ||
      !isCoachAnalysis(parsed.analysis)
    ) {
      console.error('Stored Coach IA analysis is invalid and will not be displayed.')
      return null
    }

    return {
      generatedAt: parsed.generatedAt,
      analysis: {
        weeklySummary: parsed.analysis.weeklySummary,
        nutritionAdvice: parsed.analysis.nutritionAdvice,
        workoutAdvice: parsed.analysis.workoutAdvice,
        priorityAction: parsed.analysis.priorityAction,
      },
    }
  } catch (error) {
    console.error('Unable to load Coach IA analysis from localStorage.', error)
    return null
  }
}

const coachAnalysis = ref<StoredCoachAnalysis | null>(loadCoachAnalysis())
watch(currentProfileSlug, () => {
  coachAnalysis.value = loadCoachAnalysis()
})
const isAnalyzing = ref(false)
const coachError = ref('')

function toLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const todayEntries = computed(() =>
  nutrition.entries.filter((entry) => entry.date === toLocalDateString()),
)
function sumMacros(entries: typeof nutrition.entries): MacroTotals {
  return entries.reduce(
    (totals, entry) => ({
      calories: totals.calories + entry.calories,
      protein: totals.protein + entry.protein,
      carbs: totals.carbs + entry.carbs,
      fat: totals.fat + entry.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  )
}

const todayTotals = computed(() => sumMacros(todayEntries.value))
function localDate(date: Date = new Date()): string {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 10)
}

const todayDate = computed(() => localDate())
const todayHabitCheckin = computed(
  () =>
    progress.habits.find((habit) => habit.date === todayDate.value) ?? {
      date: todayDate.value,
      creatine: false,
      cardio: false,
    },
)
const todayWeighIn = computed(
  () => progress.weighIns.filter((weighIn) => weighIn.date === todayDate.value).pop() ?? null,
)
const weighInInput = ref(todayWeighIn.value ? String(todayWeighIn.value.weight) : '')
const weighInError = ref('')
const weighInNotice = ref('')
const isSavingWeight = ref(false)
watch(todayWeighIn, (weighIn) => {
  weighInInput.value = weighIn ? String(weighIn.weight) : ''
})

const weightTrend = computed(() => {
  function averageBetween(startOffset: number): { average: number | null; days: number } {
    const readingsByDate = new Map<string, number[]>()
    for (let offset = startOffset; offset < startOffset + 7; offset += 1) {
      const date = new Date()
      date.setDate(date.getDate() - offset)
      readingsByDate.set(localDate(date), [])
    }
    for (const weighIn of progress.weighIns) {
      const readings = readingsByDate.get(weighIn.date)
      if (readings) readings.push(weighIn.weight)
    }
    const readingsByDay = [...readingsByDate.values()]
    const readings = readingsByDay.flat()
    return {
      average: readings.length
        ? readings.reduce((sum, weight) => sum + weight, 0) / readings.length
        : null,
      days: readingsByDay.filter((dayReadings) => dayReadings.length > 0).length,
    }
  }

  const current = averageBetween(0)
  const previous = averageBetween(7)
  return {
    currentAverage: current.average,
    currentDays: current.days,
    previousAverage: previous.average,
    previousDays: previous.days,
    weeklyChange:
      current.average !== null && previous.average !== null
        ? current.average - previous.average
        : null,
  }
})
const weeklyAverages = computed(() => {
  const totals = Array.from({ length: 7 }, () => ({
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
  }))
  let trackedDays = 0
  for (let daysAgo = 0; daysAgo < 7; daysAgo += 1) {
    const date = new Date()
    date.setDate(date.getDate() - daysAgo)
    const dayEntries = nutrition.entries.filter((entry) => entry.date === toLocalDateString(date))
    if (dayEntries.length > 0) trackedDays += 1
    const dayTotals = sumMacros(dayEntries)
    totals[daysAgo] = dayTotals
  }

  return {
    calories: totals.reduce((sum, day) => sum + day.calories, 0) / 7,
    protein: totals.reduce((sum, day) => sum + day.protein, 0) / 7,
    carbs: totals.reduce((sum, day) => sum + day.carbs, 0) / 7,
    fat: totals.reduce((sum, day) => sum + day.fat, 0) / 7,
    trackedDays,
  }
})
const caloriesToday = computed(() => todayTotals.value.calories)
const proteinToday = computed(() => todayTotals.value.protein)
const calorieProgress = computed(() =>
  settings.dailyGoals.calories > 0
    ? Math.min(100, (caloriesToday.value / settings.dailyGoals.calories) * 100)
    : 0,
)
const proteinProgress = computed(() =>
  settings.dailyGoals.protein > 0
    ? Math.min(100, (proteinToday.value / settings.dailyGoals.protein) * 100)
    : 0,
)

const activeSemester = computed(() => {
  const month = new Date().getMonth() + 1
  return month >= 9 || month === 1 ? '1.º Semestre' : '2.º Semestre'
})

const urgentTasks = computed(() =>
  taskStore.tasks
    .filter((task) => task.semester === activeSemester.value && !task.completed)
    .sort((a, b) => (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31'))
    .slice(0, 5),
)

function taskCategory(task: Task) {
  return taskStore.categories.find((category) => category.id === task.categoryId)
}

function courseLabel(task: Task): string {
  return settings.courses.find((item) => item.id === task.courseId)?.name ?? task.tags.join(', ')
}

function formatTaskDate(date: string | null): string {
  if (!date) return 'Sem prazo'
  return new Date(`${date}T00:00:00`).toLocaleDateString('pt-PT', {
    day: 'numeric',
    month: 'short',
  })
}

const lastCompletedSession = computed(
  () =>
    [...workout.sessions]
      .filter((session) => session.completedAt !== null)
      .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))[0] ?? null,
)

const latestWeighIn = computed(
  () => [...progress.weighIns].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null,
)
const currentWeight = computed(() => latestWeighIn.value?.weight ?? settings.currentWeight)
const recentWeightHistory = computed(() =>
  [...progress.weighIns]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10)
    .reverse()
    .map(({ date, weight }) => ({ date, weight })),
)
const recentWorkouts = computed(() =>
  [...workout.sessions]
    .filter((session) => session.completedAt !== null)
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
    .slice(0, 5)
    .map((session) => ({
      routineName: session.routineName,
      completedAt: session.completedAt ?? 0,
      exercises: session.exercises.slice(0, 20).map((exercise) => ({
        name: exercise.name,
        equipment: exercise.equipment,
        technicalNote: exercise.technicalNote,
        sets: exercise.sets
          .filter((set) => set.completed)
          .slice(0, 20)
          .map(({ weight, reps }) => ({ weight, reps })),
      })),
    })),
)
const activeGoals = computed(() => progress.goals.filter((goal) => !goal.completed))
const weightRemaining = computed(() => {
  if (currentWeight.value === null || settings.targetWeight === null) return null
  return settings.targetWeight - currentWeight.value
})

function saveDailyWeight(): void {
  weighInError.value = ''
  weighInNotice.value = ''
  const weight = Number(weighInInput.value.trim().replace(',', '.'))
  if (!Number.isFinite(weight) || weight <= 0 || weight > 500) {
    weighInError.value = 'Indica um peso válido entre 0 e 500 kg.'
    return
  }

  isSavingWeight.value = true
  try {
    const existing = todayWeighIn.value
    if (existing) {
      progress.updateWeighIn(existing.id, {
        date: todayDate.value,
        weight,
        bodyFat: existing.bodyFat,
        muscleMass: existing.muscleMass,
        note: existing.note,
        photo: existing.photo,
      })
    } else {
      progress.addWeighIn({
        date: todayDate.value,
        weight,
        bodyFat: null,
        muscleMass: null,
        note: '',
        photo: null,
      })
    }
    weighInNotice.value = 'Peso guardado.'
  } catch (error) {
    weighInError.value = error instanceof Error ? error.message : 'Não foi possível guardar o peso.'
  } finally {
    isSavingWeight.value = false
  }
}

const isApplyingCalorieAdjustment = ref(false)
const calorieAdjustmentError = ref('')
async function applyCalorieAdjustment(): Promise<void> {
  const analysisToApply = coachAnalysis.value
  const adjustment = analysisToApply?.analysis.calorieAdjustment
  const slug = currentProfileSlug.value
  const accessCode = profileSession.value?.accessCode
  if (!adjustment || !slug || !accessCode) {
    calorieAdjustmentError.value = 'Inicia sessão para atualizar as metas do perfil.'
    return
  }

  const currentGoals = { ...settings.dailyGoals }
  const calories =
    currentGoals.calories +
    (adjustment.direction === 'increase' ? adjustment.amount : -adjustment.amount)
  if (currentGoals.calories <= 0 || calories <= 0) {
    calorieAdjustmentError.value = 'As metas atuais não permitem aplicar este ajuste.'
    return
  }
  const factor = calories / currentGoals.calories
  const dailyGoals = {
    calories,
    protein: Math.round(currentGoals.protein * factor),
    carbs: Math.round(currentGoals.carbs * factor),
    fat: Math.round(currentGoals.fat * factor),
  }

  isApplyingCalorieAdjustment.value = true
  calorieAdjustmentError.value = ''
  try {
    const response = await fetch('/api/profile?action=update-profile-goals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileSlug: slug,
        accessCode,
        currentGoals,
        dailyGoals,
      }),
    })
    let responseBody: unknown
    try {
      responseBody = await response.json()
    } catch (error) {
      throw new Error('O servidor devolveu uma resposta inválida.', { cause: error })
    }
    if (!response.ok) {
      const message =
        isRecord(responseBody) && typeof responseBody.error === 'string'
          ? responseBody.error
          : 'Não foi possível atualizar as metas.'
      throw new Error(message)
    }
    if (currentProfileSlug.value !== slug) return
    settings.dailyGoals = dailyGoals
    if (profileSession.value) profileSession.value.dailyGoals = dailyGoals
    if (analysisToApply && coachAnalysis.value?.generatedAt === analysisToApply.generatedAt) {
      const updatedAnalysis: StoredCoachAnalysis = {
        ...analysisToApply,
        analysis: { ...analysisToApply.analysis, calorieAdjustment: null },
      }
      const storageKey = getProfileStorageKey(COACH_STORAGE_KEY, slug)
      if (storageKey) {
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(updatedAnalysis))
        } catch (error) {
          console.error('Unable to save the applied Coach IA recommendation.', error)
        }
      }
      coachAnalysis.value = updatedAnalysis
    }
  } catch (error) {
    calorieAdjustmentError.value =
      error instanceof Error ? error.message : 'Não foi possível atualizar as metas.'
  } finally {
    isApplyingCalorieAdjustment.value = false
  }
}

function formatWeight(weight: number): string {
  return `${weight.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} kg`
}

function formatSessionDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('pt-PT', {
    day: 'numeric',
    month: 'short',
  })
}

function formatCoachDate(timestamp: string): string {
  return new Date(timestamp).toLocaleString('pt-PT', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

async function analyzeProgress(): Promise<void> {
  const profileSlug = currentProfileSlug.value
  const sessionProfile = profileSession.value
  if (!profileSlug || !sessionProfile?.accessCode) {
    coachError.value = 'Inicia sessão para gerar uma análise.'
    return
  }

  isAnalyzing.value = true
  coachError.value = ''
  try {
    const response = await fetch('/api/coach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileSlug,
        accessCode: sessionProfile.accessCode,
        profile: {
          currentWeight: currentWeight.value,
          targetWeight: settings.targetWeight,
          dailyGoals: settings.dailyGoals,
          notes: settings.coachNotes,
        },
        today: {
          entries: todayEntries.value.map(
            ({ foodName, meal, grams, calories, protein, carbs, fat }) => ({
              foodName,
              meal,
              grams,
              calories,
              protein,
              carbs,
              fat,
            }),
          ),
          totals: todayTotals.value,
        },
        weeklyAverages: weeklyAverages.value,
        weightTrend: weightTrend.value,
        weightHistory: recentWeightHistory.value,
        habits: {
          creatine: todayHabitCheckin.value.creatine,
          cardio: todayHabitCheckin.value.cardio,
        },
        recentWorkouts: recentWorkouts.value,
      }),
    })

    let responseBody: unknown
    try {
      responseBody = await response.json()
    } catch (error) {
      throw new Error('O servidor devolveu uma resposta inválida.', { cause: error })
    }

    if (!response.ok) {
      const message =
        isRecord(responseBody) && typeof responseBody.error === 'string'
          ? responseBody.error
          : 'Não foi possível gerar a análise do Coach IA.'
      throw new Error(message)
    }

    if (!isCoachAnalysis(responseBody)) {
      throw new Error('O servidor devolveu uma análise incompleta.')
    }
    if (currentProfileSlug.value !== profileSlug) return

    const storageKey = getProfileStorageKey(COACH_STORAGE_KEY, profileSlug)
    if (!storageKey) return

    const saved: StoredCoachAnalysis = {
      generatedAt: new Date().toISOString(),
      analysis: {
        weeklySummary: responseBody.weeklySummary,
        nutritionAdvice: responseBody.nutritionAdvice,
        workoutAdvice: responseBody.workoutAdvice,
        priorityAction: responseBody.priorityAction,
        calorieAdjustment: responseBody.calorieAdjustment ?? null,
      },
    }
    window.localStorage.setItem(storageKey, JSON.stringify(saved))
    coachAnalysis.value = saved
  } catch (error) {
    coachError.value =
      error instanceof Error ? error.message : 'Não foi possível gerar a análise do Coach IA.'
  } finally {
    isAnalyzing.value = false
  }
}

function startSuggestedWorkout(): void {
  if (!workout.selectedRoutine) {
    void router.push('/workout')
    return
  }
  try {
    workout.startSession(workout.selectedRoutine.id)
  } catch {
    void router.push('/workout')
    return
  }
  void router.push('/workout')
}

function completeTask(id: string, event: Event): void {
  event.stopPropagation()
  taskStore.toggleTask(id)
}
</script>

<template>
  <section class="space-y-5">
    <header class="flex items-center justify-between gap-3">
      <div>
        <p class="text-sm font-medium text-zinc-500">O teu resumo diário</p>
        <h1 class="mt-1 text-3xl font-semibold tracking-tight">Hoje</h1>
      </div>
      <div class="flex items-center gap-2">
        <span
          class="max-w-32 truncate rounded-full border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-400"
          :title="`${settings.gymName} · ${settings.equipmentBrand}`"
        >
          {{ settings.gymName }}
        </span>
        <RouterLink
          to="/settings"
          aria-label="Abrir definições"
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:border-zinc-700 hover:text-white"
        >
          <Settings :size="20" />
        </RouterLink>
      </div>
    </header>

    <article
      role="link"
      tabindex="0"
      aria-label="Abrir Nutrição"
      class="cursor-pointer rounded-2xl border border-zinc-800 bg-zinc-900 p-4 transition hover:border-zinc-700"
      @click="router.push('/nutrition')"
      @keydown.enter="router.push('/nutrition')"
    >
      <div class="flex items-start justify-between">
        <div class="flex items-center gap-2">
          <span
            class="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-400/10 text-orange-300"
          >
            <Utensils :size="18" />
          </span>
          <div>
            <p class="text-sm font-semibold">Nutrição</p>
            <p class="text-xs text-zinc-500">Resumo de hoje</p>
          </div>
        </div>
        <ArrowUpRight :size="18" class="text-zinc-500" />
      </div>

      <div class="mt-4 grid grid-cols-2 gap-3">
        <div>
          <p class="text-xs text-zinc-500">Calorias</p>
          <p class="mt-1 text-lg font-semibold tabular-nums">
            {{ Math.round(caloriesToday) }}
            <span class="text-xs font-normal text-zinc-500"
              >/ {{ settings.dailyGoals.calories }}</span
            >
          </p>
          <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800">
            <div
              class="h-full rounded-full bg-lime-300"
              :style="{ width: `${calorieProgress}%` }"
            />
          </div>
        </div>
        <div>
          <p class="text-xs text-zinc-500">Proteína</p>
          <p class="mt-1 text-lg font-semibold tabular-nums">
            {{ Math.round(proteinToday) }} g
            <span class="text-xs font-normal text-zinc-500"
              >/ {{ settings.dailyGoals.protein }} g</span
            >
          </p>
          <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800">
            <div class="h-full rounded-full bg-sky-300" :style="{ width: `${proteinProgress}%` }" />
          </div>
        </div>
      </div>
      <div class="mt-3 flex items-center justify-between">
        <p class="text-xs text-zinc-400">
          Faltam
          {{
            Math.max(0, Math.round(settings.dailyGoals.calories - caloriesToday)).toLocaleString(
              'pt-PT',
            )
          }}
          kcal
        </p>
        <RouterLink
          to="/nutrition"
          class="rounded-lg bg-lime-300 px-3 py-2 text-xs font-bold text-zinc-950"
          @click.stop
        >
          Registar comida
        </RouterLink>
      </div>
    </article>

    <article class="rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5 sm:p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Check :size="16" class="text-lime-300" />
          <h2 class="text-sm font-semibold">Hábitos de hoje</h2>
        </div>
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            :aria-pressed="todayHabitCheckin.creatine"
            class="rounded-full border px-3 py-2 text-xs font-medium transition"
            :class="
              todayHabitCheckin.creatine
                ? 'border-lime-300/50 bg-lime-300/10 text-lime-200'
                : 'border-zinc-700 text-zinc-400 hover:border-zinc-500'
            "
            @click="progress.toggleDailyHabit(todayDate, 'creatine')"
          >
            Creatina {{ todayHabitCheckin.creatine ? '✓' : 'tomada' }}
          </button>
          <button
            type="button"
            :aria-pressed="todayHabitCheckin.cardio"
            class="rounded-full border px-3 py-2 text-xs font-medium transition"
            :class="
              todayHabitCheckin.cardio
                ? 'border-lime-300/50 bg-lime-300/10 text-lime-200'
                : 'border-zinc-700 text-zinc-400 hover:border-zinc-500'
            "
            @click="progress.toggleDailyHabit(todayDate, 'cardio')"
          >
            Cardio {{ todayHabitCheckin.cardio ? '✓' : 'concluído' }}
          </button>
        </div>
      </div>
    </article>

    <article class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 class="text-sm font-semibold">Peso em jejum</h2>
          <p class="mt-1 text-xs text-zinc-500">
            {{ todayWeighIn ? 'Registo de hoje · editável' : 'Regista o peso de hoje' }}
            <span v-if="currentWeight !== null"> · Último: {{ formatWeight(currentWeight) }}</span>
          </p>
        </div>
        <form
          class="flex min-w-0 flex-1 items-center justify-end gap-2 sm:flex-none"
          @submit.prevent="saveDailyWeight"
        >
          <label class="sr-only" for="daily-weigh-in">Peso em jejum em quilogramas</label>
          <input
            id="daily-weigh-in"
            v-model="weighInInput"
            type="number"
            inputmode="decimal"
            min="0.1"
            max="500"
            step="0.1"
            placeholder="kg"
            class="w-24 min-w-0 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm tabular-nums outline-none focus:border-lime-300"
          />
          <button
            type="submit"
            :disabled="isSavingWeight"
            class="min-h-10 shrink-0 rounded-lg bg-lime-300 px-3 py-2 text-xs font-bold text-zinc-950 disabled:opacity-50"
          >
            {{ isSavingWeight ? 'A guardar…' : 'Guardar' }}
          </button>
        </form>
      </div>
      <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span class="text-zinc-400">
          Média 7 dias:
          <strong class="text-zinc-200">
            {{
              weightTrend.currentAverage === null ? '—' : formatWeight(weightTrend.currentAverage)
            }}
          </strong>
          <span v-if="weightTrend.currentDays">
            · {{ weightTrend.currentDays }}/7 dias com registo
          </span>
        </span>
        <span class="text-zinc-500">
          Tendência:
          <strong
            :class="
              weightTrend.weeklyChange === null
                ? 'text-zinc-400'
                : weightTrend.weeklyChange < 0
                  ? 'text-lime-200'
                  : weightTrend.weeklyChange > 0
                    ? 'text-amber-200'
                    : 'text-zinc-200'
            "
          >
            {{
              weightTrend.weeklyChange === null
                ? 'aguarda 2 semanas'
                : weightTrend.weeklyChange === 0
                  ? 'estável (0,00 kg/sem)'
                  : `${weightTrend.weeklyChange > 0 ? 'a subir ' : 'a descer '}${weightTrend.weeklyChange > 0 ? '+' : ''}${weightTrend.weeklyChange.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg/sem`
            }}
          </strong>
        </span>
      </div>
      <p v-if="weighInError" role="alert" class="mt-2 text-xs text-rose-300">
        {{ weighInError }}
      </p>
      <p v-else-if="weighInNotice" role="status" class="mt-2 text-xs text-lime-200">
        {{ weighInNotice }}
      </p>
    </article>

    <article class="rounded-2xl border border-violet-300/20 bg-zinc-900 p-4">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-2">
          <span
            class="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-300/10 text-violet-300"
          >
            <Sparkles :size="18" />
          </span>
          <div>
            <h2 class="text-sm font-semibold">Coach IA</h2>
            <p class="text-xs text-zinc-500">Orientação baseada nos teus registos</p>
          </div>
        </div>
        <button
          v-if="coachAnalysis"
          type="button"
          :disabled="isAnalyzing || isApplyingCalorieAdjustment"
          class="flex shrink-0 items-center gap-2 rounded-xl border border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-violet-300/50 hover:text-violet-200 disabled:cursor-wait disabled:opacity-50"
          @click="analyzeProgress"
        >
          <RefreshCw :size="14" :class="{ 'animate-spin': isAnalyzing }" />
          Atualizar
        </button>
      </div>

      <button
        v-if="!coachAnalysis"
        type="button"
        :disabled="isAnalyzing"
        class="mt-4 w-full rounded-xl bg-violet-300 px-3 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-violet-200 disabled:cursor-wait disabled:opacity-60"
        @click="analyzeProgress"
      >
        {{ isAnalyzing ? 'A analisar…' : 'Analisar o meu progresso' }}
      </button>

      <p v-if="coachError" role="alert" class="mt-3 text-sm text-rose-300">
        {{ coachError }}
      </p>

      <div v-if="coachAnalysis" class="mt-4 space-y-3">
        <section class="rounded-xl border border-lime-300/20 bg-lime-300/5 p-3">
          <h3 class="text-xs font-semibold uppercase tracking-wide text-lime-300">
            Ação prioritária de hoje
          </h3>
          <p class="mt-1.5 text-sm font-medium leading-5 text-zinc-100">
            {{ coachAnalysis.analysis.priorityAction }}
          </p>
        </section>
        <section>
          <h3 class="text-xs font-semibold text-zinc-400">Balanço da semana</h3>
          <p class="mt-1 text-sm leading-5 text-zinc-300">
            {{ coachAnalysis.analysis.weeklySummary }}
          </p>
        </section>
        <section>
          <h3 class="text-xs font-semibold text-zinc-400">Plano para fechar a comida hoje</h3>
          <p class="mt-1 text-sm leading-5 text-zinc-300">
            {{ coachAnalysis.analysis.nutritionAdvice }}
          </p>
        </section>
        <section
          v-if="coachAnalysis.analysis.calorieAdjustment"
          class="rounded-xl border border-amber-300/20 bg-amber-300/5 p-3"
        >
          <h3 class="text-xs font-semibold text-amber-200">Ajuste sugerido às metas</h3>
          <p class="mt-1 text-sm leading-5 text-zinc-300">
            {{ coachAnalysis.analysis.calorieAdjustment.direction === 'increase' ? '+' : '−' }}
            {{ coachAnalysis.analysis.calorieAdjustment.amount }} kcal/dia ·
            {{ coachAnalysis.analysis.calorieAdjustment.rationale }}
          </p>
          <button
            type="button"
            :disabled="isApplyingCalorieAdjustment || isAnalyzing"
            class="mt-3 min-h-10 w-full rounded-lg bg-amber-200 px-3 py-2 text-sm font-bold text-zinc-950 disabled:cursor-wait disabled:opacity-50"
            @click="applyCalorieAdjustment"
          >
            {{ isApplyingCalorieAdjustment ? 'A aplicar…' : 'Aplicar ajuste às metas' }}
          </button>
          <p v-if="calorieAdjustmentError" role="alert" class="mt-2 text-xs text-rose-300">
            {{ calorieAdjustmentError }}
          </p>
        </section>
        <section>
          <h3 class="text-xs font-semibold text-zinc-400">Foco do treino</h3>
          <p class="mt-1 text-sm leading-5 text-zinc-300">
            {{ coachAnalysis.analysis.workoutAdvice }}
          </p>
        </section>
        <p class="border-t border-zinc-800 pt-2 text-xs text-zinc-500">
          Análise de {{ formatCoachDate(coachAnalysis.generatedAt) }}
        </p>
      </div>
    </article>

    <article
      role="link"
      tabindex="0"
      aria-label="Abrir Treino"
      class="cursor-pointer rounded-2xl border border-zinc-800 bg-zinc-900 p-4 transition hover:border-zinc-700"
      @click="router.push('/workout')"
      @keydown.enter="router.push('/workout')"
    >
      <div class="flex items-start justify-between">
        <div class="flex items-center gap-2">
          <span
            class="flex h-9 w-9 items-center justify-center rounded-xl bg-lime-300/10 text-lime-300"
          >
            <Dumbbell :size="18" />
          </span>
          <div>
            <p class="text-sm font-semibold">Treino</p>
            <p class="text-xs text-zinc-500">
              {{ workout.activeSession ? 'Sessão em curso' : 'Plano de treino' }}
            </p>
          </div>
        </div>
        <ArrowUpRight :size="18" class="text-zinc-500" />
      </div>

      <template v-if="workout.activeSession">
        <p class="mt-4 text-lg font-semibold">{{ workout.activeSession.routineName }}</p>
        <p class="mt-1 text-xs text-zinc-400">
          {{ workout.activeSession.exercises.length }} exercícios
        </p>
        <button
          type="button"
          class="mt-3 w-full rounded-xl bg-lime-300 px-3 py-2.5 text-sm font-bold text-zinc-950"
          @click.stop="router.push('/workout')"
        >
          Retomar sessão
        </button>
      </template>
      <template v-else>
        <p class="mt-4 text-lg font-semibold">
          {{
            lastCompletedSession?.routineName ??
            workout.selectedRoutine?.name ??
            'Cria a tua primeira rotina'
          }}
        </p>
        <p class="mt-1 text-xs text-zinc-400">
          {{
            lastCompletedSession?.completedAt
              ? `Última: ${formatSessionDate(lastCompletedSession.completedAt)}`
              : workout.selectedRoutine
                ? 'Próxima rotina sugerida'
                : 'Sem sessões ou rotinas registadas'
          }}
        </p>
        <button
          type="button"
          class="mt-3 w-full rounded-xl border border-lime-300/30 bg-lime-300/10 px-3 py-2.5 text-sm font-bold text-lime-300"
          @click.stop="startSuggestedWorkout"
        >
          {{ workout.selectedRoutine ? 'Iniciar treino' : 'Abrir treino' }}
        </button>
      </template>
    </article>

    <article
      role="link"
      tabindex="0"
      aria-label="Abrir Tarefas"
      class="cursor-pointer rounded-2xl border border-zinc-800 bg-zinc-900 p-4 transition hover:border-zinc-700"
      @click="router.push('/tasks')"
      @keydown.enter="router.push('/tasks')"
    >
      <div class="flex items-start justify-between">
        <div class="flex items-center gap-2">
          <span
            class="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-300/10 text-violet-300"
          >
            <ListTodo :size="18" />
          </span>
          <div>
            <p class="text-sm font-semibold">Tarefas</p>
            <p class="text-xs text-zinc-500">{{ activeSemester }} · tarefas relevantes</p>
          </div>
        </div>
        <ArrowUpRight :size="18" class="text-zinc-500" />
      </div>

      <div v-if="urgentTasks.length" class="mt-3 divide-y divide-zinc-800">
        <div
          v-for="task in urgentTasks"
          :key="task.id"
          class="flex items-center gap-3 py-2.5 first:pt-1"
        >
          <button
            type="button"
            :aria-label="`Concluir ${task.title}`"
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-zinc-700 text-zinc-500 transition hover:border-lime-300 hover:text-lime-300"
            @click="completeTask(task.id, $event)"
          >
            <Check :size="14" />
          </button>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">{{ task.title }}</p>
            <div class="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
              <span
                class="max-w-full truncate rounded-full px-2 py-0.5 text-[10px] font-medium"
                :style="{
                  color: taskCategory(task)?.color ?? '#a1a1aa',
                  backgroundColor: `${taskCategory(task)?.color ?? '#a1a1aa'}20`,
                }"
              >
                {{ taskCategory(task)?.name ?? 'Tarefas' }}
              </span>
              <span v-if="courseLabel(task)" class="min-w-0 truncate text-[11px] text-zinc-500">
                {{ courseLabel(task) }}
              </span>
            </div>
          </div>
          <span class="shrink-0 text-xs text-zinc-400">{{ formatTaskDate(task.dueDate) }}</span>
        </div>
      </div>
      <p v-else class="mt-4 rounded-xl bg-zinc-950/60 px-3 py-3 text-sm text-zinc-500">
        Não há tarefas pendentes neste semestre.
      </p>
    </article>

    <article
      role="link"
      tabindex="0"
      aria-label="Abrir Progresso"
      class="cursor-pointer rounded-2xl border border-zinc-800 bg-zinc-900 p-4 transition hover:border-zinc-700"
      @click="router.push('/progress')"
      @keydown.enter="router.push('/progress')"
    >
      <div class="flex items-start justify-between">
        <div class="flex items-center gap-2">
          <span
            class="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-300/10 text-sky-300"
          >
            <Target :size="18" />
          </span>
          <div>
            <p class="text-sm font-semibold">Progresso & Objetivos</p>
            <p class="text-xs text-zinc-500">{{ activeGoals.length }} objetivo(s) ativo(s)</p>
          </div>
        </div>
        <ArrowUpRight :size="18" class="text-zinc-500" />
      </div>

      <div class="mt-4 flex items-end justify-between gap-3">
        <div>
          <p class="text-xs text-zinc-500">Peso atual</p>
          <p class="mt-1 text-xl font-semibold">
            {{ currentWeight === null ? '—' : formatWeight(currentWeight) }}
          </p>
        </div>
        <div class="text-right">
          <p class="text-xs text-zinc-500">Peso alvo</p>
          <p class="mt-1 text-sm font-semibold text-zinc-300">
            {{ settings.targetWeight === null ? '—' : formatWeight(settings.targetWeight) }}
          </p>
        </div>
      </div>
      <p class="mt-2 text-xs text-zinc-400">
        <template v-if="weightRemaining === null"
          >Define peso atual e alvo nas definições.</template
        >
        <template v-else-if="Math.abs(weightRemaining) < 0.05">Peso alvo atingido.</template>
        <template v-else>
          Faltam {{ formatWeight(Math.abs(weightRemaining)) }} para
          {{ weightRemaining > 0 ? 'atingir o alvo, aumentando' : 'atingir o alvo, reduzindo' }} o
          peso.
        </template>
      </p>
      <p v-if="activeGoals.length" class="mt-3 truncate text-xs text-lime-300">
        {{
          activeGoals
            .slice(0, 2)
            .map((goal) => goal.title)
            .join(' · ')
        }}
      </p>
    </article>
  </section>
</template>
