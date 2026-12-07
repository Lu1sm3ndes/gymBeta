import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { createId } from '../../../utils/createId'
import { createOfflineSync } from '../../../lib/offlineSync'

export interface DailyGoals {
  calories: number
  protein: number
  carbs: number
  fat: number
}

export type Semester = '1.º Semestre' | '2.º Semestre'

export interface Course {
  id: string
  name: string
  semester: Semester
  evaluationMethod: string
}

interface SettingsState {
  gymName: string
  equipmentBrand: string
  dailyGoals: DailyGoals
  currentWeight: number | null
  targetWeight: number | null
  courses: Course[]
}

const STORAGE_KEY = 'gym-macro-tracker:settings'

function createDefaultCourses(): Course[] {
  return [
    {
      id: 'course-first-semester',
      name: 'Cadeira do 1.º Semestre',
      semester: '1.º Semestre',
      evaluationMethod: 'Exame Final',
    },
    {
      id: 'course-second-semester-1',
      name: 'Cadeira 1 do 2.º Semestre',
      semester: '2.º Semestre',
      evaluationMethod: 'Exame Final',
    },
    {
      id: 'course-second-semester-2',
      name: 'Cadeira 2 do 2.º Semestre',
      semester: '2.º Semestre',
      evaluationMethod: 'Exame Final',
    },
  ]
}

function createDefaultState(): SettingsState {
  return {
    gymName: 'Sports Place · Braga',
    equipmentBrand: 'Precor',
    dailyGoals: {
      calories: 2000,
      protein: 150,
      carbs: 200,
      fat: 65,
    },
    currentWeight: null,
    targetWeight: null,
    courses: createDefaultCourses(),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isSemester(value: unknown): value is Semester {
  return value === '1.º Semestre' || value === '2.º Semestre'
}

function isCourse(value: unknown): value is Course {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    isSemester(value.semester) &&
    typeof value.evaluationMethod === 'string'
  )
}

function isWeight(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0)
}

function isDailyGoals(value: unknown): value is DailyGoals {
  if (!isRecord(value)) return false

  return ['calories', 'protein', 'carbs', 'fat'].every(
    (key) =>
      typeof value[key] === 'number' && Number.isFinite(value[key]) && (value[key] as number) >= 0,
  )
}

function loadSettings(): SettingsState {
  if (typeof window === 'undefined') return createDefaultState()

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (!stored) return createDefaultState()

    const parsed: unknown = JSON.parse(stored)
    if (!isRecord(parsed)) {
      console.error('Stored settings are invalid. Default settings will be used.')
      return createDefaultState()
    }

    const defaults = createDefaultState()
    const storedCourses = Array.isArray(parsed.courses) ? parsed.courses : null
    const hasCurrentCourseSchema =
      typeof parsed.gymName === 'string' &&
      typeof parsed.equipmentBrand === 'string' &&
      storedCourses !== null &&
      storedCourses.every((course: unknown) => isCourse(course))

    let courses = defaults.courses
    if (hasCurrentCourseSchema) {
      courses = storedCourses
    } else if (storedCourses?.length) {
      courses = storedCourses.flatMap((course: unknown, index: number) => {
        if (typeof course !== 'string' || !course.trim()) return []
        return [
          {
            id: `legacy-course-${index + 1}`,
            name: course.trim(),
            semester: index === 0 ? '1.º Semestre' : '2.º Semestre',
            evaluationMethod: 'Exame Final',
          },
        ]
      })
    }

    return {
      gymName: typeof parsed.gymName === 'string' ? parsed.gymName : defaults.gymName,
      equipmentBrand:
        typeof parsed.equipmentBrand === 'string' ? parsed.equipmentBrand : defaults.equipmentBrand,
      dailyGoals: isDailyGoals(parsed.dailyGoals) ? parsed.dailyGoals : defaults.dailyGoals,
      currentWeight: isWeight(parsed.currentWeight) ? parsed.currentWeight : defaults.currentWeight,
      targetWeight: isWeight(parsed.targetWeight) ? parsed.targetWeight : defaults.targetWeight,
      courses,
    }
  } catch (error) {
    console.error('Unable to load settings from localStorage.', error)
  }

  return createDefaultState()
}

export const useSettingsStore = defineStore('settings', () => {
  const initialState = loadSettings()
  const gymName = ref(initialState.gymName)
  const equipmentBrand = ref(initialState.equipmentBrand)
  const dailyGoals = ref<DailyGoals>(initialState.dailyGoals)
  const currentWeight = ref<number | null>(initialState.currentWeight)
  const targetWeight = ref<number | null>(initialState.targetWeight)
  const courses = ref<Course[]>(initialState.courses)
  const sync = createOfflineSync<SettingsState>({
    moduleKey: 'settings',
    storageKey: STORAGE_KEY,
    getState: () => ({
      gymName: gymName.value,
      equipmentBrand: equipmentBrand.value,
      dailyGoals: dailyGoals.value,
      currentWeight: currentWeight.value,
      targetWeight: targetWeight.value,
      courses: courses.value,
    }),
    applyCloudState(value) {
      if (
        !isRecord(value) ||
        typeof value.gymName !== 'string' ||
        typeof value.equipmentBrand !== 'string' ||
        !isDailyGoals(value.dailyGoals) ||
        !isWeight(value.currentWeight) ||
        !isWeight(value.targetWeight) ||
        !Array.isArray(value.courses)
      ) {
        return false
      }
      const remoteCourses = value.courses.map((course: unknown) =>
        isCourse(course) ? course : null,
      )
      if (remoteCourses.some((course: Course | null) => course === null)) return false

      gymName.value = value.gymName
      equipmentBrand.value = value.equipmentBrand
      dailyGoals.value = value.dailyGoals
      currentWeight.value = value.currentWeight
      targetWeight.value = value.targetWeight
      courses.value = remoteCourses.filter((course: Course | null): course is Course => course !== null)
      return true
    },
  })

  watch(
    [gymName, equipmentBrand, dailyGoals, currentWeight, targetWeight, courses],
    sync.saveLocalState,
    { deep: true, flush: 'sync' },
  )
  sync.start()

  function addCourse(name: string, semester: Semester): boolean {
    const courseName = name.trim()
    if (!courseName) return false

    courses.value.push({
      id: createId(),
      name: courseName,
      semester,
      evaluationMethod: 'Exame Final',
    })
    return true
  }

  function updateCourse(
    id: string,
    updates: Partial<Pick<Course, 'name' | 'evaluationMethod'>>,
  ): void {
    const course = courses.value.find((item) => item.id === id)
    if (!course) return

    if (updates.name !== undefined) course.name = updates.name
    if (updates.evaluationMethod !== undefined) course.evaluationMethod = updates.evaluationMethod
  }

  function removeCourse(id: string): void {
    courses.value = courses.value.filter((course) => course.id !== id)
  }

  return {
    gymName,
    equipmentBrand,
    dailyGoals,
    currentWeight,
    targetWeight,
    courses,
    addCourse,
    updateCourse,
    removeCourse,
  }
})
