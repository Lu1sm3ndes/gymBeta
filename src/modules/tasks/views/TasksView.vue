<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CalendarDays, Check, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-vue-next'
import { profileSession } from '../../../lib/auth'
import { useSettingsStore } from '../../settings/stores/useSettingsStore'
import { useTasksStore, type Task, type TaskCategory } from '../stores/useTasksStore'
import { filterTasks, filterTasksByArea, type TaskArea, type TaskFilter } from '../utils/filterTasks'

const taskStore = useTasksStore()
const settings = useSettingsStore()
const hasUniversityArea = computed(() => profileSession.value?.slug === 'luis')
const filters: TaskFilter[] = ['Todas', 'Pendentes', 'Para hoje', 'Concluídas']
const taskFilter = ref<TaskFilter>('Todas')
const activeArea = ref<TaskArea>('Geral')
const newCategoryOpen = ref(false)
const categoryName = ref('')
const categoryColor = ref('#a3e635')
const categoryError = ref('')
const editingCategoryId = ref<string | null>(null)
const editedCategoryName = ref('')
const editedCategoryColor = ref('#a3e635')
const quickTaskTitles = ref<Record<string, string>>({})
const quickTaskCourseIds = ref<Record<string, string>>({})
const quickTaskSemesters = ref<Record<string, Task['semester']>>({})
const semesters: Task['semester'][] = ['1.º Semestre', '2.º Semestre']
const editingTaskId = ref<string | null>(null)
const editedTaskTitle = ref('')
const taskError = ref('')
const aiContext = ref('')
const aiLoading = ref(false)
const aiError = ref('')
const aiNotice = ref('')
const aiSuggestions = ref<AiTaskSuggestion[]>([])
const aiRecommendations = ref<AiTaskRecommendation[]>([])

watch(hasUniversityArea, (enabled) => {
  if (!enabled) activeArea.value = 'Geral'
})

interface AiTaskSuggestion {
  title: string
  priority: 'low' | 'medium' | 'high'
  reason: string
}

interface AiTaskRecommendation {
  taskId: string
  priority: 'low' | 'medium' | 'high'
  reason: string
}

const today = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
})
const visibleCategories = computed(() =>
  [...taskStore.categories].sort((a, b) => a.sortOrder - b.sortOrder),
)
const visibleTasks = computed(() =>
  filterTasks(filterTasksByArea(taskStore.tasks, activeArea.value), {
    filter: taskFilter.value,
    today: today.value,
  }),
)
const pendingPersonalTasks = computed(() =>
  taskStore.tasks.filter((task) => task.category === 'Geral' && !task.completed),
)

function categoryTasks(categoryId: string): Task[] {
  return taskStore.tasks.filter(
    (task) => task.categoryId === categoryId && task.category === activeArea.value,
  )
}

function tasksForCategory(categoryId: string): Task[] {
  return visibleTasks.value.filter((task) => task.categoryId === categoryId)
}

function pendingInCategory(categoryId: string): number {
  return categoryTasks(categoryId).filter((task) => !task.completed).length
}

function completedInCategory(categoryId: string): number {
  return categoryTasks(categoryId).filter((task) => task.completed).length
}

function coursesForCategory(categoryId: string) {
  const semester = quickTaskSemesters.value[categoryId] ?? '1.º Semestre'
  return settings.courses.filter((course) => course.semester === semester)
}

function updateTaskSemester(categoryId: string, event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLSelectElement)) return
  const semester = input.value
  if (semester !== '1.º Semestre' && semester !== '2.º Semestre') return
  quickTaskSemesters.value[categoryId] = semester
  if (!coursesForCategory(categoryId).some((course) => course.id === quickTaskCourseIds.value[categoryId])) {
    quickTaskCourseIds.value[categoryId] = ''
  }
}

function addTask(category: TaskCategory): void {
  taskError.value = ''
  try {
    const universityTask = hasUniversityArea.value && activeArea.value === 'Uni'
    const semester = quickTaskSemesters.value[category.id] ?? '1.º Semestre'
    const selectedCourse = universityTask
      ? settings.courses.find(
          (course) =>
            course.id === quickTaskCourseIds.value[category.id] && course.semester === semester,
        )
      : undefined
    if (universityTask && !selectedCourse) {
      throw new Error('Seleciona a cadeira da tarefa universitária.')
    }
    taskStore.addTask({
      title: quickTaskTitles.value[category.id] ?? '',
      categoryId: category.id,
      category: universityTask ? 'Uni' : 'Geral',
      semester: universityTask ? semester : '1.º Semestre',
      courseId: universityTask ? (selectedCourse?.id ?? null) : null,
    })
    quickTaskTitles.value[category.id] = ''
  } catch (error) {
    taskError.value = error instanceof Error ? error.message : 'Não foi possível criar a tarefa.'
  }
}

function createCategory(): void {
  categoryError.value = ''
  try {
    taskStore.addCategory(categoryName.value, categoryColor.value)
    categoryName.value = ''
    categoryColor.value = '#a3e635'
    newCategoryOpen.value = false
  } catch (error) {
    categoryError.value =
      error instanceof Error ? error.message : 'Não foi possível criar a categoria.'
  }
}

function startCategoryEdit(category: TaskCategory): void {
  editingCategoryId.value = category.id
  editedCategoryName.value = category.name
  editedCategoryColor.value = category.color
  categoryError.value = ''
}

function saveCategoryEdit(category: TaskCategory): void {
  categoryError.value = ''
  try {
    taskStore.updateCategory(category.id, {
      name: editedCategoryName.value,
      color: editedCategoryColor.value,
    })
    editingCategoryId.value = null
  } catch (error) {
    categoryError.value =
      error instanceof Error ? error.message : 'Não foi possível editar a categoria.'
  }
}

function deleteCategory(category: TaskCategory): void {
  if (!window.confirm(`Apagar "${category.name}"? As tarefas serão movidas para outra categoria.`))
    return
  try {
    taskStore.removeCategory(category.id)
    categoryError.value = ''
  } catch (error) {
    categoryError.value =
      error instanceof Error ? error.message : 'Não foi possível apagar a categoria.'
  }
}

function saveTaskTitle(task: Task): void {
  try {
    taskStore.updateTask(task.id, { title: editedTaskTitle.value })
    editingTaskId.value = null
    taskError.value = ''
  } catch (error) {
    taskError.value = error instanceof Error ? error.message : 'Não foi possível editar a tarefa.'
  }
}

function startTaskEdit(task: Task): void {
  editingTaskId.value = task.id
  editedTaskTitle.value = task.title
}

function updateTaskDate(task: Task, event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  taskStore.updateTask(task.id, { dueDate: input.value || null })
}

function updateTaskPriority(task: Task, event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLSelectElement)) return
  const priority = input.value
  taskStore.updateTask(task.id, {
    priority: priority === 'low' || priority === 'medium' || priority === 'high' ? priority : null,
  })
}

function taskCourseLabel(task: Task): string {
  if (task.category === 'Uni') {
    const courseName = settings.courses.find((course) => course.id === task.courseId)?.name
    return [courseName, task.semester].filter(Boolean).join(' · ')
  }
  return (
    settings.courses.find((course) => course.id === task.courseId)?.name ?? task.tags.join(', ')
  )
}

function formatDueDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('pt-PT', {
    day: 'numeric',
    month: 'short',
  })
}

function isOverdue(task: Task): boolean {
  return !task.completed && Boolean(task.dueDate && task.dueDate < today.value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPriority(value: unknown): value is AiTaskSuggestion['priority'] {
  return value === 'low' || value === 'medium' || value === 'high'
}

function isAiTaskSuggestion(value: unknown): value is AiTaskSuggestion {
  return (
    isRecord(value) &&
    typeof value.title === 'string' &&
    typeof value.reason === 'string' &&
    isPriority(value.priority)
  )
}

function isAiTaskRecommendation(value: unknown): value is AiTaskRecommendation {
  return (
    isRecord(value) &&
    typeof value.taskId === 'string' &&
    typeof value.reason === 'string' &&
    isPriority(value.priority)
  )
}

async function planPersonalTasks(): Promise<void> {
  aiError.value = ''
  aiNotice.value = ''
  aiSuggestions.value = []
  aiRecommendations.value = []
  const context = aiContext.value.trim()
  if (!context) {
    aiError.value = 'Diz à IA o que queres organizar antes de pedir sugestões.'
    return
  }
  const sessionProfile = profileSession.value
  if (!sessionProfile?.accessCode) {
    aiError.value = 'Inicia sessão para usar a IA nas tarefas.'
    return
  }

  aiLoading.value = true
  try {
    const response = await fetch('/api/ai-tools', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'plan-personal-tasks',
        profileSlug: sessionProfile.slug,
        accessCode: sessionProfile.accessCode,
        context,
        existingTasks: pendingPersonalTasks.value.slice(0, 30).map((task) => ({
          id: task.id,
          title: task.title,
          dueDate: task.dueDate,
          priority: task.priority,
        })),
      }),
    })
    let result: unknown
    try {
      result = await response.json()
    } catch {
      throw new Error('O servidor devolveu uma resposta inválida. Tenta novamente.')
    }
    if (isRecord(result) && typeof result.error === 'string') throw new Error(result.error)
    if (
      !response.ok ||
      !isRecord(result) ||
      !Array.isArray(result.suggestions) ||
      result.suggestions.length !== 3 ||
      !result.suggestions.every(isAiTaskSuggestion) ||
      !Array.isArray(result.recommendations) ||
      !result.recommendations.every(isAiTaskRecommendation)
    ) {
      throw new Error('A resposta da IA não contém um plano de tarefas válido.')
    }
    aiSuggestions.value = result.suggestions
    aiRecommendations.value = result.recommendations.filter((recommendation) =>
      pendingPersonalTasks.value.some((task) => task.id === recommendation.taskId),
    )
  } catch (error) {
    aiError.value =
      error instanceof TypeError
        ? 'Sem ligação à internet. Tenta novamente quando estiveres online.'
        : error instanceof Error
          ? error.message
          : 'Não foi possível planear as tarefas.'
  } finally {
    aiLoading.value = false
  }
}

function addAiSuggestion(suggestion: AiTaskSuggestion): void {
  const personalCategory =
    taskStore.categories.find((category) => category.id.endsWith('-personal')) ??
    taskStore.categories[0]
  if (!personalCategory) {
    aiError.value = 'Cria uma categoria pessoal antes de adicionares sugestões.'
    return
  }
  try {
    taskStore.addTask({
      title: suggestion.title,
      categoryId: personalCategory.id,
      category: 'Geral',
      priority: suggestion.priority,
    })
    aiSuggestions.value = aiSuggestions.value.filter((item) => item !== suggestion)
    aiNotice.value = 'Tarefa pessoal adicionada.'
    aiError.value = ''
  } catch (error) {
    aiError.value = error instanceof Error ? error.message : 'Não foi possível adicionar a tarefa.'
  }
}

function applyAiRecommendation(recommendation: AiTaskRecommendation): void {
  try {
    taskStore.updateTask(recommendation.taskId, { priority: recommendation.priority })
    aiRecommendations.value = aiRecommendations.value.filter((item) => item !== recommendation)
    aiNotice.value = 'Prioridade atualizada.'
    aiError.value = ''
  } catch (error) {
    aiError.value = error instanceof Error ? error.message : 'Não foi possível atualizar a tarefa.'
  }
}
</script>

<template>
  <section class="min-w-0 space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-sm font-medium text-zinc-500">Organiza ao teu gosto</p>
        <h1 class="mt-1 text-3xl font-semibold tracking-tight">Tarefas</h1>
        <p class="mt-1 text-sm text-zinc-400">
          Cria as tuas categorias e usa-as para qualquer área da tua vida.
        </p>
      </div>
      <button
        type="button"
        class="inline-flex items-center gap-2 rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950"
        @click="newCategoryOpen = !newCategoryOpen"
      >
        <Plus :size="17" /> Nova categoria
      </button>
    </header>

    <section
      v-if="hasUniversityArea"
      aria-label="Área de tarefas"
      class="flex flex-wrap gap-2"
    >
      <button
        v-for="area in ([
          { key: 'Geral', label: 'Pessoal' },
          { key: 'Uni', label: 'Universidade' },
        ] as const)"
        :key="area.key"
        type="button"
        :aria-pressed="activeArea === area.key"
        class="min-h-11 rounded-full border px-4 py-2 text-sm font-medium"
        :class="
          activeArea === area.key
            ? 'border-lime-300 bg-lime-300 text-zinc-950'
            : 'border-zinc-800 bg-zinc-900 text-zinc-400'
        "
        @click="activeArea = area.key; taskFilter = 'Todas'"
      >
        {{ area.label }}
      </button>
    </section>

    <section
      aria-label="Planeamento pessoal com IA"
      class="space-y-4 rounded-2xl border border-lime-900/70 bg-zinc-900 p-4"
    >
      <div>
        <h2 class="flex items-center gap-2 text-base font-semibold">
          <Sparkles :size="17" class="text-lime-300" /> Planeamento pessoal com IA
        </h2>
        <p class="mt-1 text-sm text-zinc-400">
          Conta o que queres organizar. A IA sugere tarefas e prioridades; só adiciona ou altera
          algo quando confirmares.
        </p>
        <p class="mt-1 text-xs text-zinc-500">
          {{
            profileSession?.role === 'admin'
              ? 'As sugestões são personalizadas para ti com as notas do teu perfil admin.'
              : 'As sugestões são personalizadas para ti com as notas do teu próprio perfil.'
          }}
          O contexto, essas notas e os títulos das tarefas pessoais pendentes são enviados à IA.
        </p>
      </div>
      <form class="space-y-3" @submit.prevent="planPersonalTasks">
        <textarea
          v-model="aiContext"
          maxlength="1000"
          required
          aria-label="O que queres organizar"
          placeholder="Ex.: quero criar uma rotina de leitura e tratar de pequenas tarefas de casa"
          class="min-h-24 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none placeholder:text-zinc-600 focus:border-lime-300"
        />
        <button
          type="submit"
          :disabled="aiLoading"
          class="inline-flex min-h-11 items-center gap-2 rounded-xl bg-lime-300 px-4 py-2 text-sm font-semibold text-zinc-950 disabled:opacity-60"
        >
          <Sparkles :size="16" /> {{ aiLoading ? 'A organizar…' : 'Sugerir e organizar' }}
        </button>
      </form>
      <p v-if="aiError" role="alert" class="text-sm text-red-300">{{ aiError }}</p>
      <p v-if="aiNotice" role="status" class="text-sm text-lime-300">{{ aiNotice }}</p>
      <ul v-if="aiSuggestions.length" class="space-y-2">
        <li
          v-for="suggestion in aiSuggestions"
          :key="suggestion.title"
          class="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
        >
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium">{{ suggestion.title }}</p>
            <p class="mt-1 text-xs text-zinc-400">{{ suggestion.reason }}</p>
            <p class="mt-1 text-xs text-zinc-500">
              Prioridade: {{ suggestion.priority === 'high' ? 'Alta' : suggestion.priority === 'medium' ? 'Média' : 'Baixa' }}
            </p>
          </div>
          <button
            type="button"
            class="min-h-11 rounded-lg border border-lime-900 px-3 py-2 text-xs font-medium text-lime-300"
            @click="addAiSuggestion(suggestion)"
          >
            Adicionar
          </button>
        </li>
      </ul>
      <ul v-if="aiRecommendations.length" class="space-y-2">
        <li
          v-for="recommendation in aiRecommendations"
          :key="recommendation.taskId"
          class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
        >
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium">
              {{ taskStore.tasks.find((task) => task.id === recommendation.taskId)?.title }}
            </p>
            <p class="mt-1 text-xs text-zinc-400">{{ recommendation.reason }}</p>
          </div>
          <button
            type="button"
            class="min-h-11 rounded-lg border border-lime-900 px-3 py-2 text-xs font-medium text-lime-300"
            @click="applyAiRecommendation(recommendation)"
          >
            Aplicar prioridade
          </button>
        </li>
      </ul>
    </section>

    <form
      v-if="newCategoryOpen"
      class="grid min-w-0 gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:grid-cols-[1fr_auto_auto]"
      @submit.prevent="createCategory"
    >
      <input
        v-model="categoryName"
        type="text"
        maxlength="40"
        required
        aria-label="Nome da categoria"
        placeholder="Nome da categoria"
        class="min-w-0 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-lime-300"
      />
      <label
        class="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-400"
      >
        Cor
        <input
          v-model="categoryColor"
          type="color"
          aria-label="Cor da categoria"
          class="h-8 w-10 cursor-pointer bg-transparent"
        />
      </label>
      <button
        type="submit"
        class="rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950"
      >
        Criar
      </button>
    </form>

    <p v-if="categoryError" role="alert" class="text-sm text-red-300">{{ categoryError }}</p>
    <p v-if="taskError" role="alert" class="text-sm text-red-300">{{ taskError }}</p>

    <section aria-label="Filtrar tarefas" class="space-y-3">
      <p class="sr-only" role="status" aria-live="polite">
        {{ visibleTasks.length }}
        {{ visibleTasks.length === 1 ? 'tarefa visível' : 'tarefas visíveis' }}
      </p>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="filter in filters"
          :key="filter"
          type="button"
          :aria-pressed="taskFilter === filter"
          class="min-h-11 rounded-full border px-3 py-2 text-xs font-medium"
          :class="
            taskFilter === filter
              ? 'border-lime-300 bg-lime-300 text-zinc-950'
              : 'border-zinc-800 bg-zinc-900 text-zinc-400'
          "
          @click="taskFilter = filter"
        >
          {{ filter }}
        </button>
      </div>
    </section>

    <section aria-label="Tarefas por categoria" class="grid min-w-0 gap-4 lg:grid-cols-2">
      <article
        v-for="category in visibleCategories"
        :key="category.id"
        class="min-w-0 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900"
      >
        <div class="flex min-w-0 flex-col gap-3 border-b border-zinc-800 p-4">
          <div class="flex min-w-0 items-center gap-3">
            <span
              class="h-3 w-3 shrink-0 rounded-full"
              :style="{ backgroundColor: category.color }"
            />
            <div
              v-if="editingCategoryId === category.id"
              class="flex min-w-0 flex-1 flex-wrap items-center gap-2"
            >
              <input
                v-model="editedCategoryName"
                maxlength="40"
                aria-label="Nome da categoria"
                class="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm"
              />
              <input
                v-model="editedCategoryColor"
                type="color"
                aria-label="Cor da categoria"
                class="h-8 w-10 bg-transparent"
              />
              <button
                type="button"
                class="text-xs text-lime-300"
                @click="saveCategoryEdit(category)"
              >
                Guardar
              </button>
              <button
                type="button"
                aria-label="Cancelar edição"
                class="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-500"
                @click="editingCategoryId = null"
              >
                <X :size="16" />
              </button>
            </div>
            <h2 v-else class="min-w-0 flex-1 break-words text-base font-semibold">
              {{ category.name }}
            </h2>
          </div>
          <div class="flex shrink-0 items-center justify-end gap-2">
            <span class="text-xs text-zinc-500"
              >{{ pendingInCategory(category.id) }} pend. ·
              {{ completedInCategory(category.id) }} concl.</span
            >
            <button
              type="button"
              :aria-label="`Editar categoria ${category.name}`"
              class="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-500 hover:text-white"
              @click="startCategoryEdit(category)"
            >
              <Pencil :size="15" />
            </button>
            <button
              type="button"
              :aria-label="`Apagar categoria ${category.name}`"
              class="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-500 hover:text-red-300"
              @click="deleteCategory(category)"
            >
              <Trash2 :size="15" />
            </button>
          </div>
        </div>

        <form class="space-y-2 p-3" @submit.prevent="addTask(category)">
          <div
            v-if="hasUniversityArea && activeArea === 'Uni'"
            class="grid min-w-0 gap-2 sm:grid-cols-2"
          >
            <select
              :value="quickTaskSemesters[category.id] ?? '1.º Semestre'"
              :aria-label="`Semestre da tarefa em ${category.name}`"
              class="min-h-11 min-w-0 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300"
              @change="updateTaskSemester(category.id, $event)"
            >
              <option v-for="semester in semesters" :key="semester" :value="semester">
                {{ semester }}
              </option>
            </select>
            <select
              v-model="quickTaskCourseIds[category.id]"
              required
              :aria-label="`Cadeira da tarefa em ${category.name}`"
              class="min-h-11 min-w-0 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300"
            >
              <option value="" disabled>Seleciona uma cadeira</option>
              <option
                v-for="course in coursesForCategory(category.id)"
                :key="course.id"
                :value="course.id"
              >
                {{ course.name }}
              </option>
            </select>
          </div>
          <div class="flex min-w-0 gap-2">
            <input
              v-model="quickTaskTitles[category.id]"
              type="text"
              maxlength="120"
              :aria-label="`Adicionar tarefa em ${category.name}`"
              placeholder="+ Adicionar tarefa..."
              class="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none placeholder:text-zinc-600 focus:border-lime-300"
            />
            <button
              type="submit"
              :aria-label="`Adicionar tarefa em ${category.name}`"
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-800 text-lime-300"
            >
              <Plus :size="18" />
            </button>
          </div>
        </form>

        <ul v-if="tasksForCategory(category.id).length" class="space-y-2 px-3 pb-3">
          <li
            v-for="task in tasksForCategory(category.id)"
            :key="task.id"
            class="flex min-w-0 items-start gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
            :class="task.completed ? 'opacity-60' : ''"
          >
            <button
              type="button"
              :aria-label="task.completed ? `Reabrir ${task.title}` : `Concluir ${task.title}`"
              :aria-pressed="task.completed"
              class="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-zinc-600"
              :class="
                task.completed ? 'border-lime-300 bg-lime-300 text-zinc-950' : 'text-transparent'
              "
              @click="taskStore.toggleTask(task.id)"
            >
              <Check :size="13" />
            </button>
            <div class="min-w-0 flex-1 space-y-2">
              <form
                v-if="editingTaskId === task.id"
                class="flex gap-1"
                @submit.prevent="saveTaskTitle(task)"
              >
                <input
                  v-model="editedTaskTitle"
                  maxlength="120"
                  aria-label="Editar tarefa"
                  class="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm"
                />
                <button type="submit" class="min-h-11 px-2 text-xs text-lime-300">Guardar</button>
              </form>
              <p
                v-else
                class="break-words text-sm font-medium"
                :class="task.completed ? 'line-through' : ''"
              >
                {{ task.title }}
              </p>
              <p v-if="taskCourseLabel(task)" class="truncate text-xs text-zinc-500">
                {{ taskCourseLabel(task) }}
              </p>
              <div class="flex min-w-0 flex-wrap items-center gap-2">
                <label class="flex items-center gap-1 text-xs text-zinc-500">
                  <CalendarDays :size="13" />
                  <input
                    :value="task.dueDate ?? ''"
                    type="date"
                    aria-label="Data limite"
                    class="min-h-11 max-w-36 min-w-0 bg-transparent text-xs"
                    :class="isOverdue(task) ? 'text-red-300' : 'text-zinc-400'"
                    @change="updateTaskDate(task, $event)"
                  />
                </label>
                <select
                  :value="task.priority ?? ''"
                  aria-label="Prioridade"
                  class="min-h-11 max-w-28 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-400"
                  @change="updateTaskPriority(task, $event)"
                >
                  <option value="">Sem prioridade</option>
                  <option value="low">Baixa</option>
                  <option value="medium">Média</option>
                  <option value="high">Alta</option>
                </select>
                <span v-if="task.dueDate" class="text-xs text-zinc-500">
                  {{ formatDueDate(task.dueDate)
                  }}<span v-if="isOverdue(task)" class="text-red-300"> · Atrasada</span>
                </span>
              </div>
            </div>
            <button
              v-if="editingTaskId !== task.id"
              type="button"
              :aria-label="`Editar ${task.title}`"
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-600 hover:text-white"
              @click="startTaskEdit(task)"
            >
              <Pencil :size="15" />
            </button>
            <button
              type="button"
              :aria-label="`Eliminar ${task.title}`"
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-600 hover:text-red-300"
              @click="taskStore.removeTask(task.id)"
            >
              <Trash2 :size="15" />
            </button>
          </li>
        </ul>
        <p v-else-if="categoryTasks(category.id).length" class="px-4 pb-4 text-sm text-zinc-600">
          Sem tarefas para este filtro.
        </p>
        <p v-else class="px-4 pb-4 text-sm text-zinc-600">Ainda sem tarefas nesta categoria.</p>
      </article>
      <p
        v-if="!visibleCategories.length"
        class="rounded-2xl border border-dashed border-zinc-800 p-5 text-sm text-zinc-500"
      >
        Cria uma categoria para começar a organizar as tarefas.
      </p>
    </section>
  </section>
</template>
