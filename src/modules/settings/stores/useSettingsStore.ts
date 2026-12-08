import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { createId } from '../../../utils/createId'
import { createOfflineSync } from '../../../lib/offlineSync'
import { getProfileStorageKey } from '../../../lib/profileData'
import { profileSession } from '../../../lib/auth'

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
  assessments: CourseAssessment[]
}

export interface CourseAssessment {
  id: string
  name: string
  weight: number
  grade: number | null
}

interface SettingsState {
  gymName: string
  equipmentBrand: string
  equipment: string[]
  gymConfigured: boolean
  dailyGoals: DailyGoals
  currentWeight: number | null
  targetWeight: number | null
  coachNotes: string
  courses: Course[]
}

export const STORAGE_KEY = 'gym-macro-tracker:settings'

function createDefaultCourses(): Course[] {
  return [
    {
      id: 'course-first-semester',
      name: 'Cadeira do 1.º Semestre',
      semester: '1.º Semestre',
      evaluationMethod: 'Exame Final',
      assessments: [],
    },
    {
      id: 'course-second-semester-1',
      name: 'Cadeira 1 do 2.º Semestre',
      semester: '2.º Semestre',
      evaluationMethod: 'Exame Final',
      assessments: [],
    },
    {
      id: 'course-second-semester-2',
      name: 'Cadeira 2 do 2.º Semestre',
      semester: '2.º Semestre',
      evaluationMethod: 'Exame Final',
      assessments: [],
    },
  ]
}

function createDefaultState(): SettingsState {
  const profile = profileSession.value
  const isLegacyProfile = profileSession.value?.slug === 'luis'
  return {
    gymName: isLegacyProfile ? 'Sports Place · Braga' : '',
    equipmentBrand: isLegacyProfile ? 'Precor' : '',
    equipment: [],
    gymConfigured: isLegacyProfile,
    dailyGoals: profile?.dailyGoals ?? {
      calories: 2000,
      protein: 150,
      carbs: 200,
      fat: 65,
    },
    currentWeight: null,
    targetWeight: null,
    coachNotes: profile?.notes ?? '',
    courses: createDefaultCourses(),
  }
}

function inferGymConfigured(gymName: string): boolean {
  return (
    profileSession.value?.slug === 'luis' ||
    (gymName.trim().length > 0 && gymName.trim() !== 'Sports Place · Braga')
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isSemester(value: unknown): value is Semester {
  return value === '1.º Semestre' || value === '2.º Semestre'
}

function normalizeCourse(value: unknown): Course | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    !isSemester(value.semester) ||
    typeof value.evaluationMethod !== 'string'
  ) {
    return null
  }
  const rawAssessments = value.assessments ?? []
  if (!Array.isArray(rawAssessments)) return null
  const assessments = rawAssessments.map((assessment) => normalizeAssessment(assessment))
  if (
    assessments.some((assessment) => assessment === null) ||
    assessments.reduce((sum, assessment) => sum + (assessment?.weight ?? 0), 0) > 100
  ) {
    return null
  }
  return {
    id: value.id,
    name: value.name,
    semester: value.semester,
    evaluationMethod: value.evaluationMethod,
    assessments: assessments.filter(
      (assessment): assessment is CourseAssessment => assessment !== null,
    ),
  }
}

function normalizeAssessment(value: unknown): CourseAssessment | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    (typeof value.weight !== 'number' ||
      !Number.isFinite(value.weight) ||
      value.weight < 0 ||
      value.weight > 100) ||
    (value.grade !== null &&
      (typeof value.grade !== 'number' ||
        !Number.isFinite(value.grade) ||
        value.grade < 0 ||
        value.grade > 20))
  ) {
    return null
  }
  return {
    id: value.id,
    name: value.name,
    weight: value.weight,
    grade: value.grade,
  }
}

export function getCourseGradeSummary(course: Course): {
  guaranteed: number
  nextAssessment: CourseAssessment | null
  requiredOnNext: number | null
} {
  const guaranteed = course.assessments.reduce(
    (total, assessment) =>
      total + (assessment.grade === null ? 0 : (assessment.grade * assessment.weight) / 100),
    0,
  )
  const nextAssessment =
    course.assessments.find((assessment) => assessment.grade === null) ?? null
  const requiredOnNext =
    nextAssessment === null || nextAssessment.weight === 0
      ? null
      : Math.max(0, ((10 - guaranteed) * 100) / nextAssessment.weight)
  return { guaranteed, nextAssessment, requiredOnNext }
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

export function isValidSettingsState(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.gymName === 'string' &&
    typeof value.equipmentBrand === 'string' &&
    (value.equipment === undefined ||
      (Array.isArray(value.equipment) &&
        value.equipment.every((item) => typeof item === 'string' && item.length <= 80))) &&
    (value.gymConfigured === undefined || typeof value.gymConfigured === 'boolean') &&
    isDailyGoals(value.dailyGoals) &&
    isWeight(value.currentWeight) &&
    isWeight(value.targetWeight) &&
    (value.coachNotes === undefined ||
      (typeof value.coachNotes === 'string' && value.coachNotes.length <= 1000)) &&
    Array.isArray(value.courses) &&
    value.courses.every((course) => normalizeCourse(course) !== null)
  )
}

function loadSettings(): SettingsState {
  if (typeof window === 'undefined') return createDefaultState()

  try {
    const storageKey = getProfileStorageKey(STORAGE_KEY)
    if (!storageKey) return createDefaultState()
    const stored = window.localStorage.getItem(storageKey)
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
      storedCourses.every((course: unknown) => normalizeCourse(course) !== null)

    let courses = defaults.courses
    if (hasCurrentCourseSchema) {
      courses = storedCourses.flatMap((course: unknown) => {
        const normalized = normalizeCourse(course)
        return normalized ? [normalized] : []
      })
    } else if (storedCourses?.length) {
      courses = storedCourses.flatMap((course: unknown, index: number) => {
        if (typeof course !== 'string' || !course.trim()) return []
        return [
          {
            id: `legacy-course-${index + 1}`,
            name: course.trim(),
            semester: index === 0 ? '1.º Semestre' : '2.º Semestre',
            evaluationMethod: 'Exame Final',
            assessments: [],
          },
        ]
      })
    }

    return {
      gymName: typeof parsed.gymName === 'string' ? parsed.gymName : defaults.gymName,
      equipmentBrand:
        typeof parsed.equipmentBrand === 'string' ? parsed.equipmentBrand : defaults.equipmentBrand,
      equipment: Array.isArray(parsed.equipment)
        ? [...new Set(parsed.equipment.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean))]
        : [],
      gymConfigured:
        typeof parsed.gymConfigured === 'boolean'
          ? parsed.gymConfigured
          : inferGymConfigured(typeof parsed.gymName === 'string' ? parsed.gymName : ''),
      dailyGoals: isDailyGoals(parsed.dailyGoals) ? parsed.dailyGoals : defaults.dailyGoals,
      currentWeight: isWeight(parsed.currentWeight) ? parsed.currentWeight : defaults.currentWeight,
      targetWeight: isWeight(parsed.targetWeight) ? parsed.targetWeight : defaults.targetWeight,
      coachNotes:
        typeof parsed.coachNotes === 'string' && parsed.coachNotes.length <= 1000
          ? parsed.coachNotes
          : defaults.coachNotes,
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
  const equipment = ref<string[]>(initialState.equipment)
  const gymConfigured = ref(initialState.gymConfigured)
  const dailyGoals = ref<DailyGoals>(initialState.dailyGoals)
  const currentWeight = ref<number | null>(initialState.currentWeight)
  const targetWeight = ref<number | null>(initialState.targetWeight)
  const coachNotes = ref(initialState.coachNotes)
  const courses = ref<Course[]>(initialState.courses)
  const sync = createOfflineSync<SettingsState>({
    moduleKey: 'settings',
    storageKey: STORAGE_KEY,
    loadState: loadSettings,
    getState: () => ({
      gymName: gymName.value,
      equipmentBrand: equipmentBrand.value,
      equipment: equipment.value,
      gymConfigured: gymConfigured.value,
      dailyGoals: dailyGoals.value,
      currentWeight: currentWeight.value,
      targetWeight: targetWeight.value,
      coachNotes: coachNotes.value,
      courses: courses.value,
    }),
    applyCloudState(value) {
      if (
        !isRecord(value) ||
        typeof value.gymName !== 'string' ||
        typeof value.equipmentBrand !== 'string' ||
        (value.equipment !== undefined &&
          (!Array.isArray(value.equipment) ||
            !value.equipment.every((item: unknown) => typeof item === 'string' && item.length <= 80))) ||
        (value.gymConfigured !== undefined && typeof value.gymConfigured !== 'boolean') ||
        !isDailyGoals(value.dailyGoals) ||
        !isWeight(value.currentWeight) ||
        !isWeight(value.targetWeight) ||
        (value.coachNotes !== undefined &&
          (typeof value.coachNotes !== 'string' || value.coachNotes.length > 1000)) ||
        !Array.isArray(value.courses)
      ) {
        return false
      }
      const remoteCourses = value.courses.map(normalizeCourse)
      if (remoteCourses.some((course: Course | null) => course === null)) return false

      gymName.value = value.gymName
      equipmentBrand.value = value.equipmentBrand
      equipment.value = Array.isArray(value.equipment)
        ? [...new Set(value.equipment.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean))]
        : []
      gymConfigured.value =
        typeof value.gymConfigured === 'boolean'
          ? value.gymConfigured
          : inferGymConfigured(value.gymName)
      dailyGoals.value = value.dailyGoals
      currentWeight.value = value.currentWeight
      targetWeight.value = value.targetWeight
      coachNotes.value = typeof value.coachNotes === 'string' ? value.coachNotes : ''
      courses.value = remoteCourses.filter((course: Course | null): course is Course => course !== null)
      return true
    },
  })

  watch(
    [gymName, equipmentBrand, equipment, gymConfigured, dailyGoals, currentWeight, targetWeight, coachNotes, courses],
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
      assessments: [],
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

  function addAssessment(courseId: string): void {
    const course = courses.value.find((item) => item.id === courseId)
    if (!course) throw new Error('A cadeira selecionada já não existe.')
    course.assessments.push({
      id: createId(),
      name: `Elemento ${course.assessments.length + 1}`,
      weight: 0,
      grade: null,
    })
  }

  function updateAssessment(
    courseId: string,
    assessmentId: string,
    updates: Partial<Pick<CourseAssessment, 'name' | 'weight' | 'grade'>>,
  ): void {
    const course = courses.value.find((item) => item.id === courseId)
    const assessment = course?.assessments.find((item) => item.id === assessmentId)
    if (!course || !assessment) throw new Error('O elemento de avaliação já não existe.')

    if (updates.name !== undefined) assessment.name = updates.name
    if (updates.weight !== undefined) {
      if (!Number.isFinite(updates.weight) || updates.weight < 0 || updates.weight > 100) {
        throw new Error('A ponderação tem de estar entre 0 e 100%.')
      }
      const otherWeights = course.assessments
        .filter((item) => item.id !== assessmentId)
        .reduce((sum, item) => sum + item.weight, 0)
      if (otherWeights + updates.weight > 100) {
        throw new Error('A soma das ponderações não pode ultrapassar 100%.')
      }
      assessment.weight = updates.weight
    }
    if (updates.grade !== undefined) {
      if (
        updates.grade !== null &&
        (!Number.isFinite(updates.grade) || updates.grade < 0 || updates.grade > 20)
      ) {
        throw new Error('A nota tem de estar entre 0 e 20 valores.')
      }
      assessment.grade = updates.grade
    }
  }

  function removeAssessment(courseId: string, assessmentId: string): void {
    const course = courses.value.find((item) => item.id === courseId)
    if (!course) throw new Error('A cadeira selecionada já não existe.')
    course.assessments = course.assessments.filter((item) => item.id !== assessmentId)
  }

  function addEquipment(name: string): void {
    const equipmentName = name.trim()
    if (!equipmentName || equipmentName.length > 80) {
      throw new Error('O nome do equipamento é obrigatório (até 80 caracteres).')
    }
    if (equipment.value.some((item) => item.toLocaleLowerCase('pt-PT') === equipmentName.toLocaleLowerCase('pt-PT'))) {
      throw new Error('Esse equipamento já está na lista.')
    }
    equipment.value.push(equipmentName)
  }

  function removeEquipment(name: string): void {
    equipment.value = equipment.value.filter((item) => item !== name)
  }

  function setGymConfigured(configured: boolean): void {
    gymConfigured.value = configured
  }

  return {
    gymName,
    equipmentBrand,
    equipment,
    gymConfigured,
    dailyGoals,
    currentWeight,
    targetWeight,
    coachNotes,
    courses,
    addCourse,
    updateCourse,
    removeCourse,
    addAssessment,
    updateAssessment,
    removeAssessment,
    addEquipment,
    removeEquipment,
    setGymConfigured,
  }
})
