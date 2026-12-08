<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CalendarDays, Check, Pencil, Plus, Trash2, X } from 'lucide-vue-next'
import {
  getCourseGradeSummary,
  useSettingsStore,
  type Course,
  type Semester,
} from '../../settings/stores/useSettingsStore'
import { useTasksStore, type Task, type TaskCategory } from '../stores/useTasksStore'
import { filterTasks, type TaskFilter } from '../utils/filterTasks'

const taskStore = useTasksStore()
const settings = useSettingsStore()
const semesters: Semester[] = ['1.º Semestre', '2.º Semestre']
const filters: TaskFilter[] = ['Todas', 'Pendentes', 'Para hoje', 'Concluídas']
const selectedSemester = ref<Semester>('1.º Semestre')
const selectedCourseFilter = ref('all')
const taskFilter = ref<TaskFilter>('Todas')
const newCategoryOpen = ref(false)
const categoryName = ref('')
const categoryColor = ref('#a3e635')
const categoryError = ref('')
const editingCategoryId = ref<string | null>(null)
const editedCategoryName = ref('')
const editedCategoryColor = ref('#a3e635')
const quickTaskTitles = ref<Record<string, string>>({})
const editingTaskId = ref<string | null>(null)
const editedTaskTitle = ref('')
const taskError = ref('')

const currentCourses = computed(() =>
  settings.courses.filter((course) => course.semester === selectedSemester.value),
)
watch(selectedSemester, () => {
  selectedCourseFilter.value = 'all'
})
const today = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
})
const visibleCategories = computed(() =>
  [...taskStore.categories].sort((a, b) => a.sortOrder - b.sortOrder),
)
const visibleTasks = computed(() =>
  filterTasks(taskStore.tasks, {
    semester: selectedSemester.value,
    courseId: selectedCourseFilter.value,
    courses: settings.courses,
    filter: taskFilter.value,
    today: today.value,
  }),
)
const pendingCount = computed(
  () => taskStore.tasks.filter((task) => task.semester === selectedSemester.value && !task.completed).length,
)

function categoryTasks(categoryId: string): Task[] {
  return taskStore.tasks
    .filter((task) => task.categoryId === categoryId && task.semester === selectedSemester.value)
    .filter((task) => {
      if (selectedCourseFilter.value === 'all') return true
      const course = settings.courses.find((item) => item.id === selectedCourseFilter.value)
      return task.courseId === selectedCourseFilter.value || Boolean(course && task.tags.includes(course.name))
    })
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

function addTask(category: TaskCategory): void {
  taskError.value = ''
  try {
    taskStore.addTask({
      title: quickTaskTitles.value[category.id] ?? '',
      categoryId: category.id,
      category: category.name.toLocaleLowerCase('pt-PT') === 'universidade' ? 'Uni' : 'Geral',
      semester: selectedSemester.value,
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
    categoryError.value = error instanceof Error ? error.message : 'Não foi possível criar a categoria.'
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
    categoryError.value = error instanceof Error ? error.message : 'Não foi possível editar a categoria.'
  }
}

function deleteCategory(category: TaskCategory): void {
  if (!window.confirm(`Apagar "${category.name}"? As tarefas serão movidas para outra categoria.`)) return
  try {
    taskStore.removeCategory(category.id)
    categoryError.value = ''
  } catch (error) {
    categoryError.value = error instanceof Error ? error.message : 'Não foi possível apagar a categoria.'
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
  return settings.courses.find((course) => course.id === task.courseId)?.name ?? task.tags.join(', ')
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

function courseGradeSummary(course: Course): string {
  const summary = getCourseGradeSummary(course)
  const guaranteed = `${summary.guaranteed.toFixed(1)}/20 garantidos`
  if (!summary.nextAssessment) return `${guaranteed} · sem avaliações pendentes`
  if (summary.requiredOnNext === null) return `${guaranteed} · define a ponderação de ${summary.nextAssessment.name}`
  if (summary.requiredOnNext > 20) return `${guaranteed} · ${summary.nextAssessment.name}: mais de 20/20 para atingir 10`
  return `${guaranteed} · ${summary.nextAssessment.name}: ${summary.requiredOnNext.toFixed(1)}/20 para atingir 10`
}
</script>

<template>
  <section class="min-w-0 space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-sm font-medium text-zinc-500">Universidade e dia a dia</p>
        <h1 class="mt-1 text-3xl font-semibold tracking-tight">Tarefas</h1>
      </div>
      <button
        type="button"
        class="inline-flex items-center gap-2 rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950"
        @click="newCategoryOpen = !newCategoryOpen"
      >
        <Plus :size="17" /> Nova categoria
      </button>
    </header>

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
      <label class="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-400">
        Cor <input v-model="categoryColor" type="color" aria-label="Cor da categoria" class="h-8 w-10 cursor-pointer bg-transparent" />
      </label>
      <button type="submit" class="rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950">
        Criar
      </button>
    </form>

    <p v-if="categoryError" role="alert" class="text-sm text-red-300">{{ categoryError }}</p>
    <p v-if="taskError" role="alert" class="text-sm text-red-300">{{ taskError }}</p>

    <div class="grid grid-cols-2 gap-3">
      <div class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <p class="text-sm text-zinc-500">Por fazer neste semestre</p>
        <p class="mt-2 text-2xl font-semibold">{{ pendingCount }}</p>
      </div>
      <div class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <p class="text-sm text-zinc-500">Tarefas da cadeira</p>
        <p class="mt-2 text-sm font-medium">{{ currentCourses.length }} {{ currentCourses.length === 1 ? 'cadeira' : 'cadeiras' }}</p>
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
      </article>
    </section>

    <section aria-label="Filtrar tarefas" class="space-y-3">
      <p class="sr-only" role="status" aria-live="polite">
        {{ visibleTasks.length }} {{ visibleTasks.length === 1 ? 'tarefa visível' : 'tarefas visíveis' }}
      </p>
      <div class="grid grid-cols-2 gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-1.5">
        <button
          v-for="semester in semesters"
          :key="semester"
          type="button"
          :aria-pressed="selectedSemester === semester"
          class="min-h-11 rounded-xl px-3 py-2.5 text-sm font-medium"
          :class="selectedSemester === semester ? 'bg-lime-300 text-zinc-950' : 'text-zinc-400'"
          @click="selectedSemester = semester"
        >
          {{ semester }}
        </button>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="filter in filters"
          :key="filter"
          type="button"
          :aria-pressed="taskFilter === filter"
          class="min-h-11 rounded-full border px-3 py-2 text-xs font-medium"
          :class="taskFilter === filter ? 'border-lime-300 bg-lime-300 text-zinc-950' : 'border-zinc-800 bg-zinc-900 text-zinc-400'"
          @click="taskFilter = filter"
        >
          {{ filter }}
        </button>
      </div>
      <div v-if="currentCourses.length" class="flex flex-wrap gap-2">
        <button
          type="button"
          :aria-pressed="selectedCourseFilter === 'all'"
          class="min-h-11 rounded-full border px-3 py-2 text-xs"
          :class="selectedCourseFilter === 'all' ? 'border-zinc-500 bg-zinc-800 text-white' : 'border-zinc-800 text-zinc-400'"
          @click="selectedCourseFilter = 'all'"
        >
          Todas as cadeiras
        </button>
        <button
          v-for="course in currentCourses"
          :key="course.id"
          type="button"
          :aria-pressed="selectedCourseFilter === course.id"
          class="min-h-11 rounded-full border px-3 py-2 text-xs"
          :class="selectedCourseFilter === course.id ? 'border-zinc-500 bg-zinc-800 text-white' : 'border-zinc-800 text-zinc-400'"
          @click="selectedCourseFilter = course.id"
        >
          {{ course.name }}
        </button>
      </div>
    </section>

    <section aria-label="Tarefas por categoria" class="grid min-w-0 gap-4 lg:grid-cols-2">
      <article
        v-for="category in visibleCategories"
        :key="category.id"
        class="min-w-0 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900"
      >
        <div class="flex min-w-0 items-start justify-between gap-3 border-b border-zinc-800 p-4">
          <div class="flex min-w-0 items-center gap-3">
            <span class="h-3 w-3 shrink-0 rounded-full" :style="{ backgroundColor: category.color }" />
            <div v-if="editingCategoryId === category.id" class="flex min-w-0 flex-wrap items-center gap-2">
              <input v-model="editedCategoryName" maxlength="40" aria-label="Nome da categoria" class="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm" />
              <input v-model="editedCategoryColor" type="color" aria-label="Cor da categoria" class="h-8 w-10 bg-transparent" />
              <button type="button" class="text-xs text-lime-300" @click="saveCategoryEdit(category)">Guardar</button>
              <button
                type="button"
                aria-label="Cancelar edição"
                class="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-500"
                @click="editingCategoryId = null"
              >
                <X :size="16" />
              </button>
            </div>
            <h2 v-else class="truncate text-base font-semibold">{{ category.name }}</h2>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <span class="text-xs text-zinc-500">{{ pendingInCategory(category.id) }} pend. · {{ completedInCategory(category.id) }} concl.</span>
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

        <form class="flex gap-2 p-3" @submit.prevent="addTask(category)">
          <input
            v-model="quickTaskTitles[category.id]"
            type="text"
            maxlength="120"
            :aria-label="`Adicionar tarefa em ${category.name}`"
            :placeholder="`+ Adicionar tarefa em ${category.name}`"
            class="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none placeholder:text-zinc-600 focus:border-lime-300"
          />
          <button type="submit" :aria-label="`Adicionar tarefa em ${category.name}`" class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-800 text-lime-300">
            <Plus :size="18" />
          </button>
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
              :class="task.completed ? 'border-lime-300 bg-lime-300 text-zinc-950' : 'text-transparent'"
              @click="taskStore.toggleTask(task.id)"
            >
              <Check :size="13" />
            </button>
            <div class="min-w-0 flex-1 space-y-2">
              <form v-if="editingTaskId === task.id" class="flex gap-1" @submit.prevent="saveTaskTitle(task)">
                <input v-model="editedTaskTitle" maxlength="120" aria-label="Editar tarefa" class="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm" />
                <button type="submit" class="min-h-11 px-2 text-xs text-lime-300">Guardar</button>
              </form>
              <p v-else class="break-words text-sm font-medium" :class="task.completed ? 'line-through' : ''">{{ task.title }}</p>
              <p v-if="taskCourseLabel(task)" class="truncate text-xs text-zinc-500">{{ taskCourseLabel(task) }}</p>
              <div class="flex min-w-0 flex-wrap items-center gap-2">
                <label class="flex items-center gap-1 text-xs text-zinc-500">
                  <CalendarDays :size="13" />
                  <input :value="task.dueDate ?? ''" type="date" aria-label="Data limite" class="min-h-11 max-w-36 min-w-0 bg-transparent text-xs" :class="isOverdue(task) ? 'text-red-300' : 'text-zinc-400'" @change="updateTaskDate(task, $event)" />
                </label>
                <select :value="task.priority ?? ''" aria-label="Prioridade" class="min-h-11 max-w-28 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-400" @change="updateTaskPriority(task, $event)">
                  <option value="">Sem prioridade</option>
                  <option value="low">Baixa</option>
                  <option value="medium">Média</option>
                  <option value="high">Alta</option>
                </select>
                <span v-if="task.dueDate" class="text-xs text-zinc-500">
                  {{ formatDueDate(task.dueDate) }}<span v-if="isOverdue(task)" class="text-red-300"> · Atrasada</span>
                </span>
              </div>
            </div>
            <button
              v-if="editingTaskId !== task.id"
              type="button"
              :aria-label="`Editar ${task.title}`"
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-600 hover:text-white"
              @click="editingTaskId = task.id; editedTaskTitle = task.title"
            >
              <Pencil :size="15" />
            </button>
            <button type="button" :aria-label="`Eliminar ${task.title}`" class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-600 hover:text-red-300" @click="taskStore.removeTask(task.id)">
              <Trash2 :size="15" />
            </button>
          </li>
        </ul>
        <p v-else-if="categoryTasks(category.id).length" class="px-4 pb-4 text-sm text-zinc-600">
          Sem tarefas para este filtro.
        </p>
        <p v-else class="px-4 pb-4 text-sm text-zinc-600">Ainda sem tarefas nesta categoria.</p>
      </article>
      <p v-if="!visibleCategories.length" class="rounded-2xl border border-dashed border-zinc-800 p-5 text-sm text-zinc-500">
        Cria uma categoria para começar a organizar as tarefas.
      </p>
    </section>
  </section>
</template>
