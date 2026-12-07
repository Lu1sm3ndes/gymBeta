import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { createId } from '../../../utils/createId'
import { createOfflineSync } from '../../../lib/offlineSync'
import { getProfileStorageKey } from '../../../lib/profileData'

export type NutritionMacro = 'calories' | 'protein' | 'carbs' | 'fat'
export type Meal = 'Pequeno-almoço' | 'Almoço' | 'Lanche' | 'Jantar' | 'Ceia'

export interface Food {
  id: string
  name: string
  calories: number
  protein: number
  carbs: number
  fat: number
  favorite: boolean
  custom: boolean
}

export interface FoodEntry {
  id: string
  foodId: string
  foodName: string
  date: string
  meal: Meal
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  note: string
  photo: string | null
  createdAt: number
}

export interface FoodInput {
  name: string
  calories: number
  protein: number
  carbs: number
  fat: number
}

export interface MealFoodInput extends FoodInput {
  grams: number
}

interface NutritionState {
  foods: Food[]
  entries: FoodEntry[]
}

export const STORAGE_KEY = 'gym-macro-tracker:nutrition'
export const MEALS: Meal[] = ['Pequeno-almoço', 'Almoço', 'Lanche', 'Jantar', 'Ceia']

function createDefaultFoods(): Food[] {
  return [
    { id: 'white-rice-cooked', name: 'Arroz branco cozido', calories: 130, protein: 2.7, carbs: 28.2, fat: 0.3 },
    { id: 'white-rice-raw', name: 'Arroz branco cru', calories: 360, protein: 7.1, carbs: 79.3, fat: 0.7 },
    { id: 'grilled-chicken-breast', name: 'Peito de frango grelhado', calories: 165, protein: 31, carbs: 0, fat: 3.6 },
    { id: 'turkey-breast', name: 'Peito de peru', calories: 135, protein: 29, carbs: 0, fat: 1.5 },
    { id: 'veal', name: 'Carne de vitela', calories: 172, protein: 27, carbs: 0, fat: 7 },
    { id: 'whole-egg', name: 'Ovo inteiro', calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5 },
    { id: 'green-vegetable-soup', name: 'Sopa de legumes verdes', calories: 35, protein: 1.5, carbs: 5, fat: 1 },
    { id: 'whey-protein', name: 'Whey Protein', calories: 400, protein: 80, carbs: 8, fat: 6 },
    { id: 'oats', name: 'Aveia', calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9 },
    { id: 'alpro-plant-yogurt', name: 'Iogurte vegetal Alpro', calories: 56, protein: 4, carbs: 2, fat: 3.5 },
    { id: 'oat-drink-no-sugar', name: 'Bebida de aveia zero açúcar', calories: 40, protein: 1, carbs: 6.5, fat: 1.2 },
    { id: 'olive-oil', name: 'Azeite', calories: 884, protein: 0, carbs: 0, fat: 100 },
  ].map((food) => ({ ...food, favorite: false, custom: false }))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isMeal(value: unknown): value is Meal {
  return MEALS.includes(value as Meal)
}

function normalizeFood(value: unknown): Food | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    !isNonNegativeNumber(value.calories) ||
    !isNonNegativeNumber(value.protein) ||
    !isNonNegativeNumber(value.carbs) ||
    !isNonNegativeNumber(value.fat) ||
    typeof value.favorite !== 'boolean' ||
    typeof value.custom !== 'boolean'
  ) {
    return null
  }

  return {
    id: value.id,
    name: value.name,
    calories: value.calories,
    protein: value.protein,
    carbs: value.carbs,
    fat: value.fat,
    favorite: value.favorite,
    custom: value.custom,
  }
}

function normalizeEntry(value: unknown): FoodEntry | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.foodId !== 'string' ||
    typeof value.foodName !== 'string' ||
    typeof value.date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value.date) ||
    !isMeal(value.meal) ||
    !isNonNegativeNumber(value.grams) ||
    value.grams === 0 ||
    !isNonNegativeNumber(value.calories) ||
    !isNonNegativeNumber(value.protein) ||
    !isNonNegativeNumber(value.carbs) ||
    !isNonNegativeNumber(value.fat) ||
    typeof value.note !== 'string' ||
    (typeof value.photo !== 'string' && value.photo !== null) ||
    typeof value.createdAt !== 'number' ||
    !Number.isFinite(value.createdAt)
  ) {
    return null
  }

  return {
    id: value.id,
    foodId: value.foodId,
    foodName: value.foodName,
    date: value.date,
    meal: value.meal,
    grams: value.grams,
    calories: value.calories,
    protein: value.protein,
    carbs: value.carbs,
    fat: value.fat,
    note: value.note,
    photo: value.photo,
    createdAt: value.createdAt,
  }
}

export function isValidNutritionState(value: unknown): boolean {
  return (
    isRecord(value) &&
    Array.isArray(value.foods) &&
    value.foods.every((food) => normalizeFood(food) !== null) &&
    Array.isArray(value.entries) &&
    value.entries.every((entry) => normalizeEntry(entry) !== null)
  )
}

function loadNutrition(): NutritionState {
  const defaults = createDefaultFoods()
  if (typeof window === 'undefined') return { foods: defaults, entries: [] }

  try {
    const storageKey = getProfileStorageKey(STORAGE_KEY)
    if (!storageKey) return { foods: defaults, entries: [] }
    const stored = window.localStorage.getItem(storageKey)
    if (!stored) return { foods: defaults, entries: [] }

    const parsed: unknown = JSON.parse(stored)
    if (
      isRecord(parsed) &&
      Array.isArray(parsed.foods) &&
      parsed.foods.every((food: unknown) => normalizeFood(food) !== null) &&
      Array.isArray(parsed.entries) &&
      parsed.entries.every((entry: unknown) => normalizeEntry(entry) !== null)
    ) {
      return {
        foods: parsed.foods.flatMap((food: unknown) => {
          const normalized = normalizeFood(food)
          return normalized ? [normalized] : []
        }),
        entries: parsed.entries.flatMap((entry: unknown) => {
          const normalized = normalizeEntry(entry)
          return normalized ? [normalized] : []
        }),
      }
    }

    console.error('Stored nutrition data is invalid. Default foods and an empty diary will be used.')
  } catch (error) {
    console.error('Unable to load nutrition data from localStorage.', error)
  }

  return { foods: defaults, entries: [] }
}

export const useNutritionStore = defineStore('nutrition', () => {
  const initialState = loadNutrition()
  const foods = ref<Food[]>(initialState.foods)
  const entries = ref<FoodEntry[]>(initialState.entries)
  const favorites = computed(() => foods.value.filter((food) => food.favorite))
  const sync = createOfflineSync<NutritionState>({
    moduleKey: 'nutrition',
    storageKey: STORAGE_KEY,
    loadState: loadNutrition,
    getState: () => ({ foods: foods.value, entries: entries.value }),
    applyCloudState(value) {
      if (
        !isRecord(value) ||
        !Array.isArray(value.foods) ||
        !Array.isArray(value.entries)
      ) {
        return false
      }
      const remoteFoods = value.foods.map(normalizeFood)
      const remoteEntries = value.entries.map(normalizeEntry)
      if (
        remoteFoods.some((food) => food === null) ||
        remoteEntries.some((entry) => entry === null)
      ) {
        return false
      }
      foods.value = remoteFoods.filter((food): food is Food => food !== null)
      entries.value = remoteEntries.filter((entry): entry is FoodEntry => entry !== null)
      return true
    },
  })
  const recentFoods = computed(() => {
    const seen = new Set<string>()
    return [...entries.value]
      .sort((a, b) => b.createdAt - a.createdAt)
      .flatMap((entry) => {
        if (seen.has(entry.foodId)) return []
        seen.add(entry.foodId)
        const food = foods.value.find((item) => item.id === entry.foodId)
        return food ? [food] : []
      })
      .slice(0, 6)
  })

  watch(
    [foods, entries],
    sync.saveLocalState,
    { deep: true, flush: 'sync' },
  )
  sync.start()

  function addFood(input: FoodInput): Food {
    const name = input.name.trim()
    if (!name) throw new Error('O nome do alimento é obrigatório.')
    if (![input.calories, input.protein, input.carbs, input.fat].every(isNonNegativeNumber)) {
      throw new Error('Os valores nutricionais têm de ser números não negativos.')
    }

    const food: Food = { ...input, id: createId(), name, favorite: false, custom: true }
    foods.value.push(food)
    return food
  }

  function updateFood(id: string, input: FoodInput): void {
    const food = foods.value.find((item) => item.id === id)
    if (!food) throw new Error('O alimento selecionado já não existe.')

    const name = input.name.trim()
    if (!name) throw new Error('O nome do alimento é obrigatório.')
    if (![input.calories, input.protein, input.carbs, input.fat].every(isNonNegativeNumber)) {
      throw new Error('Os valores nutricionais têm de ser números não negativos.')
    }

    Object.assign(food, input, { name })
  }

  function removeFood(id: string): void {
    foods.value = foods.value.filter((food) => food.id !== id)
  }

  function toggleFavorite(id: string): void {
    const food = foods.value.find((item) => item.id === id)
    if (food) food.favorite = !food.favorite
  }

  function addEntry(input: {
    foodId: string
    date: string
    meal: Meal
    grams: number
    note?: string
    photo?: string | null
  }): FoodEntry {
    const food = foods.value.find((item) => item.id === input.foodId)
    if (!food) throw new Error('Seleciona um alimento válido.')
    if (!isNonNegativeNumber(input.grams) || input.grams === 0) {
      throw new Error('Indica uma quantidade em gramas superior a zero.')
    }
    if (!isMeal(input.meal)) throw new Error('Seleciona uma refeição válida.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error('Seleciona uma data válida.')

    const factor = input.grams / 100
    const entry: FoodEntry = {
      id: createId(),
      foodId: food.id,
      foodName: food.name,
      date: input.date,
      meal: input.meal,
      grams: input.grams,
      calories: food.calories * factor,
      protein: food.protein * factor,
      carbs: food.carbs * factor,
      fat: food.fat * factor,
      note: input.note?.trim() ?? '',
      photo: input.photo ?? null,
      createdAt: Date.now(),
    }
    entries.value.push(entry)
    return entry
  }

  function addMealEntries(input: {
    date: string
    meal: Meal
    items: MealFoodInput[]
  }): FoodEntry[] {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
      throw new Error('Seleciona uma data válida.')
    }
    if (!isMeal(input.meal)) throw new Error('Seleciona uma refeição válida.')
    if (!input.items.length) throw new Error('Adiciona pelo menos um alimento.')

    for (const item of input.items) {
      if (!item.name.trim()) throw new Error('Indica o nome de cada alimento.')
      if (!isNonNegativeNumber(item.grams) || item.grams === 0) {
        throw new Error('Indica uma quantidade em gramas superior a zero para cada alimento.')
      }
      if (![item.calories, item.protein, item.carbs, item.fat].every(isNonNegativeNumber)) {
        throw new Error('Os valores nutricionais têm de ser números não negativos.')
      }
    }

    const timestamp = Date.now()
    const newFoods: Food[] = []
    const newEntries: FoodEntry[] = []
    input.items.forEach((item, index) => {
      const food: Food = {
        id: createId(),
        name: item.name.trim(),
        calories: (item.calories * 100) / item.grams,
        protein: (item.protein * 100) / item.grams,
        carbs: (item.carbs * 100) / item.grams,
        fat: (item.fat * 100) / item.grams,
        favorite: false,
        custom: true,
      }
      newFoods.push(food)
      newEntries.push({
        id: createId(),
        foodId: food.id,
        foodName: food.name,
        date: input.date,
        meal: input.meal,
        grams: item.grams,
        calories: item.calories,
        protein: item.protein,
        carbs: item.carbs,
        fat: item.fat,
        note: '',
        photo: null,
        createdAt: timestamp + index,
      })
    })

    foods.value.push(...newFoods)
    entries.value.push(...newEntries)
    return newEntries
  }

  function duplicateEntry(id: string): FoodEntry {
    const entry = entries.value.find((item) => item.id === id)
    if (!entry) throw new Error('O registo selecionado já não existe.')

    const duplicate: FoodEntry = {
      ...entry,
      id: createId(),
      createdAt: Date.now(),
    }
    entries.value.push(duplicate)
    return duplicate
  }

  function repeatEntries(fromDate: string, toDate: string): number {
    const sourceEntries = entries.value.filter((entry) => entry.date === fromDate)
    if (!sourceEntries.length) return 0

    const timestamp = Date.now()
    entries.value.push(
      ...sourceEntries.map((entry, index) => ({
        ...entry,
        id: createId(),
        date: toDate,
        createdAt: timestamp + index,
      })),
    )
    return sourceEntries.length
  }

  function removeEntry(id: string): void {
    entries.value = entries.value.filter((entry) => entry.id !== id)
  }

  return {
    foods,
    entries,
    favorites,
    recentFoods,
    addFood,
    updateFood,
    removeFood,
    toggleFavorite,
    addEntry,
    addMealEntries,
    duplicateEntry,
    repeatEntries,
    removeEntry,
  }
})
