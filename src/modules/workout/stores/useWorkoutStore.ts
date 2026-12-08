import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { createId } from '../../../utils/createId'
import { createOfflineSync } from '../../../lib/offlineSync'
import { getProfileStorageKey } from '../../../lib/profileData'

export interface WorkoutExercise {
  id: string
  name: string
  equipment: string
  activityType: 'strength' | 'cardio'
  targetSets: number
  targetReps: string
  restSeconds: number
  targetDurationMinutes: number | null
  technicalNote: string
}

export interface WorkoutRoutine {
  id: string
  name: string
  exercises: WorkoutExercise[]
  generatedPlanId?: string
}

export interface WorkoutSet {
  id: string
  weight: number | null
  reps: number | null
  completed: boolean
}

export interface SessionExercise {
  exerciseId: string
  name: string
  equipment: string
  activityType: 'strength' | 'cardio'
  targetSets: number
  targetReps: string
  restSeconds: number
  targetDurationMinutes: number | null
  durationMinutes: number | null
  distanceKm: number | null
  cardioCompleted: boolean
  technicalNote: string
  sets: WorkoutSet[]
}

export interface WorkoutSession {
  id: string
  routineId: string | null
  routineName: string
  startedAt: number
  completedAt: number | null
  exercises: SessionExercise[]
}

export interface ExerciseInput {
  name: string
  equipment: string
  activityType?: 'strength' | 'cardio'
  targetSets: number
  targetReps?: string
  restSeconds?: number
  targetDurationMinutes?: number | null
  technicalNote: string
}

interface ValidatedExerciseInput extends Omit<
  ExerciseInput,
  'activityType' | 'targetReps' | 'restSeconds' | 'targetDurationMinutes'
> {
  activityType: 'strength' | 'cardio'
  targetReps: string
  restSeconds: number
  targetDurationMinutes: number | null
}

export interface WorkoutPlanDayInput {
  day: string
  name: string
  exercises: Array<{
    name: string
    equipment: string
    sets: number
    reps: { min: number; max: number }
    restSeconds: number
    technicalNote: string
  }>
}

interface WorkoutState {
  routines: WorkoutRoutine[]
  selectedRoutineId: string | null
  sessions: WorkoutSession[]
  activeSession: WorkoutSession | null
}

export const STORAGE_KEY = 'gym-macro-tracker:workout'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function normalizeExercise(value: unknown): WorkoutExercise | null {
  const activityType = isRecord(value) ? (value.activityType ?? 'strength') : undefined
  const targetReps = isRecord(value) ? (value.targetReps ?? '8-12') : undefined
  const restSeconds = isRecord(value) ? (value.restSeconds ?? 90) : undefined
  const targetDurationMinutes = isRecord(value) ? (value.targetDurationMinutes ?? null) : undefined
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    typeof value.equipment !== 'string' ||
    (activityType !== 'strength' && activityType !== 'cardio') ||
    !Number.isInteger(value.targetSets) ||
    (value.targetSets as number) < 1 ||
    typeof targetReps !== 'string' ||
    (activityType === 'strength' && !/^\d{1,2}-\d{1,2}$/.test(targetReps)) ||
    !Number.isInteger(restSeconds) ||
    (restSeconds as number) < (activityType === 'cardio' ? 0 : 30) ||
    (restSeconds as number) > 300 ||
    (targetDurationMinutes !== null &&
      (!Number.isInteger(targetDurationMinutes) ||
        (targetDurationMinutes as number) < 1 ||
        (targetDurationMinutes as number) > 1440)) ||
    typeof value.technicalNote !== 'string'
  ) {
    return null
  }

  return {
    id: value.id,
    name: value.name,
    equipment: value.equipment,
    activityType,
    targetSets: value.targetSets as number,
    targetReps,
    restSeconds: restSeconds as number,
    targetDurationMinutes: targetDurationMinutes as number | null,
    technicalNote: value.technicalNote,
  }
}

function normalizeRoutine(value: unknown): WorkoutRoutine | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    !Array.isArray(value.exercises)
  ) {
    return null
  }

  const exercises = value.exercises.map(normalizeExercise)
  if (exercises.some((exercise) => exercise === null)) return null

  return {
    id: value.id,
    name: value.name,
    exercises: exercises.filter((exercise): exercise is WorkoutExercise => exercise !== null),
    ...(typeof value.generatedPlanId === 'string'
      ? { generatedPlanId: value.generatedPlanId }
      : {}),
  }
}

function normalizeSet(value: unknown): WorkoutSet | null {
  const weight = isRecord(value) ? value.weight : undefined
  const reps = isRecord(value) ? value.reps : undefined
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    (weight !== null && !isNonNegativeNumber(weight)) ||
    (reps !== null && (typeof reps !== 'number' || !Number.isInteger(reps) || reps < 0)) ||
    typeof value.completed !== 'boolean'
  ) {
    return null
  }

  return {
    id: value.id,
    weight,
    reps,
    completed: value.completed,
  }
}

function normalizeSessionExercise(value: unknown): SessionExercise | null {
  const activityType = isRecord(value) ? (value.activityType ?? 'strength') : undefined
  const targetSets = isRecord(value) ? (value.targetSets ?? 3) : undefined
  const targetReps = isRecord(value) ? (value.targetReps ?? '8-12') : undefined
  const restSeconds = isRecord(value) ? (value.restSeconds ?? 90) : undefined
  const targetDurationMinutes = isRecord(value) ? (value.targetDurationMinutes ?? null) : undefined
  const durationMinutes = isRecord(value) ? (value.durationMinutes ?? null) : undefined
  const distanceKm = isRecord(value) ? (value.distanceKm ?? null) : undefined
  const cardioCompleted = isRecord(value) ? (value.cardioCompleted ?? false) : undefined
  if (
    !isRecord(value) ||
    typeof value.exerciseId !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.equipment !== 'string' ||
    (activityType !== 'strength' && activityType !== 'cardio') ||
    !Number.isInteger(targetSets) ||
    (targetSets as number) < 1 ||
    typeof targetReps !== 'string' ||
    (activityType === 'strength' && !/^\d{1,2}-\d{1,2}$/.test(targetReps)) ||
    !Number.isInteger(restSeconds) ||
    (restSeconds as number) < (activityType === 'cardio' ? 0 : 30) ||
    (restSeconds as number) > 300 ||
    (targetDurationMinutes !== null &&
      (!Number.isInteger(targetDurationMinutes) ||
        (targetDurationMinutes as number) < 1 ||
        (targetDurationMinutes as number) > 1440)) ||
    (durationMinutes !== null &&
      (!Number.isInteger(durationMinutes) ||
        (durationMinutes as number) < 0 ||
        (durationMinutes as number) > 1440)) ||
    (distanceKm !== null && !isNonNegativeNumber(distanceKm)) ||
    typeof cardioCompleted !== 'boolean' ||
    typeof value.technicalNote !== 'string' ||
    !Array.isArray(value.sets)
  ) {
    return null
  }

  const sets = value.sets.map(normalizeSet)
  if (sets.some((set) => set === null)) return null

  return {
    exerciseId: value.exerciseId,
    name: value.name,
    equipment: value.equipment,
    activityType,
    targetSets: targetSets as number,
    targetReps,
    restSeconds: restSeconds as number,
    targetDurationMinutes: targetDurationMinutes as number | null,
    durationMinutes: durationMinutes as number | null,
    distanceKm: distanceKm as number | null,
    cardioCompleted,
    technicalNote: value.technicalNote,
    sets: sets.filter((set): set is WorkoutSet => set !== null),
  }
}

function normalizeSession(value: unknown): WorkoutSession | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    (value.routineId !== null && typeof value.routineId !== 'string') ||
    typeof value.routineName !== 'string' ||
    typeof value.startedAt !== 'number' ||
    !Number.isFinite(value.startedAt) ||
    (value.completedAt !== null &&
      (typeof value.completedAt !== 'number' || !Number.isFinite(value.completedAt))) ||
    !Array.isArray(value.exercises)
  ) {
    return null
  }

  const exercises = value.exercises.map(normalizeSessionExercise)
  if (exercises.some((exercise) => exercise === null)) return null

  return {
    id: value.id,
    routineId: value.routineId,
    routineName: value.routineName,
    startedAt: value.startedAt,
    completedAt: value.completedAt,
    exercises: exercises.filter((exercise): exercise is SessionExercise => exercise !== null),
  }
}

export function isValidWorkoutState(value: unknown): boolean {
  return (
    isRecord(value) &&
    Array.isArray(value.routines) &&
    value.routines.every((routine) => normalizeRoutine(routine) !== null) &&
    Array.isArray(value.sessions) &&
    value.sessions.every((session) => normalizeSession(session) !== null) &&
    (value.selectedRoutineId === null || typeof value.selectedRoutineId === 'string') &&
    (value.activeSession === null || normalizeSession(value.activeSession) !== null)
  )
}

function createDefaultState(): WorkoutState {
  return { routines: [], selectedRoutineId: null, sessions: [], activeSession: null }
}

function loadWorkout(): WorkoutState {
  if (typeof window === 'undefined') return createDefaultState()

  try {
    const storageKey = getProfileStorageKey(STORAGE_KEY)
    if (!storageKey) return createDefaultState()
    const stored = window.localStorage.getItem(storageKey)
    if (!stored) return createDefaultState()

    const parsed: unknown = JSON.parse(stored)
    if (
      isRecord(parsed) &&
      Array.isArray(parsed.routines) &&
      Array.isArray(parsed.sessions) &&
      (parsed.selectedRoutineId === null || typeof parsed.selectedRoutineId === 'string') &&
      (parsed.activeSession === null || normalizeSession(parsed.activeSession) !== null)
    ) {
      const routines = parsed.routines.map(normalizeRoutine)
      const sessions = parsed.sessions.map(normalizeSession)
      if (routines.every((routine) => routine !== null) && sessions.every((s) => s !== null)) {
        const validRoutines = routines.filter(
          (routine): routine is WorkoutRoutine => routine !== null,
        )
        const selectedRoutineId = validRoutines.some(
          (routine) => routine.id === parsed.selectedRoutineId,
        )
          ? parsed.selectedRoutineId
          : (validRoutines[0]?.id ?? null)

        return {
          routines: validRoutines,
          selectedRoutineId,
          sessions: sessions.filter((session): session is WorkoutSession => session !== null),
          activeSession: normalizeSession(parsed.activeSession),
        }
      }
    }

    console.error('Stored workout data is invalid. An empty workout plan will be used.')
  } catch (error) {
    console.error('Unable to load workout data from localStorage.', error)
  }

  return createDefaultState()
}

function validateExerciseInput(input: ExerciseInput): ValidatedExerciseInput {
  const name = input.name.trim()
  if (!name) throw new Error('O nome do exercício é obrigatório.')
  const activityType = input.activityType ?? 'strength'
  if (activityType !== 'strength' && activityType !== 'cardio') {
    throw new Error('Seleciona um tipo de exercício válido.')
  }
  const targetDurationMinutes = input.targetDurationMinutes ?? null
  if (
    targetDurationMinutes !== null &&
    (!Number.isInteger(targetDurationMinutes) ||
      targetDurationMinutes < 1 ||
      targetDurationMinutes > 1440)
  ) {
    throw new Error('A duração alvo tem de estar entre 1 e 1440 minutos.')
  }
  if (activityType === 'cardio') {
    return {
      name,
      equipment: input.equipment.trim(),
      activityType,
      targetSets: 1,
      targetReps: '0-0',
      restSeconds: 0,
      targetDurationMinutes,
      technicalNote: input.technicalNote.trim(),
    }
  }
  if (!Number.isInteger(input.targetSets) || input.targetSets < 1 || input.targetSets > 20) {
    throw new Error('Indica entre 1 e 20 séries alvo.')
  }
  const targetReps = input.targetReps?.trim() || '8-12'
  const repRange = /^(\d{1,2})-(\d{1,2})$/.exec(targetReps)
  if (
    !repRange ||
    Number(repRange[1]) < 1 ||
    Number(repRange[2]) > 30 ||
    Number(repRange[1]) > Number(repRange[2])
  ) {
    throw new Error('Indica um intervalo de repetições válido, por exemplo 8-12.')
  }
  const restSeconds = input.restSeconds ?? 90
  if (!Number.isInteger(restSeconds) || restSeconds < 30 || restSeconds > 300) {
    throw new Error('O descanso tem de estar entre 30 e 300 segundos.')
  }

  return {
    name,
    equipment: input.equipment.trim(),
    activityType,
    targetSets: input.targetSets,
    targetReps,
    restSeconds,
    targetDurationMinutes: null,
    technicalNote: input.technicalNote.trim(),
  }
}

export const useWorkoutStore = defineStore('workout', () => {
  const initialState = loadWorkout()
  const routines = ref<WorkoutRoutine[]>(initialState.routines)
  const selectedRoutineId = ref<string | null>(initialState.selectedRoutineId)
  const sessions = ref<WorkoutSession[]>(initialState.sessions)
  const activeSession = ref<WorkoutSession | null>(initialState.activeSession)
  const selectedRoutine = computed(
    () => routines.value.find((routine) => routine.id === selectedRoutineId.value) ?? null,
  )
  const sync = createOfflineSync<WorkoutState>({
    moduleKey: 'workout',
    storageKey: STORAGE_KEY,
    loadState: loadWorkout,
    getState: () => ({
      routines: routines.value,
      selectedRoutineId: selectedRoutineId.value,
      sessions: sessions.value,
      activeSession: activeSession.value,
    }),
    applyCloudState(value) {
      if (
        !isRecord(value) ||
        !Array.isArray(value.routines) ||
        !Array.isArray(value.sessions) ||
        (value.selectedRoutineId !== null && typeof value.selectedRoutineId !== 'string') ||
        (value.activeSession !== null && normalizeSession(value.activeSession) === null)
      ) {
        return false
      }
      const remoteRoutines = value.routines.map(normalizeRoutine)
      const remoteSessions = value.sessions.map(normalizeSession)
      if (
        remoteRoutines.some((routine) => routine === null) ||
        remoteSessions.some((session) => session === null)
      ) {
        return false
      }
      const validRoutines = remoteRoutines.filter(
        (routine): routine is WorkoutRoutine => routine !== null,
      )
      routines.value = validRoutines
      selectedRoutineId.value = validRoutines.some(
        (routine) => routine.id === value.selectedRoutineId,
      )
        ? value.selectedRoutineId
        : (validRoutines[0]?.id ?? null)
      sessions.value = remoteSessions.filter(
        (session): session is WorkoutSession => session !== null,
      )
      activeSession.value = normalizeSession(value.activeSession)
      return true
    },
  })

  watch([routines, selectedRoutineId, sessions, activeSession], sync.saveLocalState, {
    deep: true,
    flush: 'sync',
  })
  sync.start()

  function addRoutine(name: string): WorkoutRoutine {
    const routineName = name.trim()
    if (!routineName) throw new Error('O nome da rotina é obrigatório.')

    const routine: WorkoutRoutine = { id: createId(), name: routineName, exercises: [] }
    routines.value.push(routine)
    selectedRoutineId.value = routine.id
    return routine
  }

  function updateRoutine(id: string, name: string): void {
    const routine = routines.value.find((item) => item.id === id)
    if (!routine) throw new Error('A rotina selecionada já não existe.')

    const routineName = name.trim()
    if (!routineName) throw new Error('O nome da rotina é obrigatório.')
    routine.name = routineName
  }

  function selectRoutine(id: string): void {
    if (!routines.value.some((routine) => routine.id === id)) {
      throw new Error('A rotina selecionada já não existe.')
    }
    selectedRoutineId.value = id
  }

  function removeRoutine(id: string): void {
    routines.value = routines.value.filter((routine) => routine.id !== id)
    if (selectedRoutineId.value === id) {
      selectedRoutineId.value = routines.value[0]?.id ?? null
    }
  }

  function addExercise(routineId: string, input: ExerciseInput): WorkoutExercise {
    const routine = routines.value.find((item) => item.id === routineId)
    if (!routine) throw new Error('A rotina selecionada já não existe.')

    const exercise: WorkoutExercise = { id: createId(), ...validateExerciseInput(input) }
    routine.exercises.push(exercise)
    return exercise
  }

  function addWorkoutPlan(planId: string, days: WorkoutPlanDayInput[]): WorkoutRoutine[] {
    if (!planId.trim() || days.length < 3 || days.length > 5) {
      throw new Error('O plano de treino recebido não é válido.')
    }

    const plannedRoutines = days.map((day) => {
      if (
        !day.day.trim() ||
        !day.name.trim() ||
        !Array.isArray(day.exercises) ||
        day.exercises.length < 1 ||
        day.exercises.length > 10
      ) {
        throw new Error('Um dos dias do plano de treino não é válido.')
      }
      const exercises = day.exercises.map((exercise) => {
        if (
          !exercise.reps ||
          !Number.isInteger(exercise.reps.min) ||
          !Number.isInteger(exercise.reps.max) ||
          exercise.reps.min < 1 ||
          exercise.reps.max > 30 ||
          exercise.reps.min > exercise.reps.max
        ) {
          throw new Error('O intervalo de repetições do plano não é válido.')
        }
        return {
          id: createId(),
          ...validateExerciseInput({
            name: exercise.name,
            equipment: exercise.equipment,
            targetSets: exercise.sets,
            targetReps: `${exercise.reps.min}-${exercise.reps.max}`,
            restSeconds: exercise.restSeconds,
            technicalNote: exercise.technicalNote,
          }),
        }
      })
      return {
        id: createId(),
        name: `${day.day}: ${day.name}`,
        generatedPlanId: planId,
        exercises,
      }
    })

    routines.value.push(...plannedRoutines)
    selectedRoutineId.value = plannedRoutines[0]?.id ?? selectedRoutineId.value
    return plannedRoutines
  }

  function updateExercise(routineId: string, exerciseId: string, input: ExerciseInput): void {
    const routine = routines.value.find((item) => item.id === routineId)
    const exercise = routine?.exercises.find((item) => item.id === exerciseId)
    if (!exercise) throw new Error('O exercício selecionado já não existe.')

    Object.assign(exercise, validateExerciseInput(input))
  }

  function removeExercise(routineId: string, exerciseId: string): void {
    const routine = routines.value.find((item) => item.id === routineId)
    if (!routine) throw new Error('A rotina selecionada já não existe.')
    routine.exercises = routine.exercises.filter((exercise) => exercise.id !== exerciseId)
  }

  function startSession(routineId: string): void {
    if (activeSession.value)
      throw new Error('Termina ou descarta a sessão atual antes de iniciar outra.')
    const routine = routines.value.find((item) => item.id === routineId)
    if (!routine) throw new Error('A rotina selecionada já não existe.')
    if (routine.exercises.length === 0)
      throw new Error('Adiciona exercícios à rotina antes de começar.')

    activeSession.value = {
      id: createId(),
      routineId: routine.id,
      routineName: routine.name,
      startedAt: Date.now(),
      completedAt: null,
      exercises: routine.exercises.map((exercise) => ({
        exerciseId: exercise.id,
        name: exercise.name,
        equipment: exercise.equipment,
        activityType: exercise.activityType,
        targetSets: exercise.targetSets,
        targetReps: exercise.targetReps,
        restSeconds: exercise.restSeconds,
        targetDurationMinutes: exercise.targetDurationMinutes,
        durationMinutes: null,
        distanceKm: null,
        cardioCompleted: false,
        technicalNote: exercise.technicalNote,
        sets:
          exercise.activityType === 'strength'
            ? Array.from({ length: exercise.targetSets }, () => ({
                id: createId(),
                weight: null,
                reps: null,
                completed: false,
              }))
            : [],
      })),
    }
    selectedRoutineId.value = routine.id
  }

  function startCardioSession(): void {
    if (activeSession.value)
      throw new Error('Termina ou descarta a sessão atual antes de iniciar outra.')
    activeSession.value = {
      id: createId(),
      routineId: null,
      routineName: 'Cardio livre',
      startedAt: Date.now(),
      completedAt: null,
      exercises: [
        {
          exerciseId: createId(),
          name: 'Cardio',
          equipment: '',
          activityType: 'cardio',
          targetSets: 1,
          targetReps: '0-0',
          restSeconds: 0,
          targetDurationMinutes: null,
          durationMinutes: null,
          distanceKm: null,
          cardioCompleted: false,
          technicalNote: '',
          sets: [],
        },
      ],
    }
  }

  function updateCardio(
    exerciseId: string,
    updates: { durationMinutes?: number | null; distanceKm?: number | null },
  ): void {
    const exercise = activeSession.value?.exercises.find((item) => item.exerciseId === exerciseId)
    if (!exercise || exercise.activityType !== 'cardio') {
      throw new Error('A atividade de cardio selecionada já não existe.')
    }
    if (
      updates.durationMinutes !== undefined &&
      updates.durationMinutes !== null &&
      (!Number.isInteger(updates.durationMinutes) ||
        updates.durationMinutes < 0 ||
        updates.durationMinutes > 1440)
    ) {
      throw new Error('A duração tem de estar entre 0 e 1440 minutos.')
    }
    if (
      updates.distanceKm !== undefined &&
      updates.distanceKm !== null &&
      !isNonNegativeNumber(updates.distanceKm)
    ) {
      throw new Error('A distância tem de ser um número não negativo.')
    }
    if (updates.durationMinutes !== undefined) exercise.durationMinutes = updates.durationMinutes
    if (updates.distanceKm !== undefined) exercise.distanceKm = updates.distanceKm
  }

  function toggleCardioCompleted(exerciseId: string): void {
    const exercise = activeSession.value?.exercises.find((item) => item.exerciseId === exerciseId)
    if (!exercise || exercise.activityType !== 'cardio') {
      throw new Error('A atividade de cardio selecionada já não existe.')
    }
    exercise.cardioCompleted = !exercise.cardioCompleted
  }

  function updateSet(
    exerciseId: string,
    setId: string,
    updates: Partial<Pick<WorkoutSet, 'weight' | 'reps'>>,
  ): void {
    const exercise = activeSession.value?.exercises.find((item) => item.exerciseId === exerciseId)
    const set = exercise?.sets.find((item) => item.id === setId)
    if (!set) throw new Error('A série selecionada já não existe.')

    if (updates.weight !== undefined) {
      if (updates.weight !== null && !isNonNegativeNumber(updates.weight)) {
        throw new Error('O peso tem de ser um número não negativo.')
      }
      set.weight = updates.weight
    }
    if (updates.reps !== undefined) {
      if (updates.reps !== null && (!Number.isInteger(updates.reps) || updates.reps < 0)) {
        throw new Error('As repetições têm de ser um número inteiro não negativo.')
      }
      set.reps = updates.reps
    }
  }

  function toggleSetCompleted(exerciseId: string, setId: string): void {
    const exercise = activeSession.value?.exercises.find((item) => item.exerciseId === exerciseId)
    const set = exercise?.sets.find((item) => item.id === setId)
    if (!set) throw new Error('A série selecionada já não existe.')
    set.completed = !set.completed
  }

  function finishSession(): WorkoutSession {
    if (!activeSession.value) throw new Error('Não existe uma sessão ativa.')

    const session: WorkoutSession = {
      ...activeSession.value,
      completedAt: Date.now(),
      exercises: activeSession.value.exercises.map((exercise) => ({
        ...exercise,
        sets: exercise.sets.map((set) => ({ ...set })),
      })),
    }
    sessions.value.push(session)
    activeSession.value = null
    return session
  }

  function discardActiveSession(): void {
    activeSession.value = null
  }

  function addSet(exerciseId: string): void {
    const exercise = activeSession.value?.exercises.find((item) => item.exerciseId === exerciseId)
    if (!exercise) throw new Error('O exercício selecionado já não existe na sessão.')
    exercise.sets.push({ id: createId(), weight: null, reps: null, completed: false })
  }

  function removeSet(exerciseId: string, setId: string): void {
    const exercise = activeSession.value?.exercises.find((item) => item.exerciseId === exerciseId)
    if (!exercise) throw new Error('O exercício selecionado já não existe na sessão.')
    if (exercise.sets.length <= 1)
      throw new Error('Cada exercício tem de manter pelo menos uma série.')
    exercise.sets = exercise.sets.filter((set) => set.id !== setId)
  }

  function getLastExerciseReference(
    exerciseId: string,
    exerciseName?: string,
  ): WorkoutSession | null {
    const normalizedName = exerciseName?.trim().toLocaleLowerCase('pt-PT')
    return (
      [...sessions.value]
        .filter((session) => session.completedAt !== null)
        .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
        .find((session) =>
          session.exercises.some((exercise) =>
            (exercise.exerciseId === exerciseId ||
              (normalizedName !== undefined &&
                exercise.name.trim().toLocaleLowerCase('pt-PT') === normalizedName)) &&
            exercise.activityType === 'cardio'
              ? exercise.cardioCompleted
              : exercise.sets.some((set) => set.completed),
          ),
        ) ?? null
    )
  }

  function copyLastExerciseSets(exerciseId: string): number {
    const activeExercise = activeSession.value?.exercises.find(
      (item) => item.exerciseId === exerciseId,
    )
    if (!activeExercise) throw new Error('O exercício selecionado já não existe na sessão.')

    const reference = getLastExerciseReference(exerciseId, activeExercise.name)
    const normalizedName = activeExercise.name.trim().toLocaleLowerCase('pt-PT')
    const previousExercise = reference?.exercises.find(
      (item) =>
        item.exerciseId === exerciseId ||
        item.name.trim().toLocaleLowerCase('pt-PT') === normalizedName,
    )
    const completedSets = previousExercise?.sets.filter((set) => set.completed) ?? []
    if (!completedSets.length) return 0

    completedSets.forEach((previousSet, index) => {
      const currentSet = activeExercise.sets[index]
      if (currentSet) {
        currentSet.weight = previousSet.weight
        currentSet.reps = previousSet.reps
        currentSet.completed = false
      } else {
        activeExercise.sets.push({
          id: createId(),
          weight: previousSet.weight,
          reps: previousSet.reps,
          completed: false,
        })
      }
    })
    return completedSets.length
  }

  return {
    routines,
    selectedRoutineId,
    selectedRoutine,
    sessions,
    activeSession,
    addRoutine,
    updateRoutine,
    selectRoutine,
    removeRoutine,
    addExercise,
    addWorkoutPlan,
    updateExercise,
    removeExercise,
    startSession,
    startCardioSession,
    updateCardio,
    toggleCardioCompleted,
    updateSet,
    toggleSetCompleted,
    finishSession,
    discardActiveSession,
    addSet,
    removeSet,
    getLastExerciseReference,
    copyLastExerciseSets,
  }
})
