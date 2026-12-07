<script setup lang="ts">
import { computed } from 'vue'
import {
  ArrowUpRight,
  Check,
  Dumbbell,
  ListTodo,
  Settings,
  Target,
  Utensils,
} from 'lucide-vue-next'
import { RouterLink, useRouter } from 'vue-router'
import { useNutritionStore } from '../../nutrition/stores/useNutritionStore'
import { useProgressStore } from '../../progress/stores/useProgressStore'
import { useSettingsStore } from '../../settings/stores/useSettingsStore'
import { useTasksStore, type Task } from '../../tasks/stores/useTasksStore'
import { useWorkoutStore } from '../../workout/stores/useWorkoutStore'

const router = useRouter()
const settings = useSettingsStore()
const nutrition = useNutritionStore()
const workout = useWorkoutStore()
const taskStore = useTasksStore()
const progress = useProgressStore()

function toLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const todayEntries = computed(() =>
  nutrition.entries.filter((entry) => entry.date === toLocalDateString()),
)
const caloriesToday = computed(() =>
  todayEntries.value.reduce((total, entry) => total + entry.calories, 0),
)
const proteinToday = computed(() =>
  todayEntries.value.reduce((total, entry) => total + entry.protein, 0),
)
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
    .slice(0, 3),
)

function courseLabel(task: Task): string {
  const course = settings.courses.find((item) => item.id === task.courseId)
  return course?.name ?? (task.category === 'Geral' ? 'Geral' : task.tags.join(', ') || 'Universidade')
}

function formatTaskDate(date: string | null): string {
  if (!date) return 'Sem prazo'
  return new Date(`${date}T00:00:00`).toLocaleDateString('pt-PT', {
    day: 'numeric',
    month: 'short',
  })
}

const lastCompletedSession = computed(() =>
  [...workout.sessions]
    .filter((session) => session.completedAt !== null)
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))[0] ?? null,
)

const latestWeighIn = computed(() =>
  [...progress.weighIns].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null,
)
const currentWeight = computed(() => latestWeighIn.value?.weight ?? settings.currentWeight)
const activeGoals = computed(() => progress.goals.filter((goal) => !goal.completed))
const weightRemaining = computed(() => {
  if (currentWeight.value === null || settings.targetWeight === null) return null
  return settings.targetWeight - currentWeight.value
})

function formatWeight(weight: number): string {
  return `${weight.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} kg`
}

function formatSessionDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('pt-PT', {
    day: 'numeric',
    month: 'short',
  })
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
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-400/10 text-orange-300">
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
            <span class="text-xs font-normal text-zinc-500">/ {{ settings.dailyGoals.calories }}</span>
          </p>
          <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800">
            <div class="h-full rounded-full bg-lime-300" :style="{ width: `${calorieProgress}%` }" />
          </div>
        </div>
        <div>
          <p class="text-xs text-zinc-500">Proteína</p>
          <p class="mt-1 text-lg font-semibold tabular-nums">
            {{ Math.round(proteinToday) }} g
            <span class="text-xs font-normal text-zinc-500">/ {{ settings.dailyGoals.protein }} g</span>
          </p>
          <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800">
            <div class="h-full rounded-full bg-sky-300" :style="{ width: `${proteinProgress}%` }" />
          </div>
        </div>
      </div>
      <div class="mt-3 flex items-center justify-between">
        <p class="text-xs text-zinc-400">
          Faltam
          {{ Math.max(0, Math.round(settings.dailyGoals.calories - caloriesToday)).toLocaleString('pt-PT') }}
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
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-lime-300/10 text-lime-300">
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
          {{ lastCompletedSession?.routineName ?? workout.selectedRoutine?.name ?? 'Cria a tua primeira rotina' }}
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
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-300/10 text-violet-300">
            <ListTodo :size="18" />
          </span>
          <div>
            <p class="text-sm font-semibold">Tarefas</p>
            <p class="text-xs text-zinc-500">Uni & Geral · {{ activeSemester }}</p>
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
            <p class="mt-0.5 truncate text-xs text-zinc-500">{{ courseLabel(task) }}</p>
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
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-300/10 text-sky-300">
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
          <p class="mt-1 text-xl font-semibold">{{ currentWeight === null ? '—' : formatWeight(currentWeight) }}</p>
        </div>
        <div class="text-right">
          <p class="text-xs text-zinc-500">Peso alvo</p>
          <p class="mt-1 text-sm font-semibold text-zinc-300">
            {{ settings.targetWeight === null ? '—' : formatWeight(settings.targetWeight) }}
          </p>
        </div>
      </div>
      <p class="mt-2 text-xs text-zinc-400">
        <template v-if="weightRemaining === null">Define peso atual e alvo nas definições.</template>
        <template v-else-if="Math.abs(weightRemaining) < 0.05">Peso alvo atingido.</template>
        <template v-else>
          Faltam {{ formatWeight(Math.abs(weightRemaining)) }} para
          {{ weightRemaining > 0 ? 'atingir o alvo, aumentando' : 'atingir o alvo, reduzindo' }} o peso.
        </template>
      </p>
      <p v-if="activeGoals.length" class="mt-3 truncate text-xs text-lime-300">
        {{ activeGoals.slice(0, 2).map((goal) => goal.title).join(' · ') }}
      </p>
    </article>
  </section>
</template>
