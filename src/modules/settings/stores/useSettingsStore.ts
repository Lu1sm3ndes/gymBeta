import { ref, watch } from 'vue'
import { defineStore } from 'pinia'

export interface DailyGoals {
  calories: number
  protein: number
  carbs: number
  fat: number
}

interface SettingsState {
  dailyGoals: DailyGoals
  currentWeight: number | null
  targetWeight: number | null
  courses: string[]
}

const STORAGE_KEY = 'gym-macro-tracker:settings'
function createDefaultState(): SettingsState {
  return {
    dailyGoals: {
      calories: 2000,
      protein: 150,
      carbs: 200,
      fat: 65,
    },
    currentWeight: null,
    targetWeight: null,
    courses: [],
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isWeight(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0)
}

function isSettingsState(value: unknown): value is SettingsState {
  if (!isRecord(value) || !isRecord(value.dailyGoals)) return false

  const goals = value.dailyGoals
  return (
    typeof goals.calories === 'number' &&
    Number.isFinite(goals.calories) &&
    goals.calories >= 0 &&
    typeof goals.protein === 'number' &&
    Number.isFinite(goals.protein) &&
    goals.protein >= 0 &&
    typeof goals.carbs === 'number' &&
    Number.isFinite(goals.carbs) &&
    goals.carbs >= 0 &&
    typeof goals.fat === 'number' &&
    Number.isFinite(goals.fat) &&
    goals.fat >= 0 &&
    isWeight(value.currentWeight) &&
    isWeight(value.targetWeight) &&
    Array.isArray(value.courses) &&
    value.courses.every((course: unknown) => typeof course === 'string')
  )
}

function loadSettings(): SettingsState {
  if (typeof window === 'undefined') return createDefaultState()

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (!stored) return createDefaultState()

    const parsed: unknown = JSON.parse(stored)
    if (isSettingsState(parsed)) return parsed

    console.error('Stored settings are invalid. Default settings will be used.')
  } catch (error) {
    console.error('Unable to load settings from localStorage.', error)
  }

  return createDefaultState()
}

export const useSettingsStore = defineStore('settings', () => {
  const initialState = loadSettings()
  const dailyGoals = ref<DailyGoals>(initialState.dailyGoals)
  const currentWeight = ref<number | null>(initialState.currentWeight)
  const targetWeight = ref<number | null>(initialState.targetWeight)
  const courses = ref<string[]>(initialState.courses)

  watch(
    [dailyGoals, currentWeight, targetWeight, courses],
    () => {
      if (typeof window === 'undefined') return

      try {
        const state: SettingsState = {
          dailyGoals: dailyGoals.value,
          currentWeight: currentWeight.value,
          targetWeight: targetWeight.value,
          courses: courses.value,
        }
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
      } catch (error) {
        console.error('Unable to save settings to localStorage.', error)
      }
    },
    { deep: true },
  )

  function addCourse(name: string): boolean {
    const course = name.trim()
    if (
      !course ||
      courses.value.some((existing) => existing.toLocaleLowerCase() === course.toLocaleLowerCase())
    ) {
      return false
    }

    courses.value.push(course)
    return true
  }

  function removeCourse(name: string): void {
    courses.value = courses.value.filter((course) => course !== name)
  }

  return { dailyGoals, currentWeight, targetWeight, courses, addCourse, removeCourse }
})
