import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { createId } from '../../../utils/createId'
import { createOfflineSync } from '../../../lib/offlineSync'
import { getProfileStorageKey } from '../../../lib/profileData'

export interface WeighIn {
  id: string
  date: string
  weight: number
  bodyFat: number | null
  muscleMass: number | null
  note: string
  photo: string | null
}

export type ProgressCategory = 'Ginásio' | 'Universidade' | 'Geral'
export type GoalType = 'numeric' | 'milestones'

export interface GoalMilestone {
  id: string
  title: string
  completed: boolean
}

export interface ProgressGoal {
  id: string
  title: string
  category: ProgressCategory
  type: GoalType
  currentValue: number
  targetValue: number
  milestones: GoalMilestone[]
  completed: boolean
}

export interface WeighInInput {
  date: string
  weight: number
  bodyFat: number | null
  muscleMass: number | null
  note: string
  photo: string | null
}

export interface ProgressGoalInput {
  title: string
  category: ProgressCategory
  type: GoalType
  currentValue: number
  targetValue: number
  milestones: Array<Pick<GoalMilestone, 'title' | 'completed'>>
}

export type DailyHabit = 'creatine' | 'cardio'

export interface DailyHabitCheckin {
  date: string
  creatine: boolean
  cardio: boolean
}

interface ProgressState {
  weighIns: WeighIn[]
  goals: ProgressGoal[]
  habits: DailyHabitCheckin[]
}

export const STORAGE_KEY = 'gym-macro-tracker:progress'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function normalizeWeighIn(value: unknown): WeighIn | null {
  if (!isRecord(value)) return null
  const { id, date, weight, bodyFat, muscleMass, note, photo } = value
  if (
    typeof id !== 'string' ||
    !isValidDate(date) ||
    !isNonNegativeNumber(weight) ||
    (bodyFat !== null && (!isNonNegativeNumber(bodyFat) || bodyFat > 100)) ||
    (muscleMass !== null && (!isNonNegativeNumber(muscleMass) || muscleMass > 100)) ||
    typeof note !== 'string' ||
    (typeof photo !== 'string' && photo !== null)
  ) {
    return null
  }
  return { id, date, weight, bodyFat, muscleMass, note, photo }
}

function isProgressCategory(value: unknown): value is ProgressCategory {
  return value === 'Ginásio' || value === 'Universidade' || value === 'Geral'
}

function normalizeMilestone(value: unknown): GoalMilestone | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.title !== 'string' ||
    !value.title.trim() ||
    typeof value.completed !== 'boolean'
  ) {
    return null
  }
  return { id: value.id, title: value.title, completed: value.completed }
}

function normalizeGoal(value: unknown): ProgressGoal | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.title !== 'string' ||
    !value.title.trim() ||
    !isProgressCategory(value.category) ||
    (value.type !== 'numeric' && value.type !== 'milestones') ||
    !isNonNegativeNumber(value.currentValue) ||
    !isNonNegativeNumber(value.targetValue) ||
    !Array.isArray(value.milestones) ||
    typeof value.completed !== 'boolean'
  ) {
    return null
  }
  const milestones = value.milestones.map(normalizeMilestone)
  if (milestones.some((milestone) => milestone === null)) return null
  return {
    id: value.id,
    title: value.title,
    category: value.category,
    type: value.type,
    currentValue: value.currentValue,
    targetValue: value.targetValue,
    milestones: milestones.filter((milestone): milestone is GoalMilestone => milestone !== null),
    completed: value.completed,
  }
}

function normalizeHabitCheckin(value: unknown): DailyHabitCheckin | null {
  if (
    !isRecord(value) ||
    !isValidDate(value.date) ||
    typeof value.creatine !== 'boolean' ||
    typeof value.cardio !== 'boolean'
  ) {
    return null
  }
  return { date: value.date, creatine: value.creatine, cardio: value.cardio }
}

export function isValidProgressState(value: unknown): boolean {
  return (
    isRecord(value) &&
    Array.isArray(value.weighIns) &&
    value.weighIns.every((item) => normalizeWeighIn(item) !== null) &&
    Array.isArray(value.goals) &&
    value.goals.every((goal) => normalizeGoal(goal) !== null) &&
    (value.habits === undefined ||
      (Array.isArray(value.habits) &&
        value.habits.every((habit) => normalizeHabitCheckin(habit) !== null)))
  )
}

function loadProgress(): ProgressState {
  if (typeof window === 'undefined') return { weighIns: [], goals: [], habits: [] }

  try {
    const storageKey = getProfileStorageKey(STORAGE_KEY)
    if (!storageKey) return { weighIns: [], goals: [], habits: [] }
    const stored = window.localStorage.getItem(storageKey)
    if (!stored) return { weighIns: [], goals: [], habits: [] }

    const parsed: unknown = JSON.parse(stored)
    if (isRecord(parsed) && Array.isArray(parsed.weighIns) && Array.isArray(parsed.goals)) {
      const weighIns = parsed.weighIns.map(normalizeWeighIn)
      const goals = parsed.goals.map(normalizeGoal)
      const habits = Array.isArray(parsed.habits) ? parsed.habits.map(normalizeHabitCheckin) : []
      if (
        weighIns.every((item) => item !== null) &&
        goals.every((item) => item !== null) &&
        habits.every((habit) => habit !== null)
      ) {
        return {
          weighIns: weighIns.filter((item): item is WeighIn => item !== null),
          goals: goals.filter((item): item is ProgressGoal => item !== null),
          habits: habits.filter((habit): habit is DailyHabitCheckin => habit !== null),
        }
      }
    }

    console.error('Stored progress data is invalid. An empty progress list will be used.')
  } catch (error) {
    console.error('Unable to load progress data from localStorage.', error)
  }
  return { weighIns: [], goals: [], habits: [] }
}

function validateWeighIn(input: WeighInInput): WeighInInput {
  if (!isValidDate(input.date)) throw new Error('Seleciona uma data válida.')
  if (!isNonNegativeNumber(input.weight) || input.weight === 0) {
    throw new Error('Indica um peso superior a zero.')
  }
  for (const [label, value] of [
    ['gordura corporal', input.bodyFat],
    ['massa muscular', input.muscleMass],
  ] as const) {
    if (value !== null && (!isNonNegativeNumber(value) || value > 100)) {
      throw new Error(`A percentagem de ${label} tem de estar entre 0 e 100.`)
    }
  }
  return { ...input, note: input.note.trim() }
}

function validateGoal(input: ProgressGoalInput): ProgressGoalInput {
  const title = input.title.trim()
  if (!title) throw new Error('O nome do objetivo é obrigatório.')
  if (!isProgressCategory(input.category)) throw new Error('Seleciona uma categoria válida.')
  if (input.type !== 'numeric' && input.type !== 'milestones') {
    throw new Error('Seleciona um tipo de objetivo válido.')
  }
  if (
    !isNonNegativeNumber(input.currentValue) ||
    !isNonNegativeNumber(input.targetValue) ||
    (input.type === 'numeric' && input.targetValue === 0)
  ) {
    throw new Error('Define valores válidos para o objetivo.')
  }
  const milestones =
    input.type === 'milestones'
      ? input.milestones
          .map((milestone) => ({ title: milestone.title.trim(), completed: milestone.completed }))
          .filter((milestone) => milestone.title)
      : []
  if (input.type === 'milestones' && milestones.length === 0) {
    throw new Error('Adiciona pelo menos um marco ao objetivo.')
  }
  return { ...input, title, milestones }
}

export const useProgressStore = defineStore('progress', () => {
  const initialState = loadProgress()
  const weighIns = ref<WeighIn[]>(initialState.weighIns)
  const goals = ref<ProgressGoal[]>(initialState.goals)
  const habits = ref<DailyHabitCheckin[]>(initialState.habits)
  const sync = createOfflineSync<ProgressState>({
    moduleKey: 'progress',
    storageKey: STORAGE_KEY,
    loadState: loadProgress,
    getState: () => ({ weighIns: weighIns.value, goals: goals.value, habits: habits.value }),
    applyCloudState(value) {
      if (
        !isRecord(value) ||
        !Array.isArray(value.weighIns) ||
        !Array.isArray(value.goals) ||
        (value.habits !== undefined && !Array.isArray(value.habits))
      ) {
        return false
      }
      const remoteWeighIns = value.weighIns.map(normalizeWeighIn)
      const remoteGoals = value.goals.map(normalizeGoal)
      const remoteHabits = Array.isArray(value.habits)
        ? value.habits.map(normalizeHabitCheckin)
        : []
      if (
        remoteWeighIns.some((item) => item === null) ||
        remoteGoals.some((item) => item === null) ||
        remoteHabits.some((habit) => habit === null)
      ) {
        return false
      }
      weighIns.value = remoteWeighIns.filter((item): item is WeighIn => item !== null)
      goals.value = remoteGoals.filter((item): item is ProgressGoal => item !== null)
      habits.value = remoteHabits.filter((habit): habit is DailyHabitCheckin => habit !== null)
      return true
    },
  })

  watch([weighIns, goals, habits], sync.saveLocalState, { deep: true, flush: 'sync' })
  sync.start()

  function addWeighIn(input: WeighInInput): WeighIn {
    const weighIn: WeighIn = { id: createId(), ...validateWeighIn(input) }
    weighIns.value.push(weighIn)
    return weighIn
  }

  function updateWeighIn(id: string, input: WeighInInput): void {
    const weighIn = weighIns.value.find((item) => item.id === id)
    if (!weighIn) throw new Error('O registo de peso selecionado já não existe.')
    Object.assign(weighIn, validateWeighIn(input))
  }

  function removeWeighIn(id: string): void {
    weighIns.value = weighIns.value.filter((item) => item.id !== id)
  }

  function toggleDailyHabit(date: string, habit: DailyHabit): void {
    if (!isValidDate(date)) throw new Error('Seleciona uma data válida.')
    const checkin = habits.value.find((item) => item.date === date)
    if (checkin) {
      checkin[habit] = !checkin[habit]
      return
    }
    habits.value.push({
      date,
      creatine: habit === 'creatine',
      cardio: habit === 'cardio',
    })
  }

  function addGoal(input: ProgressGoalInput): ProgressGoal {
    const validInput = validateGoal(input)
    const goal: ProgressGoal = {
      id: createId(),
      ...validInput,
      milestones: validInput.milestones.map((milestone) => ({
        ...milestone,
        id: createId(),
      })),
      completed: false,
    }
    goals.value.push(goal)
    return goal
  }

  function updateGoal(id: string, input: ProgressGoalInput): void {
    const goal = goals.value.find((item) => item.id === id)
    if (!goal) throw new Error('O objetivo selecionado já não existe.')
    const validInput = validateGoal(input)
    goal.title = validInput.title
    goal.category = validInput.category
    goal.type = validInput.type
    goal.currentValue = validInput.currentValue
    goal.targetValue = validInput.targetValue
    goal.milestones =
      validInput.type === 'milestones'
        ? validInput.milestones.map((milestone, index) => ({
            id: goal.milestones[index]?.id ?? createId(),
            title: milestone.title,
            completed: goal.milestones[index]?.completed ?? milestone.completed,
          }))
        : []
  }

  function toggleMilestone(goalId: string, milestoneId: string): void {
    const milestone = goals.value
      .find((goal) => goal.id === goalId)
      ?.milestones.find((item) => item.id === milestoneId)
    if (!milestone) throw new Error('O marco selecionado já não existe.')
    milestone.completed = !milestone.completed
  }

  function toggleGoalCompleted(id: string): void {
    const goal = goals.value.find((item) => item.id === id)
    if (!goal) throw new Error('O objetivo selecionado já não existe.')
    goal.completed = !goal.completed
  }

  function removeGoal(id: string): void {
    goals.value = goals.value.filter((goal) => goal.id !== id)
  }

  return {
    weighIns,
    goals,
    habits,
    addWeighIn,
    updateWeighIn,
    removeWeighIn,
    toggleDailyHabit,
    addGoal,
    updateGoal,
    toggleMilestone,
    toggleGoalCompleted,
    removeGoal,
  }
})
