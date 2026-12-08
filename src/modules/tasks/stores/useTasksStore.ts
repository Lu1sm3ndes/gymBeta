import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { Semester } from '../../settings/stores/useSettingsStore'
import { createId } from '../../../utils/createId'
import { createOfflineSync } from '../../../lib/offlineSync'
import { getProfileStorageKey } from '../../../lib/profileData'
import { currentProfileSlug } from '../../../lib/auth'
import { supabase } from '../../../lib/supabase'

export type TaskKind = 'Uni' | 'Geral'
export type TaskPriority = 'low' | 'medium' | 'high'

export interface TaskCategory {
  id: string
  profileSlug: string
  name: string
  color: string
  sortOrder: number
  createdAt: string
}

export interface Task {
  id: string
  profileSlug: string
  categoryId: string
  title: string
  category: TaskKind
  semester: Semester
  courseId: string | null
  tags: string[]
  dueDate: string | null
  priority: TaskPriority | null
  completed: boolean
}

export interface NewTask {
  title: string
  categoryId: string
  category?: TaskKind
  semester?: Semester
  courseId?: string | null
  tags?: string[]
  dueDate?: string | null
  priority?: TaskPriority | null
}

interface TasksState {
  categories: TaskCategory[]
  tasks: Task[]
}

export const STORAGE_KEY = 'gym-macro-tracker:tasks'
const STRUCTURED_SYNC_STORAGE_KEY = `${STORAGE_KEY}:structured-sync`
const DEFAULT_CATEGORIES = [
  { key: 'university', name: 'Universidade', color: '#a3e635' },
  { key: 'sport', name: 'Desporto', color: '#38bdf8' },
  { key: 'professional', name: 'Profissional', color: '#c084fc' },
  { key: 'personal', name: 'Hobbies / Pessoal', color: '#fb923c' },
] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function createDefaultCategories(profileSlug: string | null): TaskCategory[] {
  if (!profileSlug) return []
  const createdAt = new Date(0).toISOString()
  return DEFAULT_CATEGORIES.map((category, sortOrder) => ({
    id: `task-category-${profileSlug}-${category.key}`,
    profileSlug,
    name: category.name,
    color: category.color,
    sortOrder,
    createdAt,
  }))
}

function normalizeCategory(value: unknown, profileSlug: string): TaskCategory | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    typeof value.color !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(value.color) ||
    (typeof value.sortOrder !== 'number' && typeof value.sort_order !== 'number')
  ) {
    return null
  }
  const sortOrder = value.sortOrder ?? value.sort_order
  if (typeof sortOrder !== 'number' || !Number.isInteger(sortOrder) || sortOrder < 0) return null
  return {
    id: value.id,
    profileSlug,
    name: value.name.trim().slice(0, 40),
    color: value.color,
    sortOrder,
    createdAt: typeof value.createdAt === 'string'
      ? value.createdAt
      : typeof value.created_at === 'string'
        ? value.created_at
        : new Date(0).toISOString(),
  }
}

function normalizeTask(
  value: unknown,
  profileSlug: string,
  firstCategoryId: string | undefined,
): Task | null {
  if (!isRecord(value)) return null
  const { id, title, completed } = value
  const tags = value.tags
  const categoryId = value.categoryId ?? value.category_id ?? firstCategoryId
  const dueDate = value.dueDate ?? value.due_date
  if (
    typeof id !== 'string' ||
    typeof title !== 'string' ||
    !title.trim() ||
    typeof categoryId !== 'string' ||
    !Array.isArray(tags) ||
    !tags.every((tag: unknown): tag is string => typeof tag === 'string') ||
    (typeof dueDate !== 'string' && dueDate !== null && dueDate !== undefined) ||
    typeof completed !== 'boolean'
  ) {
    return null
  }
  const normalizedDueDate =
    typeof dueDate === 'string'
      ? dueDate
      : typeof value.due_date === 'string'
        ? value.due_date
        : null
  const priority = value.priority
  if (priority !== null && priority !== undefined && !['low', 'medium', 'high'].includes(String(priority))) {
    return null
  }

  return {
    id,
    profileSlug,
    categoryId,
    title: title.trim(),
    category: value.category === 'Uni' ? 'Uni' : 'Geral',
    semester:
      value.semester === '1.º Semestre' || value.semester === '2.º Semestre'
        ? value.semester
        : '1.º Semestre',
    courseId: typeof value.courseId === 'string' ? value.courseId : null,
    tags,
    dueDate: normalizedDueDate?.trim() ? normalizedDueDate : null,
    priority: (priority as TaskPriority | null | undefined) ?? null,
    completed,
  }
}

function normalizeTasksState(value: unknown, profileSlug: string | null): TasksState | null {
  if (!profileSlug) return { categories: [], tasks: [] }

  const defaults = createDefaultCategories(profileSlug)
  const isLegacyArray = Array.isArray(value)
  if (!isLegacyArray && (!isRecord(value) || !Array.isArray(value.tasks))) return null
  const sourceCategories =
    !isLegacyArray && isRecord(value) && Array.isArray(value.categories)
      ? value.categories
      : defaults
  const categories = sourceCategories.map((category) => normalizeCategory(category, profileSlug))
  if (categories.some((category) => category === null)) return null
  const normalizedCategories = (categories as TaskCategory[]).sort(
    (a, b) => a.sortOrder - b.sortOrder,
  )
  const finalCategories = normalizedCategories.length ? normalizedCategories : defaults
  const tasks = (isLegacyArray ? value : (value as { tasks: unknown[] }).tasks).map((task) =>
    normalizeTask(task, profileSlug, finalCategories[0]?.id),
  )
  if (
    tasks.some((task) => task === null || !finalCategories.some((category) => category.id === task.categoryId))
  ) {
    return null
  }
  return { categories: finalCategories, tasks: tasks as Task[] }
}

export function isValidTasksState(value: unknown): boolean {
  return Boolean(currentProfileSlug.value) && normalizeTasksState(value, currentProfileSlug.value) !== null
}

function loadTasksState(): TasksState {
  if (typeof window === 'undefined') {
    return { categories: createDefaultCategories(currentProfileSlug.value), tasks: [] }
  }
  try {
    const storageKey = getProfileStorageKey(STORAGE_KEY)
    if (!storageKey) return { categories: [], tasks: [] }
    const stored = window.localStorage.getItem(storageKey)
    if (!stored) {
      return { categories: createDefaultCategories(currentProfileSlug.value), tasks: [] }
    }
    const normalized = normalizeTasksState(JSON.parse(stored) as unknown, currentProfileSlug.value)
    if (normalized) return normalized
    console.error('Stored tasks are invalid. An empty task list will be used.')
  } catch (error) {
    console.error('Unable to load tasks from localStorage.', error)
  }
  return { categories: createDefaultCategories(currentProfileSlug.value), tasks: [] }
}

export const useTasksStore = defineStore('tasks', () => {
  const initialState = loadTasksState()
  const categories = ref<TaskCategory[]>(initialState.categories)
  const tasks = ref<Task[]>(initialState.tasks)
  let lastStructuredSyncSnapshot: string | null = null
  const universityTasks = computed(() =>
    tasks.value.filter(
      (task) => task.category === 'Uni' || task.categoryId.endsWith('-university'),
    ),
  )
  const generalTasks = computed(() =>
    tasks.value.filter(
      (task) => task.category !== 'Uni' && !task.categoryId.endsWith('-university'),
    ),
  )
  const sync = createOfflineSync<TasksState>({
    moduleKey: 'tasks',
    storageKey: STORAGE_KEY,
    loadState: loadTasksState,
    getState: () => ({ categories: categories.value, tasks: tasks.value }),
    applyCloudState(value) {
      const state = normalizeTasksState(value, currentProfileSlug.value)
      if (!state) return false
      categories.value = state.categories
      tasks.value = state.tasks
      return true
    },
    async afterCloudSave(value, profileSlug) {
      const state = normalizeTasksState(value, profileSlug)
      if (!state || !supabase) throw new Error('Os dados das tarefas não são válidos para sincronizar.')
      const snapshot = JSON.stringify({ profileSlug, state })
      const markerKey = getProfileStorageKey(STRUCTURED_SYNC_STORAGE_KEY, profileSlug)
      let savedSnapshot = lastStructuredSyncSnapshot
      if (markerKey) {
        try {
          savedSnapshot = window.localStorage.getItem(markerKey)
          lastStructuredSyncSnapshot = savedSnapshot
        } catch (error) {
          console.error('Unable to read the structured task sync marker.', error)
        }
      }
      if (savedSnapshot === snapshot) return

      const { error } = await supabase.rpc('sync_profile_tasks', {
        p_profile_slug: profileSlug,
        p_categories: state.categories.map((category) => ({
          id: category.id,
          name: category.name,
          color: category.color,
          sort_order: category.sortOrder,
          created_at: category.createdAt,
        })),
        p_tasks: state.tasks.map((task) => ({
          id: task.id,
          category_id: task.categoryId,
          title: task.title,
          category: task.category,
          semester: task.semester,
          course_id: task.courseId,
          tags: task.tags,
          due_date: task.dueDate,
          priority: task.priority,
          completed: task.completed,
        })),
      })
      if (error) throw error
      lastStructuredSyncSnapshot = snapshot
      if (markerKey) {
        try {
          window.localStorage.setItem(markerKey, snapshot)
        } catch (error) {
          console.error('Unable to save the structured task sync marker.', error)
        }
      }
    },
  })

  watch([categories, tasks], sync.saveLocalState, { deep: true, flush: 'sync' })
  sync.start()

  function addCategory(name: string, color: string): TaskCategory {
    const categoryName = name.trim()
    if (!categoryName || categoryName.length > 40) throw new Error('O nome da categoria é obrigatório (até 40 caracteres).')
    if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Escolhe uma cor válida.')
    if (categories.value.some((category) => category.name.toLocaleLowerCase('pt-PT') === categoryName.toLocaleLowerCase('pt-PT'))) {
      throw new Error('Já existe uma categoria com esse nome.')
    }
    const category: TaskCategory = {
      id: createId(),
      profileSlug: currentProfileSlug.value ?? '',
      name: categoryName,
      color,
      sortOrder: categories.value.length,
      createdAt: new Date().toISOString(),
    }
    categories.value.push(category)
    return category
  }

  function updateCategory(id: string, updates: Partial<Pick<TaskCategory, 'name' | 'color'>>): void {
    const category = categories.value.find((item) => item.id === id)
    if (!category) throw new Error('A categoria selecionada já não existe.')
    if (updates.name !== undefined) {
      const name = updates.name.trim()
      if (!name || name.length > 40) throw new Error('O nome da categoria é obrigatório (até 40 caracteres).')
      if (categories.value.some((item) => item.id !== id && item.name.toLocaleLowerCase('pt-PT') === name.toLocaleLowerCase('pt-PT'))) {
        throw new Error('Já existe uma categoria com esse nome.')
      }
      category.name = name
    }
    if (updates.color !== undefined) {
      if (!/^#[0-9a-f]{6}$/i.test(updates.color)) throw new Error('Escolhe uma cor válida.')
      category.color = updates.color
    }
  }

  function removeCategory(id: string): void {
    const category = categories.value.find((item) => item.id === id)
    if (!category) throw new Error('A categoria selecionada já não existe.')
    const remaining = categories.value.filter((item) => item.id !== id).sort((a, b) => a.sortOrder - b.sortOrder)
    if (!remaining.length) throw new Error('Mantém pelo menos uma categoria.')
    const fallback = remaining[0]
    if (!fallback) return
    for (const task of tasks.value) {
      if (task.categoryId === id) task.categoryId = fallback.id
    }
    categories.value = remaining.map((item, sortOrder) => ({ ...item, sortOrder }))
  }

  function addTask(input: NewTask): void {
    const title = input.title.trim()
    if (!title) throw new Error('A task title is required.')
    if (!categories.value.some((category) => category.id === input.categoryId)) {
      throw new Error('A categoria selecionada já não existe.')
    }
    tasks.value.push({
      id: createId(),
      profileSlug: currentProfileSlug.value ?? '',
      title,
      categoryId: input.categoryId,
      category: input.category ?? 'Geral',
      semester: input.semester ?? '1.º Semestre',
      courseId: input.category === 'Uni' ? (input.courseId ?? null) : null,
      tags: [...new Set((input.tags ?? []).map((tag) => tag.trim()).filter(Boolean))],
      dueDate: input.dueDate || null,
      priority: input.priority ?? null,
      completed: false,
    })
  }

  function updateTask(id: string, updates: Partial<Pick<Task, 'title' | 'dueDate' | 'priority'>>): void {
    const task = tasks.value.find((item) => item.id === id)
    if (!task) throw new Error('A tarefa selecionada já não existe.')
    if (updates.title !== undefined) {
      const title = updates.title.trim()
      if (!title || title.length > 120) throw new Error('O título da tarefa é obrigatório (até 120 caracteres).')
      task.title = title
    }
    if (updates.dueDate !== undefined) task.dueDate = updates.dueDate || null
    if (updates.priority !== undefined) task.priority = updates.priority
  }

  function toggleTask(id: string): void {
    const task = tasks.value.find((item) => item.id === id)
    if (task) task.completed = !task.completed
  }

  function removeTask(id: string): void {
    tasks.value = tasks.value.filter((task) => task.id !== id)
  }

  function exportState(): TasksState {
    return { categories: categories.value, tasks: tasks.value }
  }

  return {
    tasks,
    categories,
    universityTasks,
    generalTasks,
    addCategory,
    updateCategory,
    removeCategory,
    addTask,
    updateTask,
    toggleTask,
    removeTask,
    exportState,
  }
})
