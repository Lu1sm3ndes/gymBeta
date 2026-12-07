import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { Semester } from '../../settings/stores/useSettingsStore'
import { createId } from '../../../utils/createId'
import { createOfflineSync } from '../../../lib/offlineSync'
import { getProfileStorageKey } from '../../../lib/profileData'

export type TaskCategory = 'Uni' | 'Geral'

export interface Task {
  id: string
  title: string
  category: TaskCategory
  semester: Semester
  courseId: string | null
  tags: string[]
  dueDate: string | null
  completed: boolean
}

export interface NewTask {
  title: string
  category: TaskCategory
  semester: Semester
  courseId: string | null
  tags: string[]
  dueDate: string | null
}

export const STORAGE_KEY = 'gym-macro-tracker:tasks'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function normalizeTask(value: unknown): Task | null {
  if (!isRecord(value)) return null

  const { id, title, category, dueDate, completed } = value
  const tags = value.tags
  if (
    typeof id !== 'string' ||
    typeof title !== 'string' ||
    (category !== 'Uni' && category !== 'Geral') ||
    !Array.isArray(tags) ||
    !tags.every((tag: unknown): tag is string => typeof tag === 'string') ||
    (typeof dueDate !== 'string' && dueDate !== null) ||
    typeof completed !== 'boolean'
  ) {
    return null
  }

  return {
    id,
    title,
    category,
    semester:
      value.semester === '1.º Semestre' || value.semester === '2.º Semestre'
        ? value.semester
        : '1.º Semestre',
    courseId: typeof value.courseId === 'string' ? value.courseId : null,
    tags,
    dueDate,
    completed,
  }
}

export function isValidTasksState(value: unknown): boolean {
  return Array.isArray(value) && value.every((task) => normalizeTask(task) !== null)
}

function loadTasks(): Task[] {
  if (typeof window === 'undefined') return []

  try {
    const storageKey = getProfileStorageKey(STORAGE_KEY)
    if (!storageKey) return []
    const stored = window.localStorage.getItem(storageKey)
    if (!stored) return []

    const parsed: unknown = JSON.parse(stored)
    if (Array.isArray(parsed) && parsed.every((task) => normalizeTask(task) !== null)) {
      return parsed.flatMap((task) => {
        const normalized = normalizeTask(task)
        return normalized ? [normalized] : []
      })
    }

    console.error('Stored tasks are invalid. An empty task list will be used.')
  } catch (error) {
    console.error('Unable to load tasks from localStorage.', error)
  }

  return []
}

export const useTasksStore = defineStore('tasks', () => {
  const tasks = ref<Task[]>(loadTasks())
  const universityTasks = computed(() => tasks.value.filter((task) => task.category === 'Uni'))
  const generalTasks = computed(() => tasks.value.filter((task) => task.category === 'Geral'))
  const sync = createOfflineSync<Task[]>({
    moduleKey: 'tasks',
    storageKey: STORAGE_KEY,
    loadState: loadTasks,
    getState: () => tasks.value,
    applyCloudState(value) {
      if (!Array.isArray(value)) return false
      const remoteTasks = value.map(normalizeTask)
      if (remoteTasks.some((task) => task === null)) return false
      tasks.value = remoteTasks.filter((task): task is Task => task !== null)
      return true
    },
  })

  watch(
    tasks,
    sync.saveLocalState,
    { deep: true, flush: 'sync' },
  )
  sync.start()

  function addTask(input: NewTask): void {
    const title = input.title.trim()
    if (!title) throw new Error('A task title is required.')

    tasks.value.push({
      id: createId(),
      title,
      category: input.category,
      semester: input.semester,
      courseId: input.category === 'Uni' ? input.courseId : null,
      tags: [...new Set(input.tags.map((tag) => tag.trim()).filter(Boolean))],
      dueDate: input.dueDate || null,
      completed: false,
    })
  }

  function toggleTask(id: string): void {
    const task = tasks.value.find((item) => item.id === id)
    if (task) task.completed = !task.completed
  }

  function removeTask(id: string): void {
    tasks.value = tasks.value.filter((task) => task.id !== id)
  }

  return { tasks, universityTasks, generalTasks, addTask, toggleTask, removeTask }
})
