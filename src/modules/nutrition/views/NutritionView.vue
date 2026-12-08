<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronDown, Copy, ImagePlus, Plus, Trash2 } from 'lucide-vue-next'
import { createId } from '../../../utils/createId'
import { profileSession } from '../../../lib/auth'
import {
  MEALS,
  useNutritionStore,
  type FoodEntry,
  type Meal,
  type NutritionMacro,
} from '../stores/useNutritionStore'
import { useSettingsStore } from '../../settings/stores/useSettingsStore'

interface MealDraftItem {
  id: string
  name: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
}

type ApiMealItem = Omit<MealDraftItem, 'id'>

interface MealSuggestion {
  title: string
  items: ApiMealItem[]
}

interface FrequentMeal {
  id: string
  title: string
  count: number
  items: ApiMealItem[]
}

const nutrition = useNutritionStore()
const settings = useSettingsStore()
const today = new Date()
const selectedDate = ref(localDate(today))
const selectedMeal = ref<Meal>(mealForHour(today.getHours()))
const mealDescription = ref('')
const mealItems = ref<MealDraftItem[]>([])
const mealParseError = ref('')
const mealParseLoading = ref(false)
const mealSuggestions = ref<MealSuggestion[]>([])
const suggestionError = ref('')
const suggestionLoading = ref(false)
const notice = ref('')
const mealOptions = MEALS.filter((meal) => meal !== 'Ceia')

const macroRows: { key: NutritionMacro; label: string; color: string }[] = [
  { key: 'calories', label: 'Calorias', color: 'bg-lime-300' },
  { key: 'protein', label: 'Proteína', color: 'bg-sky-400' },
  { key: 'carbs', label: 'Hidratos de carbono', color: 'bg-amber-400' },
  { key: 'fat', label: 'Gordura', color: 'bg-fuchsia-400' },
]

const dateEntries = computed(() =>
  nutrition.entries.filter((entry) => entry.date === selectedDate.value),
)
const previousDate = computed(() => {
  const date = new Date(`${selectedDate.value}T12:00:00`)
  date.setDate(date.getDate() - 1)
  return localDate(date)
})
const previousDateEntries = computed(() =>
  nutrition.entries.filter((entry) => entry.date === previousDate.value),
)
const totals = computed(() => ({
  calories: sumMacro(dateEntries.value, 'calories'),
  protein: sumMacro(dateEntries.value, 'protein'),
  carbs: sumMacro(dateEntries.value, 'carbs'),
  fat: sumMacro(dateEntries.value, 'fat'),
}))
const mealTotals = computed(() =>
  mealItems.value.reduce(
    (total, item) => ({
      calories: total.calories + (Number(item.calories) || 0),
      protein: total.protein + (Number(item.protein) || 0),
      carbs: total.carbs + (Number(item.carbs) || 0),
      fat: total.fat + (Number(item.fat) || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  ),
)
const canSaveMeal = computed(
  () =>
    mealItems.value.length > 0 &&
    mealItems.value.every(
      (item) =>
        item.name.trim().length > 0 &&
        Number.isFinite(item.grams) &&
        item.grams > 0 &&
        [item.calories, item.protein, item.carbs, item.fat].every(
          (value) => Number.isFinite(value) && value >= 0,
        ),
    ),
)
const mealEntries = computed(() => {
  const meals: Meal[] = [...mealOptions]
  if (dateEntries.value.some((entry) => entry.meal === 'Ceia')) meals.push('Ceia')

  return meals
    .map((meal) => {
      const entries = dateEntries.value
        .filter((entry) => entry.meal === meal)
        .sort((a, b) => a.createdAt - b.createdAt)
      return {
        meal,
        entries,
        calories: sumMacro(entries, 'calories'),
        protein: sumMacro(entries, 'protein'),
      }
    })
    .filter((group) => group.entries.length > 0)
})
const frequentMeals = computed<FrequentMeal[]>(() => {
  const cutoff = new Date(today)
  cutoff.setDate(cutoff.getDate() - 29)
  const cutoffDate = localDate(cutoff)
  const byDayAndMeal = new Map<string, FoodEntry[]>()
  for (const entry of nutrition.entries) {
    if (entry.date < cutoffDate) continue
    const key = `${entry.date}:${entry.meal}`
    byDayAndMeal.set(key, [...(byDayAndMeal.get(key) ?? []), entry])
  }

  const combinations = new Map<
    string,
    { count: number; latest: number; items: ApiMealItem[]; title: string }
  >()
  for (const entries of byDayAndMeal.values()) {
    const items = entries.map((entry) => ({
      name: entry.foodName,
      grams: entry.grams,
      calories: entry.calories,
      protein: entry.protein,
      carbs: entry.carbs,
      fat: entry.fat,
    }))
    const names = [...new Set(items.map((item) => item.name))]
    const key = names
      .map((name) => name.toLocaleLowerCase('pt-PT'))
      .sort()
      .join('|')
    if (!key) continue
    const existing = combinations.get(key)
    if (existing) {
      existing.count += 1
      const latest = Math.max(...entries.map((entry) => entry.createdAt))
      if (latest > existing.latest) {
        existing.latest = latest
        existing.items = items
      }
    } else {
      combinations.set(key, {
        count: 1,
        latest: Math.max(...entries.map((entry) => entry.createdAt)),
        items,
        title: names.slice(0, 3).join(' + '),
      })
    }
  }

  const frequent = [...combinations.entries()]
    .map(([id, meal]) => ({ id, ...meal }))
    .sort((a, b) => b.count - a.count || b.latest - a.latest)
    .map(({ id, title, count, items }) => ({ id, title, count, items }))
  const favorites = nutrition.favorites.map((food) => ({
    id: `favorite:${food.id}`,
    title: food.name,
    count: 0,
    items: [
      {
        name: food.name,
        grams: 100,
        calories: food.calories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
      },
    ],
  }))
  const merged = [...favorites, ...frequent].filter(
    (meal, index, list) =>
      list.findIndex(
        (item) => item.title.toLocaleLowerCase('pt-PT') === meal.title.toLocaleLowerCase('pt-PT'),
      ) === index,
  )
  return merged.slice(0, 6)
})
const dateLabel = computed(() => {
  if (selectedDate.value === localDate(today)) return 'Hoje'
  return new Date(`${selectedDate.value}T12:00:00`).toLocaleDateString('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
})

function localDate(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 10)
}

function mealForHour(hour: number): Meal {
  if (hour < 11) return 'Pequeno-almoço'
  if (hour < 15) return 'Almoço'
  if (hour < 18) return 'Lanche'
  return 'Jantar'
}

function sumMacro(items: FoodEntry[], key: NutritionMacro): number {
  return items.reduce((sum, item) => sum + item[key], 0)
}

function formatMacro(value: number, digits = 1): string {
  return new Intl.NumberFormat('pt-PT', { maximumFractionDigits: digits }).format(value)
}

function getGoal(key: NutritionMacro): number {
  return settings.dailyGoals[key]
}

function goalPercent(key: NutritionMacro): number {
  const goal = getGoal(key)
  return goal > 0 ? Math.min(100, (totals.value[key] / goal) * 100) : 0
}

function remainingMacro(key: 'calories' | 'protein'): number {
  return Math.max(0, settings.dailyGoals[key] - totals.value[key])
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isApiMealItem(value: unknown): value is ApiMealItem {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0 &&
    typeof value.grams === 'number' &&
    Number.isFinite(value.grams) &&
    value.grams > 0 &&
    ['calories', 'protein', 'carbs', 'fat'].every((key) => isNonNegativeNumber(value[key]))
  )
}

function isMealSuggestion(value: unknown): value is MealSuggestion {
  return (
    isRecord(value) &&
    typeof value.title === 'string' &&
    Array.isArray(value.items) &&
    value.items.length > 0 &&
    value.items.every(isApiMealItem)
  )
}

function suggestionTotals(suggestion: MealSuggestion): {
  calories: number
  protein: number
  carbs: number
  fat: number
} {
  return suggestion.items.reduce(
    (total, item) => ({
      calories: total.calories + item.calories,
      protein: total.protein + item.protein,
      carbs: total.carbs + item.carbs,
      fat: total.fat + item.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  )
}

async function suggestMeals(): Promise<void> {
  suggestionError.value = ''
  mealSuggestions.value = []
  const sessionProfile = profileSession.value
  if (!sessionProfile?.accessCode) {
    suggestionError.value = 'Inicia sessão para pedir sugestões de refeição.'
    return
  }

  suggestionLoading.value = true
  try {
    const response = await fetch('/api/ai-tools', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'suggest-meal',
        profileSlug: sessionProfile.slug,
        accessCode: sessionProfile.accessCode,
        mealType: selectedMeal.value,
        remaining: {
          calories: Math.max(0, settings.dailyGoals.calories - totals.value.calories),
          protein: Math.max(0, settings.dailyGoals.protein - totals.value.protein),
          carbs: Math.max(0, settings.dailyGoals.carbs - totals.value.carbs),
          fat: Math.max(0, settings.dailyGoals.fat - totals.value.fat),
        },
      }),
    })
    let result: unknown
    try {
      result = await response.json()
    } catch (error) {
      throw new Error('O servidor devolveu uma resposta inválida. Tenta novamente.', {
        cause: error,
      })
    }

    if (!response.ok) {
      const message =
        isRecord(result) && typeof result.error === 'string'
          ? result.error
          : 'Não foi possível gerar sugestões de refeição.'
      throw new Error(message)
    }
    if (
      !isRecord(result) ||
      !Array.isArray(result.options) ||
      result.options.length !== 2 ||
      !result.options.every(isMealSuggestion)
    ) {
      throw new Error('A resposta da IA não contém duas sugestões válidas.')
    }
    mealSuggestions.value = result.options
  } catch (error) {
    suggestionError.value =
      error instanceof TypeError
        ? 'Sem ligação à internet. Tenta novamente quando estiveres online.'
        : error instanceof Error
          ? error.message
          : 'Não foi possível gerar sugestões de refeição.'
  } finally {
    suggestionLoading.value = false
  }
}

function loadMealSuggestion(suggestion: MealSuggestion): void {
  selectedDate.value = localDate(new Date())
  mealItems.value = suggestion.items.map((item) => ({ id: createId(), ...item }))
  mealParseError.value = ''
  suggestionError.value = ''
  notice.value = `${suggestion.title} carregada na pré-visualização.`
}

async function calculateMeal(): Promise<void> {
  mealParseError.value = ''
  const text = mealDescription.value.trim()
  if (!text) {
    mealParseError.value = 'Descreve a refeição antes de calcular.'
    return
  }
  const sessionProfile = profileSession.value
  if (!sessionProfile?.accessCode) {
    mealParseError.value = 'Inicia sessão para calcular os valores com IA.'
    return
  }

  mealParseLoading.value = true
  try {
    const response = await fetch('/api/parse-meal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        mealType: selectedMeal.value,
        profileSlug: sessionProfile.slug,
        accessCode: sessionProfile.accessCode,
      }),
    })
    let result: unknown
    try {
      result = await response.json()
    } catch {
      throw new Error('O servidor devolveu uma resposta inválida. Tenta novamente.')
    }

    if (isRecord(result) && typeof result.error === 'string') {
      throw new Error(result.error)
    }
    if (!response.ok) throw new Error('Não foi possível calcular a refeição.')
    if (
      !isRecord(result) ||
      !Array.isArray(result.items) ||
      result.items.length === 0 ||
      !result.items.every(isApiMealItem)
    ) {
      throw new Error('A resposta da IA não contém alimentos válidos.')
    }

    mealItems.value = result.items.map((item) => ({ id: createId(), ...item }))
  } catch (error) {
    mealParseError.value =
      error instanceof TypeError
        ? 'Sem ligação à internet. Podes adicionar os alimentos manualmente abaixo.'
        : error instanceof Error
          ? error.message
          : 'Não foi possível calcular a refeição.'
  } finally {
    mealParseLoading.value = false
  }
}

function addMealItem(): void {
  mealParseError.value = ''
  mealItems.value.push({
    id: createId(),
    name: '',
    grams: 100,
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
  })
}

function saveMeal(): void {
  mealParseError.value = ''
  if (!canSaveMeal.value) {
    mealParseError.value =
      'Preenche o nome, a quantidade em gramas e valores nutricionais válidos em cada alimento.'
    return
  }

  try {
    nutrition.addMealEntries({
      date: selectedDate.value,
      meal: selectedMeal.value,
      items: mealItems.value.map(({ name, grams, calories, protein, carbs, fat }) => ({
        name,
        grams,
        calories,
        protein,
        carbs,
        fat,
      })),
    })
    notice.value = `${mealItems.value.length} ${mealItems.value.length === 1 ? 'alimento guardado' : 'alimentos guardados'} em ${selectedMeal.value}.`
    mealItems.value = []
    mealDescription.value = ''
  } catch (error) {
    mealParseError.value =
      error instanceof Error ? error.message : 'Não foi possível guardar a refeição.'
  }
}

function deleteEntry(entry: FoodEntry): void {
  nutrition.removeEntry(entry.id)
  notice.value = `${entry.foodName} removido do diário.`
}

function copyFromYesterday(): void {
  const count = nutrition.repeatEntries(previousDate.value, selectedDate.value)
  notice.value = count
    ? `${count} ${count === 1 ? 'registo copiado' : 'registos copiados'} de ontem.`
    : 'Não há refeições registadas ontem para copiar.'
}

function addFrequentMeal(meal: FrequentMeal): void {
  try {
    selectedDate.value = localDate(new Date())
    nutrition.addMealEntries({
      date: selectedDate.value,
      meal: selectedMeal.value,
      items: meal.items,
    })
    notice.value = `${meal.title} adicionado a ${selectedMeal.value}.`
  } catch (error) {
    mealParseError.value =
      error instanceof Error ? error.message : 'Não foi possível registar a refeição frequente.'
  }
}
</script>

<template>
  <section class="min-w-0 space-y-6">
    <header>
      <p class="text-sm font-medium text-lime-300">Nutrição</p>
      <h1 class="mt-1 text-3xl font-semibold tracking-tight">Diário alimentar</h1>
      <p class="mt-2 text-sm text-zinc-500">Acompanha o que comes, uma refeição de cada vez.</p>
    </header>

    <section
      aria-labelledby="daily-summary-title"
      class="min-w-0 space-y-4 rounded-3xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5"
    >
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <h2 id="daily-summary-title" class="text-lg font-semibold">Resumo diário</h2>
          <p class="mt-1 text-sm capitalize text-zinc-500">{{ dateLabel }}</p>
        </div>
        <label class="relative shrink-0">
          <span class="sr-only">Selecionar data do diário</span>
          <input
            v-model="selectedDate"
            type="date"
            :max="localDate(today)"
            class="max-w-[155px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 pr-8 text-sm text-zinc-300 outline-none focus:border-lime-300"
          />
          <ChevronDown
            class="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500"
            :size="15"
          />
        </label>
      </div>

      <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div
          class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs text-zinc-400"
        >
          <span>Restantes em {{ dateLabel }}:</span>
          <strong class="text-zinc-200">{{ formatMacro(remainingMacro('calories'), 0) }} kcal</strong>
          <span>·</span>
          <strong class="text-zinc-200"
            >{{ formatMacro(remainingMacro('protein')) }} g proteína</strong
          >
        </div>
        <button
          type="button"
          :disabled="previousDateEntries.length === 0"
          class="flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-zinc-700 px-3 py-2.5 text-sm font-medium text-zinc-300 transition hover:border-lime-300/60 hover:text-lime-200 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          @click="copyFromYesterday"
        >
          <Copy :size="16" />
          Copiar de ontem
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div
          v-for="macro in macroRows"
          :key="macro.key"
          class="min-w-0 rounded-2xl bg-zinc-950 p-3.5"
        >
          <div class="flex items-baseline justify-between gap-2">
            <span class="text-xs text-zinc-400">{{ macro.label }}</span>
            <span class="text-[11px] text-zinc-600">
              {{ macro.key === 'calories' ? 'kcal' : 'g' }}
            </span>
          </div>
          <p class="mt-2 text-lg font-semibold tabular-nums">
            {{ formatMacro(totals[macro.key], macro.key === 'calories' ? 0 : 1) }}
            <span class="text-xs font-normal text-zinc-500">
              / {{ formatMacro(getGoal(macro.key), 0) }}
            </span>
          </p>
          <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-800">
            <div
              class="h-full rounded-full transition-all"
              :class="macro.color"
              :style="{ width: `${goalPercent(macro.key)}%` }"
            />
          </div>
        </div>
      </div>
    </section>

    <section
      aria-labelledby="register-meal-title"
      class="min-w-0 space-y-4 rounded-3xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5"
    >
      <div>
        <h2 id="register-meal-title" class="text-lg font-semibold">Registar refeição</h2>
        <p class="mt-1 text-sm text-zinc-500">
          Descreve o que comeste e confirma os valores antes de guardar.
        </p>
      </div>

      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          v-for="meal in mealOptions"
          :key="meal"
          type="button"
          :aria-pressed="selectedMeal === meal"
          class="min-h-11 min-w-0 rounded-xl border px-2 py-2 text-sm font-medium transition"
          :class="
            selectedMeal === meal
              ? 'border-lime-300 bg-lime-300/10 text-lime-200'
              : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700'
          "
          @click="selectedMeal = meal"
        >
          {{ meal }}
        </button>
      </div>

      <div v-if="frequentMeals.length" class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-semibold text-zinc-200">Frequentes</h3>
          <span class="text-xs text-zinc-500">toque para adicionar a {{ selectedMeal }}</span>
        </div>
        <div class="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
          <button
            v-for="meal in frequentMeals"
            :key="meal.id"
            type="button"
            class="min-w-0 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-left transition hover:border-lime-300/60"
            @click="addFrequentMeal(meal)"
          >
            <span class="block truncate text-xs font-semibold text-zinc-200">{{ meal.title }}</span>
            <span class="mt-1 block text-[11px] text-zinc-500">
              {{ meal.count ? `${meal.count} registos` : 'Favorito · 100 g' }}
            </span>
          </button>
        </div>
      </div>

      <label for="meal-description" class="sr-only">Descrição da refeição</label>
      <textarea
        id="meal-description"
        v-model="mealDescription"
        rows="3"
        maxlength="2000"
        placeholder="Ex: 180g peito de frango grelhado, 150g arroz branco cozido"
        class="w-full min-w-0 resize-y rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-base outline-none placeholder:text-zinc-600 focus:border-lime-300"
      />
      <button
        type="button"
        :disabled="mealParseLoading || !mealDescription.trim()"
        class="flex min-h-12 w-full items-center justify-center rounded-xl bg-lime-300 px-4 py-3 text-center font-semibold text-zinc-950 transition hover:bg-lime-200 disabled:cursor-not-allowed disabled:opacity-60"
        @click="calculateMeal"
      >
        {{ mealParseLoading ? 'A calcular...' : 'Calcular com IA' }}
      </button>

      <button
        v-if="selectedDate === localDate(today)"
        type="button"
        :disabled="suggestionLoading"
        class="flex min-h-11 w-full items-center justify-center rounded-xl border border-zinc-700 px-4 py-2.5 text-center text-sm font-medium text-zinc-300 transition hover:border-lime-300/60 hover:text-lime-200 disabled:cursor-not-allowed disabled:opacity-50"
        @click="suggestMeals"
      >
        {{ suggestionLoading ? 'A procurar opções…' : 'Sugerir refeição para fechar o dia' }}
      </button>
      <p v-if="suggestionError" role="alert" class="text-sm text-red-300">
        {{ suggestionError }}
      </p>
      <div v-if="mealSuggestions.length" class="min-w-0 space-y-3">
        <h3 class="text-sm font-semibold text-zinc-200">Sugestões para {{ selectedMeal }}</h3>
        <article
          v-for="suggestion in mealSuggestions"
          :key="suggestion.title"
          class="min-w-0 space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-3 sm:p-4"
        >
          <div class="flex min-w-0 items-start justify-between gap-3">
            <div class="min-w-0">
              <h4 class="break-words text-sm font-semibold text-zinc-100">
                {{ suggestion.title }}
              </h4>
              <ul class="mt-2 space-y-1 text-xs leading-5 text-zinc-400">
                <li
                  v-for="item in suggestion.items"
                  :key="`${item.name}-${item.grams}`"
                  class="break-words"
                >
                  {{ item.name }} · {{ formatMacro(item.grams) }} g
                </li>
              </ul>
              <p class="mt-2 text-xs tabular-nums text-zinc-500">
                {{ formatMacro(suggestionTotals(suggestion).calories, 0) }} kcal · P
                {{ formatMacro(suggestionTotals(suggestion).protein) }} g · HC
                {{ formatMacro(suggestionTotals(suggestion).carbs) }} g · G
                {{ formatMacro(suggestionTotals(suggestion).fat) }} g
              </p>
            </div>
            <button
              type="button"
              class="min-h-10 shrink-0 rounded-lg bg-lime-300 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-lime-200"
              @click="loadMealSuggestion(suggestion)"
            >
              Pré-visualizar
            </button>
          </div>
        </article>
      </div>

      <p v-if="mealParseError" role="alert" class="text-sm text-red-300">
        {{ mealParseError }}
      </p>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="min-w-0 flex-1 text-xs text-zinc-500">
          Também podes introduzir alimentos manualmente, sem ligação.
        </p>
        <button
          type="button"
          class="flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-medium text-lime-200 hover:bg-zinc-800"
          @click="addMealItem"
        >
          <Plus :size="16" /> Adicionar item
        </button>
      </div>

      <div v-if="mealItems.length" class="min-w-0 space-y-3">
        <h3 class="text-sm font-semibold text-zinc-200">Pré-visualização</h3>
        <article
          v-for="(item, index) in mealItems"
          :key="item.id"
          class="min-w-0 space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-3"
        >
          <div class="flex min-w-0 items-center gap-2">
            <label class="min-w-0 flex-1">
              <span class="sr-only">Nome do alimento {{ index + 1 }}</span>
              <input
                v-model="item.name"
                type="text"
                maxlength="120"
                placeholder="Nome do alimento"
                class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base outline-none focus:border-lime-300"
              />
            </label>
            <button
              type="button"
              :aria-label="`Remover ${item.name || `alimento ${index + 1}`}`"
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-red-400/10 hover:text-red-300"
              @click="mealItems.splice(index, 1)"
            >
              <Trash2 :size="17" />
            </button>
          </div>

          <div class="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
            <label class="min-w-0 space-y-1.5">
              <span class="text-xs text-zinc-400">Quantidade (g)</span>
              <input
                v-model.number="item.grams"
                type="number"
                inputmode="decimal"
                min="0"
                step="0.1"
                class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base tabular-nums outline-none focus:border-lime-300"
              />
            </label>
            <label class="min-w-0 space-y-1.5">
              <span class="text-xs text-zinc-400">Calorias (kcal)</span>
              <input
                v-model.number="item.calories"
                type="number"
                inputmode="decimal"
                min="0"
                step="0.1"
                class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base tabular-nums outline-none focus:border-lime-300"
              />
            </label>
            <label class="min-w-0 space-y-1.5">
              <span class="text-xs text-zinc-400">Proteína (g)</span>
              <input
                v-model.number="item.protein"
                type="number"
                inputmode="decimal"
                min="0"
                step="0.1"
                class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base tabular-nums outline-none focus:border-lime-300"
              />
            </label>
            <label class="min-w-0 space-y-1.5">
              <span class="text-xs text-zinc-400">Hidratos (g)</span>
              <input
                v-model.number="item.carbs"
                type="number"
                inputmode="decimal"
                min="0"
                step="0.1"
                class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base tabular-nums outline-none focus:border-lime-300"
              />
            </label>
            <label class="min-w-0 space-y-1.5">
              <span class="text-xs text-zinc-400">Gordura (g)</span>
              <input
                v-model.number="item.fat"
                type="number"
                inputmode="decimal"
                min="0"
                step="0.1"
                class="w-full min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base tabular-nums outline-none focus:border-lime-300"
              />
            </label>
          </div>
        </article>

        <div
          class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3"
        >
          <span class="text-sm font-semibold text-zinc-200">Total da refeição</span>
          <span class="text-sm font-semibold tabular-nums text-lime-200">
            {{ formatMacro(mealTotals.calories, 0) }} kcal · P
            {{ formatMacro(mealTotals.protein) }} g
          </span>
        </div>
        <p class="text-xs text-zinc-500">
          Hidratos {{ formatMacro(mealTotals.carbs) }} g · Gordura
          {{ formatMacro(mealTotals.fat) }} g
        </p>

        <button
          type="button"
          :disabled="!canSaveMeal"
          class="flex min-h-12 w-full items-center justify-center rounded-xl bg-lime-300 px-4 py-3 font-semibold text-zinc-950 transition hover:bg-lime-200 disabled:cursor-not-allowed disabled:opacity-50"
          @click="saveMeal"
        >
          Guardar refeição
        </button>
      </div>
    </section>

    <section aria-labelledby="food-diary-title" class="min-w-0 space-y-4">
      <div class="flex items-end justify-between gap-3">
        <div class="min-w-0">
          <h2 id="food-diary-title" class="text-xl font-semibold">Refeições do dia</h2>
          <p class="mt-1 text-sm capitalize text-zinc-500">{{ dateLabel }}</p>
        </div>
        <span class="shrink-0 text-sm text-zinc-500">
          {{ dateEntries.length }} {{ dateEntries.length === 1 ? 'registo' : 'registos' }}
        </span>
      </div>

      <div
        v-if="mealEntries.length === 0"
        class="rounded-2xl border border-dashed border-zinc-800 px-5 py-8 text-center"
      >
        <ImagePlus class="mx-auto text-zinc-600" :size="25" />
        <p class="mt-3 text-sm font-medium text-zinc-300">Ainda sem refeições registadas</p>
        <p class="mt-1 text-xs text-zinc-500">Calcula ou adiciona uma refeição para começar.</p>
      </div>

      <section
        v-for="group in mealEntries"
        :key="group.meal"
        :aria-label="group.meal"
        class="min-w-0 space-y-2"
      >
        <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1">
          <h3 class="text-sm font-semibold text-zinc-300">{{ group.meal }}</h3>
          <p class="text-xs tabular-nums text-zinc-500">
            {{ formatMacro(group.calories, 0) }} kcal · {{ formatMacro(group.protein) }} g proteína
          </p>
        </div>
        <article
          v-for="entry in group.entries"
          :key="entry.id"
          class="flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
        >
          <div class="min-w-0 flex-1">
            <h4 class="break-words font-medium">{{ entry.foodName }}</h4>
            <p class="mt-1 text-xs text-zinc-500">
              {{ formatMacro(entry.grams) }} g · {{ formatMacro(entry.calories, 0) }} kcal
            </p>
            <p class="mt-1 text-xs text-zinc-400">
              Proteína {{ formatMacro(entry.protein) }} g · Hidratos
              {{ formatMacro(entry.carbs) }} g · Gordura {{ formatMacro(entry.fat) }} g
            </p>
          </div>
          <button
            type="button"
            :aria-label="`Apagar ${entry.foodName}`"
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-red-400/10 hover:text-red-300"
            @click="deleteEntry(entry)"
          >
            <Trash2 :size="17" />
          </button>
        </article>
      </section>
    </section>

    <p
      v-if="notice"
      role="status"
      class="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-300"
    >
      {{ notice }}
    </p>
  </section>
</template>
