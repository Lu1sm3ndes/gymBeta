import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'

export type TaskCategory = 'Uni' | 'Geral'

export interface Task {
  id: string
  title: string
  category: TaskCategory
  tags: string[]
  dueDate: string | null
  completed: boolean
}

export interface NewTask {
  title: string
  category: TaskCategory
  tags: string[]
  dueDate: string | null
}

const STORAGE_KEY = 'gym-macro-tracker:tasks'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isTask(value: unknown): value is Task {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    (value.category === 'Uni' || value.category === 'Geral') &&
    Array.isArray(value.tags) &&
    value.tags.every((tag: unknown) => typeof tag === 'string') &&
    (typeof value.dueDate === 'string' || value.dueDate === null) &&
    typeof value.completed === 'boolean'
  )
}

function loadTasks(): Task[] {
  if (typeof window === 'undefined') return []

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (!stored) return []

    const parsed: unknown = JSON.parse(stored)
    if (Array.isArray(parsed) && parsed.every(isTask)) return parsed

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

  watch(
    tasks,
    () => {
      if (typeof window === 'undefined') return

      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks.value))
      } catch (error) {
        console.error('Unable to save tasks to localStorage.', error)
      }
    },
    { deep: true },
  )

  function addTask(input: NewTask): void {
    const title = input.title.trim()
    if (!title) throw new Error('A task title is required.')

    tasks.value.push({
      id: crypto.randomUUID(),
      title,
      category: input.category,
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
