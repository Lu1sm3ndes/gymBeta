<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CalendarDays, Check, Plus, Trash2 } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'
import {
  getCourseGradeSummary,
  useSettingsStore,
  type Course,
  type Semester,
} from '../../settings/stores/useSettingsStore'
import { useTasksStore, type Task, type TaskCategory } from '../stores/useTasksStore'

const taskStore = useTasksStore()
const settings = useSettingsStore()
const semesters: Semester[] = ['1.º Semestre', '2.º Semestre']
const categoryFilters: Array<'Todas' | TaskCategory> = ['Todas', 'Uni', 'Geral']
const selectedSemester = ref<Semester>('1.º Semestre')
const selectedCourseFilter = ref('all')
const categoryFilter = ref<'Todas' | TaskCategory>('Todas')
const isFormOpen = ref(false)
const title = ref('')
const category = ref<TaskCategory>('Uni')
const formSemester = ref<Semester>('1.º Semestre')
const formCourseId = ref('')
const dueDate = ref('')
const formError = ref('')

const currentCourses = computed(() =>
  settings.courses.filter((course) => course.semester === selectedSemester.value),
)
const formCourses = computed(() =>
  settings.courses.filter((course) => course.semester === formSemester.value),
)
const selectedFilterCourse = computed(() =>
  currentCourses.value.find((course) => course.id === selectedCourseFilter.value),
)
const pendingCount = computed(
  () =>
    taskStore.tasks.filter((task) => task.semester === selectedSemester.value && !task.completed)
      .length,
)

watch(selectedSemester, () => {
  selectedCourseFilter.value = 'all'
})

watch(
  formCourses,
  (courses) => {
    if (!courses.some((course) => course.id === formCourseId.value)) {
      formCourseId.value = courses[0]?.id ?? ''
    }
  },
  { immediate: true },
)

const visibleTasks = computed(() =>
  taskStore.tasks
    .filter((task) => task.semester === selectedSemester.value)
    .filter((task) => categoryFilter.value === 'Todas' || task.category === categoryFilter.value)
    .filter((task) => {
      if (selectedCourseFilter.value === 'all') return true
      const course = selectedFilterCourse.value
      if (!course) return false
      return task.courseId === course.id || task.tags.includes(course.name)
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed)
      return (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31')
    }),
)

watch(currentCourses, (courses) => {
  if (
    selectedCourseFilter.value !== 'all' &&
    !courses.some((course) => course.id === selectedCourseFilter.value)
  ) {
    selectedCourseFilter.value = 'all'
  }
})

function addTask(): void {
  if (!title.value.trim()) {
    formError.value = 'Escreve um nome para a tarefa.'
    return
  }

  if (category.value === 'Uni' && !formCourseId.value) {
    formError.value = 'Adiciona ou seleciona uma cadeira para este semestre.'
    return
  }

  const course =
    category.value === 'Uni'
      ? formCourses.value.find((item) => item.id === formCourseId.value)
      : undefined

  taskStore.addTask({
    title: title.value,
    category: category.value,
    semester: formSemester.value,
    courseId: course?.id ?? null,
    tags: course ? [course.name] : [],
    dueDate: dueDate.value || null,
  })

  title.value = ''
  dueDate.value = ''
  formError.value = ''
  isFormOpen.value = false
}

function formatDueDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('pt-PT', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function isOverdue(task: Task): boolean {
  if (task.completed || !task.dueDate) return false
  const today = new Date()
  const todayString = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-')
  return task.dueDate < todayString
}

function courseLabel(task: Task): string {
  return (
    settings.courses.find((course) => course.id === task.courseId)?.name ?? task.tags.join(', ')
  )
}

function courseGradeSummary(course: Course): string {
  const summary = getCourseGradeSummary(course)
  const guaranteed = `${summary.guaranteed.toFixed(1)}/20 garantidos`
  if (!summary.nextAssessment) return `${guaranteed} · sem avaliações pendentes`
  if (summary.requiredOnNext === null) {
    return `${guaranteed} · define a ponderação de ${summary.nextAssessment.name}`
  }
  if (summary.requiredOnNext > 20) {
    return `${guaranteed} · ${summary.nextAssessment.name}: mais de 20/20 para atingir 10`
  }
  return `${guaranteed} · ${summary.nextAssessment.name}: ${summary.requiredOnNext.toFixed(1)}/20 para atingir 10`
}
</script>

<template>
  <section class="space-y-6">
    <header class="flex items-end justify-between">
      <div>
        <p class="text-sm font-medium text-zinc-500">Universidade e dia a dia</p>
        <h1 class="mt-1 text-3xl font-semibold tracking-tight">Tarefas</h1>
      </div>
      <button
        type="button"
        aria-label="Adicionar tarefa"
        class="flex h-11 w-11 items-center justify-center rounded-full bg-lime-300 text-zinc-950"
        @click="isFormOpen = !isFormOpen"
      >
        <Plus :size="20" />
      </button>
    </header>

    <form
      v-if="isFormOpen"
      class="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
      @submit.prevent="addTask"
    >
      <h2 class="font-semibold">Nova tarefa</h2>
      <label class="block space-y-2">
        <span class="text-sm text-zinc-400">O que tens de fazer?</span>
        <input
          v-model="title"
          type="text"
          maxlength="120"
          required
          placeholder="Nome da tarefa"
          class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none transition placeholder:text-zinc-600 focus:border-lime-300"
        />
      </label>
      <label class="block space-y-2">
        <span class="text-sm text-zinc-400">Semestre</span>
        <select
          v-model="formSemester"
          class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-lime-300"
        >
          <option v-for="semester in semesters" :key="semester" :value="semester">
            {{ semester }}
          </option>
        </select>
      </label>
      <label class="block space-y-2">
        <span class="text-sm text-zinc-400">Categoria</span>
        <select
          v-model="category"
          class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-lime-300"
        >
          <option value="Uni">Uni</option>
          <option value="Geral">Geral</option>
        </select>
      </label>
      <label v-if="category === 'Uni' && formCourses.length" class="block space-y-2">
        <span class="text-sm text-zinc-400">Cadeira</span>
        <select
          v-model="formCourseId"
          class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-lime-300"
        >
          <option v-for="course in formCourses" :key="course.id" :value="course.id">
            {{ course.name }}
          </option>
        </select>
      </label>
      <p v-else-if="category === 'Uni'" class="text-sm text-zinc-500">
        Ainda não há cadeiras neste semestre.
        <RouterLink to="/settings" class="text-lime-300">Gerir cadeiras nas definições</RouterLink>.
      </p>
      <label class="block space-y-2">
        <span class="text-sm text-zinc-400">Data limite (opcional)</span>
        <input
          v-model="dueDate"
          type="date"
          class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm text-zinc-200 outline-none focus:border-lime-300"
        />
      </label>
      <p v-if="formError" aria-live="polite" class="text-sm text-red-300">{{ formError }}</p>
      <div class="flex gap-2">
        <button
          type="button"
          class="flex-1 rounded-xl border border-zinc-700 px-4 py-3 text-sm font-medium text-zinc-300"
          @click="isFormOpen = false"
        >
          Cancelar
        </button>
        <button
          type="submit"
          class="flex-1 rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950"
        >
          Guardar tarefa
        </button>
      </div>
    </form>

    <div class="grid grid-cols-2 gap-3">
      <div class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <p class="text-sm text-zinc-500">Por fazer neste semestre</p>
        <p class="mt-2 text-2xl font-semibold">{{ pendingCount }}</p>
      </div>
      <div class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <p class="text-sm text-zinc-500">Tarefas da cadeira</p>
        <p class="mt-2 text-sm font-medium">
          {{ currentCourses.length }} {{ currentCourses.length === 1 ? 'cadeira' : 'cadeiras' }}
        </p>
      </div>
    </div>

    <section v-if="currentCourses.length" aria-label="Notas das cadeiras" class="space-y-2">
      <article
        v-for="course in currentCourses"
        :key="course.id"
        class="rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3"
      >
        <h2 class="text-sm font-semibold">{{ course.name }}</h2>
        <p class="mt-1 text-xs text-zinc-400">{{ courseGradeSummary(course) }}</p>
        <p class="mt-1 text-[11px] text-zinc-600">
          Nota ponderada com as avaliações registadas; configura os elementos nas Definições.
        </p>
      </article>
    </section>

    <section aria-labelledby="semester-filter-title" class="space-y-3">
      <h2 id="semester-filter-title" class="text-sm font-semibold text-zinc-400">Semestre</h2>
      <div class="grid grid-cols-2 gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-1.5">
        <button
          v-for="semester in semesters"
          :key="semester"
          type="button"
          :aria-pressed="selectedSemester === semester"
          class="rounded-xl px-3 py-2.5 text-sm font-medium transition"
          :class="
            selectedSemester === semester
              ? 'bg-lime-300 text-zinc-950'
              : 'text-zinc-400 hover:text-white'
          "
          @click="selectedSemester = semester"
        >
          {{ semester }}
        </button>
      </div>
    </section>

    <section aria-labelledby="course-filter-title" class="space-y-3">
      <h2 id="course-filter-title" class="text-sm font-semibold text-zinc-400">
        Filtrar por cadeira
      </h2>
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          :aria-pressed="selectedCourseFilter === 'all'"
          class="rounded-full border px-3 py-2 text-xs font-medium transition"
          :class="
            selectedCourseFilter === 'all'
              ? 'border-lime-300 bg-lime-300 text-zinc-950'
              : 'border-zinc-800 bg-zinc-900 text-zinc-400'
          "
          @click="selectedCourseFilter = 'all'"
        >
          Todas as cadeiras
        </button>
        <button
          v-for="course in currentCourses"
          :key="course.id"
          type="button"
          :aria-pressed="selectedCourseFilter === course.id"
          class="rounded-full border px-3 py-2 text-xs font-medium transition"
          :class="
            selectedCourseFilter === course.id
              ? 'border-lime-300 bg-lime-300 text-zinc-950'
              : 'border-zinc-800 bg-zinc-900 text-zinc-400'
          "
          @click="selectedCourseFilter = course.id"
        >
          {{ course.name }}
        </button>
      </div>
      <div
        v-if="selectedFilterCourse"
        class="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3"
      >
        <p class="text-xs text-zinc-500">Método de avaliação ativo</p>
        <p class="mt-1 text-sm font-medium text-zinc-200">
          {{ selectedFilterCourse.evaluationMethod || 'Por definir' }}
        </p>
      </div>
    </section>

    <section aria-labelledby="category-filter-title" class="space-y-3">
      <h2 id="category-filter-title" class="text-sm font-semibold text-zinc-400">Categoria</h2>
      <div class="flex gap-2">
        <button
          v-for="filter in categoryFilters"
          :key="filter"
          type="button"
          :aria-pressed="categoryFilter === filter"
          class="rounded-full border px-4 py-2 text-xs font-medium transition"
          :class="
            categoryFilter === filter
              ? 'border-zinc-500 bg-zinc-800 text-white'
              : 'border-zinc-800 text-zinc-500'
          "
          @click="categoryFilter = filter"
        >
          {{ filter }}
        </button>
      </div>
    </section>

    <section aria-labelledby="tasks-list-title">
      <div class="mb-3 flex items-center justify-between">
        <h2 id="tasks-list-title" class="text-lg font-semibold">{{ selectedSemester }}</h2>
        <span class="rounded-full bg-zinc-900 px-2.5 py-1 text-xs text-zinc-400">
          {{ visibleTasks.length }} {{ visibleTasks.length === 1 ? 'tarefa' : 'tarefas' }}
        </span>
      </div>
      <ul v-if="visibleTasks.length" class="space-y-2">
        <li
          v-for="task in visibleTasks"
          :key="task.id"
          class="flex items-start gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
          :class="task.completed ? 'opacity-60' : ''"
        >
          <button
            type="button"
            :aria-label="task.completed ? `Reabrir ${task.title}` : `Concluir ${task.title}`"
            :aria-pressed="task.completed"
            class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-zinc-600 transition"
            :class="
              task.completed
                ? 'border-lime-300 bg-lime-300 text-zinc-950'
                : 'text-transparent hover:border-lime-300 hover:text-lime-300'
            "
            @click="taskStore.toggleTask(task.id)"
          >
            <Check :size="13" />
          </button>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium" :class="task.completed ? 'line-through' : ''">
              {{ task.title }}
            </p>
            <div class="mt-2 flex flex-wrap gap-2">
              <span class="rounded-full bg-zinc-800 px-2 py-1 text-xs text-zinc-300">
                {{ task.category }}
              </span>
              <span
                v-if="task.category === 'Uni' && courseLabel(task)"
                class="rounded-full bg-zinc-800 px-2 py-1 text-xs text-zinc-300"
              >
                {{ courseLabel(task) }}
              </span>
              <span
                v-if="task.dueDate"
                class="flex items-center gap-1 text-xs"
                :class="isOverdue(task) ? 'text-red-300' : 'text-zinc-500'"
              >
                <CalendarDays :size="13" />
                {{ formatDueDate(task.dueDate) }}
                <span v-if="isOverdue(task)">· Em atraso</span>
              </span>
              <span v-else class="text-xs text-zinc-600">Sem data limite</span>
            </div>
          </div>
          <button
            type="button"
            :aria-label="`Eliminar ${task.title}`"
            class="text-zinc-600 transition hover:text-red-300"
            @click="taskStore.removeTask(task.id)"
          >
            <Trash2 :size="17" />
          </button>
        </li>
      </ul>
      <p
        v-else
        class="rounded-2xl border border-dashed border-zinc-800 px-4 py-5 text-sm text-zinc-500"
      >
        Não há tarefas para estes filtros.
      </p>
    </section>
  </section>
</template>
