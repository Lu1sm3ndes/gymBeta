<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Camera,
  Check,
  ChevronDown,
  Copy,
  Heart,
  ImagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-vue-next'
import {
  MEALS,
  useNutritionStore,
  type Food,
  type FoodEntry,
  type FoodInput,
  type Meal,
  type NutritionMacro,
} from '../stores/useNutritionStore'
import { useSettingsStore } from '../../settings/stores/useSettingsStore'

const nutrition = useNutritionStore()
const settings = useSettingsStore()
const today = new Date()
const todayDate = localDate(today)
const yesterdayDate = localDate(
  new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1),
)
const selectedDate = ref(todayDate)
const query = ref('')
const selectedFoodId = ref('')
const grams = ref('')
const selectedMeal = ref<Meal>('Almoço')
const note = ref('')
const photo = ref<string | null>(null)
const photoError = ref('')
const formError = ref('')
const notice = ref('')
const foodModalOpen = ref(false)
const editingFoodId = ref<string | null>(null)
const foodError = ref('')
const foodForm = ref<FoodInput>(emptyFood())
const photoInput = ref<HTMLInputElement | null>(null)
const mealDescription = ref('')
const mealItems = ref<ParsedMealItem[]>([])
const mealParseError = ref('')
const mealParseLoading = ref(false)

interface ParsedMealItem {
  name: string
  grams: number
  gramsInput: string
  calories: number
  protein: number
  carbs: number
  fat: number
  per100g: Omit<FoodInput, 'name'>
}

function localDate(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 10)
}

function emptyFood(): FoodInput {
  return { name: '', calories: 0, protein: 0, carbs: 0, fat: 0 }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

interface ApiMealItem {
  name: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
}

function isApiMealItem(value: unknown): value is ApiMealItem {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0 &&
    typeof value.grams === 'number' &&
    Number.isFinite(value.grams) &&
    value.grams > 0 &&
    ['calories', 'protein', 'carbs', 'fat'].every(
      (key) => typeof value[key] === 'number' && Number.isFinite(value[key]) && value[key] >= 0,
    )
  )
}

const macroRows: { key: NutritionMacro; label: string; color: string }[] = [
  { key: 'calories', label: 'Calorias', color: 'bg-lime-300' },
  { key: 'protein', label: 'Proteína', color: 'bg-sky-400' },
  { key: 'carbs', label: 'Hidratos de carbono', color: 'bg-amber-400' },
  { key: 'fat', label: 'Gordura', color: 'bg-fuchsia-400' },
]
const dateEntries = computed(() =>
  nutrition.entries.filter((entry) => entry.date === selectedDate.value),
)
const yesterdayEntryCount = computed(
  () => nutrition.entries.filter((entry) => entry.date === yesterdayDate).length,
)
const totals = computed(() => ({
  calories: sumMacro(dateEntries.value, 'calories'),
  protein: sumMacro(dateEntries.value, 'protein'),
  carbs: sumMacro(dateEntries.value, 'carbs'),
  fat: sumMacro(dateEntries.value, 'fat'),
}))
const activeFood = computed(() => nutrition.foods.find((food) => food.id === selectedFoodId.value))
const gramsValue = computed(() => Number(grams.value.replace(',', '.')) || 0)
const preview = computed(() => {
  if (!activeFood.value || gramsValue.value <= 0) return null
  const factor = gramsValue.value / 100
  return {
    calories: activeFood.value.calories * factor,
    protein: activeFood.value.protein * factor,
    carbs: activeFood.value.carbs * factor,
    fat: activeFood.value.fat * factor,
  }
})
const filteredFoods = computed(() => {
  const term = query.value.trim().toLocaleLowerCase('pt-PT')
  if (!term) return nutrition.foods
  return nutrition.foods.filter((food) => food.name.toLocaleLowerCase('pt-PT').includes(term))
})
const mealEntries = computed(() =>
  MEALS.map((meal) => ({
    meal,
    entries: dateEntries.value
      .filter((entry) => entry.meal === meal)
      .sort((a, b) => a.createdAt - b.createdAt),
  })).filter((group) => group.entries.length > 0),
)
const dateLabel = computed(() => {
  if (selectedDate.value === localDate(today)) return 'Hoje'
  return new Date(`${selectedDate.value}T12:00:00`).toLocaleDateString('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
})

function sumMacro(items: FoodEntry[], key: NutritionMacro): number {
  return items.reduce((sum, item) => sum + item[key], 0)
}

function selectFood(food: Food): void {
  selectedFoodId.value = food.id
  query.value = food.name
  formError.value = ''
}

function addEntry(): void {
  formError.value = ''
  notice.value = ''
  if (!activeFood.value) {
    formError.value = 'Escolhe primeiro um alimento da lista.'
    return
  }

  const amount = gramsValue.value
  if (!Number.isFinite(amount) || amount <= 0) {
    formError.value = 'Indica uma quantidade em gramas superior a zero.'
    return
  }

  try {
    nutrition.addEntry({
      foodId: activeFood.value.id,
      date: selectedDate.value,
      meal: selectedMeal.value,
      grams: amount,
      note: note.value,
      photo: photo.value,
    })
    const foodName = activeFood.value.name
    grams.value = ''
    note.value = ''
    photo.value = null
    if (photoInput.value) photoInput.value.value = ''
    notice.value = `${foodName} adicionado ao diário.`
  } catch (error) {
    formError.value =
      error instanceof Error ? error.message : 'Não foi possível adicionar o registo.'
  }
}

function duplicateEntry(entry: FoodEntry): void {
  try {
    const duplicate = nutrition.duplicateEntry(entry.id)
    notice.value = `${duplicate.foodName} duplicado no diário.`
  } catch (error) {
    notice.value = error instanceof Error ? error.message : 'Não foi possível duplicar o registo.'
  }
}

function deleteEntry(entry: FoodEntry): void {
  nutrition.removeEntry(entry.id)
  notice.value = `${entry.foodName} removido do diário.`
}

async function handlePhoto(event: Event): Promise<void> {
  photoError.value = ''
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return

  const file = input.files?.[0]
  if (!file) return
  if (!file.type.startsWith('image/')) {
    photoError.value = 'Seleciona um ficheiro de imagem.'
    input.value = ''
    return
  }

  try {
    const image = await loadImage(file)
    const scale = Math.min(1, 360 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Não foi possível preparar a imagem.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    let quality = 0.72
    let compressed = canvas.toDataURL('image/jpeg', quality)
    while (compressed.length > 180_000 && quality > 0.35) {
      quality -= 0.1
      compressed = canvas.toDataURL('image/jpeg', quality)
    }
    if (compressed.length > 180_000) {
      throw new Error('A imagem ainda é demasiado grande. Escolhe outra fotografia.')
    }
    photo.value = compressed
  } catch (error) {
    photoError.value =
      error instanceof Error ? error.message : 'Não foi possível carregar a imagem.'
    input.value = ''
  }
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Não foi possível ler a fotografia.'))
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Formato de fotografia inválido.'))
        return
      }

      const image = new Image()
      image.onerror = () => reject(new Error('Não foi possível abrir a fotografia.'))
      image.onload = () => resolve(image)
      image.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}

function openNewFood(): void {
  editingFoodId.value = null
  foodForm.value = emptyFood()
  foodError.value = ''
  mealDescription.value = ''
  mealItems.value = []
  mealParseError.value = ''
  foodModalOpen.value = true
}

async function calculateMeal(): Promise<void> {
  mealParseError.value = ''
  mealItems.value = []
  const text = mealDescription.value.trim()
  if (!text) {
    mealParseError.value = 'Descreve o que comeste antes de calcular.'
    return
  }

  mealParseLoading.value = true
  try {
    const response = await fetch('/api/parse-meal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, mealType: selectedMeal.value }),
    })
    let result: unknown
    try {
      result = await response.json()
    } catch {
      throw new Error('O servidor devolveu uma resposta inválida. Tenta novamente.')
    }

    if (!response.ok) {
      const error =
        isRecord(result) && typeof result.error === 'string'
          ? result.error
          : 'Não foi possível calcular a refeição.'
      throw new Error(error)
    }

    if (!isRecord(result) || !Array.isArray(result.items) || !result.items.every(isApiMealItem)) {
      throw new Error('A resposta da IA não contém alimentos válidos.')
    }

    mealItems.value = result.items.map((item) => {
      const per100g = {
        calories: (item.calories * 100) / item.grams,
        protein: (item.protein * 100) / item.grams,
        carbs: (item.carbs * 100) / item.grams,
        fat: (item.fat * 100) / item.grams,
      }
      return {
        name: item.name,
        grams: item.grams,
        gramsInput: String(item.grams),
        calories: item.calories,
        protein: item.protein,
        carbs: item.carbs,
        fat: item.fat,
        per100g,
      }
    })
  } catch (error) {
    mealParseError.value =
      error instanceof Error ? error.message : 'Não foi possível calcular a refeição.'
  } finally {
    mealParseLoading.value = false
  }
}

function updateMealItemGrams(item: ParsedMealItem, event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return

  item.gramsInput = input.value
  const grams = Number(input.value.replace(',', '.'))
  if (!Number.isFinite(grams) || grams <= 0) {
    item.grams = 0
    item.calories = 0
    item.protein = 0
    item.carbs = 0
    item.fat = 0
    return
  }

  item.grams = grams
  item.calories = (item.per100g.calories * grams) / 100
  item.protein = (item.per100g.protein * grams) / 100
  item.carbs = (item.per100g.carbs * grams) / 100
  item.fat = (item.per100g.fat * grams) / 100
}

function saveMealItems(): void {
  mealParseError.value = ''
  if (!mealItems.value.length || mealItems.value.some((item) => item.grams <= 0)) {
    mealParseError.value = 'Confirma uma quantidade em gramas superior a zero para cada alimento.'
    return
  }

  try {
    for (const item of mealItems.value) {
      const food = nutrition.addFood({
        name: item.name,
        ...item.per100g,
      })
      nutrition.addEntry({
        foodId: food.id,
        date: selectedDate.value,
        meal: selectedMeal.value,
        grams: item.grams,
      })
    }
    notice.value = `${mealItems.value.length} ${mealItems.value.length === 1 ? 'alimento adicionado' : 'alimentos adicionados'} ao diário.`
    mealItems.value = []
    mealDescription.value = ''
    foodModalOpen.value = false
  } catch (error) {
    mealParseError.value =
      error instanceof Error ? error.message : 'Não foi possível guardar a refeição.'
  }
}

function openEditFood(food: Food): void {
  editingFoodId.value = food.id
  foodForm.value = {
    name: food.name,
    calories: food.calories,
    protein: food.protein,
    carbs: food.carbs,
    fat: food.fat,
  }
  foodError.value = ''
  foodModalOpen.value = true
}

function saveFood(): void {
  foodError.value = ''
  try {
    if (editingFoodId.value) {
      nutrition.updateFood(editingFoodId.value, foodForm.value)
      if (selectedFoodId.value === editingFoodId.value) query.value = foodForm.value.name.trim()
      notice.value = 'Alimento atualizado.'
    } else {
      const food = nutrition.addFood(foodForm.value)
      selectFood(food)
      notice.value = 'Alimento adicionado ao catálogo.'
    }
    foodModalOpen.value = false
  } catch (error) {
    foodError.value =
      error instanceof Error ? error.message : 'Não foi possível guardar o alimento.'
  }
}

function deleteFood(food: Food): void {
  if (!food.custom) return
  nutrition.removeFood(food.id)
  if (selectedFoodId.value === food.id) {
    selectedFoodId.value = ''
    query.value = ''
  }
  notice.value = `${food.name} removido do catálogo.`
  foodModalOpen.value = false
}

function deleteEditingFood(): void {
  const food = nutrition.foods.find((item) => item.id === editingFoodId.value)
  if (food) deleteFood(food)
}

function clearPhoto(): void {
  photo.value = null
  if (photoInput.value) photoInput.value.value = ''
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

function repeatYesterday(): void {
  const copied = nutrition.repeatEntries(yesterdayDate, todayDate)
  if (!copied) {
    notice.value = 'Não há refeições registadas ontem para repetir.'
    return
  }
  selectedDate.value = todayDate
  notice.value = `${copied} ${copied === 1 ? 'registo copiado' : 'registos copiados'} de ontem para hoje.`
}
</script>

<template>
  <section class="space-y-6">
    <header class="flex items-start justify-between gap-3">
      <div>
        <p class="text-sm font-medium text-lime-300">Nutrição</p>
        <h1 class="mt-1 text-3xl font-semibold tracking-tight">Diário alimentar</h1>
        <p class="mt-2 text-sm text-zinc-500">Acompanha o que comes, uma refeição de cada vez.</p>
      </div>
      <button
        type="button"
        class="mt-1 flex h-11 shrink-0 items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-300"
        @click="openNewFood"
      >
        <Plus :size="17" />
        Alimento
      </button>
    </header>

    <section
      aria-labelledby="daily-summary-title"
      class="space-y-4 rounded-3xl border border-zinc-800 bg-zinc-900 p-5"
    >
      <div class="flex items-center justify-between gap-3">
        <div>
          <h2 id="daily-summary-title" class="text-lg font-semibold">Resumo diário</h2>
          <p class="mt-1 text-sm capitalize text-zinc-500">{{ dateLabel }}</p>
        </div>
        <label class="relative">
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

      <div
        class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5"
      >
        <p class="text-xs text-zinc-400">
          Restantes em {{ dateLabel }}:
          <strong class="text-zinc-200"
            >{{ formatMacro(remainingMacro('calories'), 0) }} kcal</strong
          >
          ·
          <strong class="text-zinc-200"
            >{{ formatMacro(remainingMacro('protein')) }} g proteína</strong
          >
        </p>
        <button
          type="button"
          :disabled="!yesterdayEntryCount"
          class="min-h-11 rounded-lg bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
          @click="repeatYesterday"
        >
          Repetir refeições de ontem
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div v-for="macro in macroRows" :key="macro.key" class="rounded-2xl bg-zinc-950 p-3.5">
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
      aria-labelledby="quick-entry-title"
      class="space-y-4 rounded-3xl border border-zinc-800 bg-zinc-900 p-5"
    >
      <div>
        <h2 id="quick-entry-title" class="text-lg font-semibold">Registo rápido</h2>
        <p class="mt-1 text-sm text-zinc-500">Escolhe o alimento e pesa a porção em gramas.</p>
      </div>

      <div class="space-y-2">
        <label for="food-search" class="text-sm font-medium text-zinc-300">Alimento</label>
        <div class="relative">
          <Search class="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" :size="18" />
          <input
            id="food-search"
            v-model="query"
            type="search"
            autocomplete="off"
            placeholder="Pesquisar alimento..."
            class="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-3.5 pl-11 pr-4 text-base outline-none placeholder:text-zinc-600 focus:border-lime-300"
            @input="selectedFoodId = ''"
          />
        </div>
        <ul
          v-if="query && !activeFood"
          class="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 p-2"
        >
          <li v-for="food in filteredFoods" :key="food.id">
            <button
              type="button"
              class="flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm hover:bg-zinc-900"
              @click="selectFood(food)"
            >
              {{ food.name }}
              <span class="text-xs text-zinc-500"
                >{{ formatMacro(food.calories, 0) }} kcal/100g</span
              >
            </button>
          </li>
          <li v-if="filteredFoods.length === 0" class="px-3 py-2 text-sm text-zinc-500">
            Não encontrámos alimentos.
          </li>
        </ul>
        <div
          v-if="activeFood"
          class="flex items-center justify-between gap-3 rounded-xl bg-zinc-950 px-3.5 py-3"
        >
          <div class="min-w-0">
            <p class="truncate text-sm font-medium">{{ activeFood.name }}</p>
            <p class="mt-0.5 text-xs text-zinc-500">Valores por 100 g</p>
          </div>
          <button
            type="button"
            :aria-label="activeFood.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'"
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full p-2 text-zinc-500 hover:text-pink-300"
            @click="nutrition.toggleFavorite(activeFood.id)"
          >
            <Heart
              :size="18"
              :fill="activeFood.favorite ? 'currentColor' : 'none'"
              :class="activeFood.favorite ? 'text-pink-300' : ''"
            />
          </button>
        </div>
      </div>

      <div v-if="nutrition.favorites.length || nutrition.recentFoods.length" class="space-y-3">
        <div v-if="nutrition.favorites.length">
          <p class="mb-2 text-xs font-medium text-zinc-500">Favoritos</p>
          <div class="flex gap-2 overflow-x-auto pb-1">
            <button
              v-for="food in nutrition.favorites"
              :key="food.id"
              type="button"
              class="min-h-11 shrink-0 rounded-full border border-zinc-800 px-3 py-2 text-xs text-zinc-300 hover:border-lime-300"
              @click="selectFood(food)"
            >
              <Heart class="mr-1 inline text-pink-300" :size="12" />{{ food.name }}
            </button>
          </div>
        </div>
        <div v-if="nutrition.recentFoods.length">
          <p class="mb-2 text-xs font-medium text-zinc-500">Recentes</p>
          <div class="flex gap-2 overflow-x-auto pb-1">
            <button
              v-for="food in nutrition.recentFoods"
              :key="food.id"
              type="button"
              class="min-h-11 shrink-0 rounded-full border border-zinc-800 px-3 py-2 text-xs text-zinc-300 hover:border-lime-300"
              @click="selectFood(food)"
            >
              {{ food.name }}
            </button>
          </div>
        </div>
      </div>

      <label class="block space-y-2">
        <span class="text-sm font-medium text-zinc-300">Quantidade pesada</span>
        <span
          class="flex items-baseline gap-2 rounded-2xl border border-zinc-800 bg-zinc-950 px-4 py-2 focus-within:border-lime-300"
        >
          <input
            v-model="grams"
            type="text"
            inputmode="decimal"
            pattern="[0-9]*[.,]?[0-9]*"
            placeholder="0"
            aria-label="Quantidade em gramas"
            class="min-w-0 flex-1 bg-transparent py-2 text-4xl font-semibold tabular-nums outline-none placeholder:text-zinc-700"
          />
          <span class="text-lg text-zinc-500">g</span>
        </span>
      </label>

      <label class="block space-y-2">
        <span class="text-sm font-medium text-zinc-300">Refeição</span>
        <select
          v-model="selectedMeal"
          class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3.5 text-base outline-none focus:border-lime-300"
        >
          <option v-for="meal in MEALS" :key="meal" :value="meal">{{ meal }}</option>
        </select>
      </label>

      <div v-if="preview" class="rounded-2xl border border-lime-300/20 bg-lime-300/5 p-4">
        <div class="flex items-center justify-between">
          <p class="text-sm font-medium text-lime-200">Estimativa da porção</p>
          <p class="text-lg font-semibold text-lime-200">
            {{ formatMacro(preview.calories, 0) }} kcal
          </p>
        </div>
        <div class="mt-3 grid grid-cols-3 gap-2 text-xs text-zinc-400">
          <span
            >Proteína <b class="text-zinc-200">{{ formatMacro(preview.protein) }} g</b></span
          >
          <span
            >Hidratos <b class="text-zinc-200">{{ formatMacro(preview.carbs) }} g</b></span
          >
          <span
            >Gordura <b class="text-zinc-200">{{ formatMacro(preview.fat) }} g</b></span
          >
        </div>
      </div>

      <div class="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
        <label class="block space-y-2">
          <span class="text-sm font-medium text-zinc-300">
            Nota <span class="font-normal text-zinc-600">(opcional)</span>
          </span>
          <textarea
            v-model="note"
            rows="2"
            maxlength="240"
            placeholder="Ex.: com molho, refeição fora..."
            class="w-full resize-none rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-sm outline-none placeholder:text-zinc-600 focus:border-lime-300"
          />
        </label>
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <button
              type="button"
              class="flex min-h-11 items-center gap-2 rounded-xl border border-zinc-800 px-3 py-2.5 text-sm text-zinc-300 hover:border-zinc-700"
              @click="photoInput?.click()"
            >
              <Camera :size="17" /> {{ photo ? 'Trocar foto' : 'Adicionar foto' }}
            </button>
            <span v-if="photo" class="text-xs text-lime-300">
              <Check class="mr-1 inline" :size="14" /> Miniatura pronta
            </span>
          </div>
          <button
            v-if="photo"
            type="button"
            aria-label="Remover fotografia"
            class="flex h-11 w-11 items-center justify-center rounded-full p-2 text-zinc-500 hover:text-red-300"
            @click="clearPhoto"
          >
            <X :size="16" />
          </button>
          <input
            ref="photoInput"
            type="file"
            accept="image/*"
            class="hidden"
            @change="handlePhoto"
          />
        </div>
        <p v-if="photoError" role="alert" class="text-xs text-red-300">{{ photoError }}</p>
        <img
          v-if="photo"
          :src="photo"
          alt="Pré-visualização da fotografia da refeição"
          class="h-28 w-28 rounded-xl object-cover"
        />
      </div>

      <p v-if="formError" role="alert" class="text-sm text-red-300">{{ formError }}</p>
      <button
        type="button"
        class="w-full rounded-xl bg-lime-300 px-4 py-4 font-semibold text-zinc-950 transition hover:bg-lime-200"
        @click="addEntry"
      >
        Adicionar ao diário
      </button>
    </section>

    <section aria-labelledby="food-diary-title" class="space-y-4">
      <div class="flex items-end justify-between">
        <div>
          <h2 id="food-diary-title" class="text-xl font-semibold">Diário</h2>
          <p class="mt-1 text-sm capitalize text-zinc-500">{{ dateLabel }}</p>
        </div>
        <span class="text-sm text-zinc-500">
          {{ dateEntries.length }} {{ dateEntries.length === 1 ? 'registo' : 'registos' }}
        </span>
      </div>

      <div
        v-if="mealEntries.length === 0"
        class="rounded-2xl border border-dashed border-zinc-800 px-5 py-8 text-center"
      >
        <ImagePlus class="mx-auto text-zinc-600" :size="25" />
        <p class="mt-3 text-sm font-medium text-zinc-300">Ainda sem registos</p>
        <p class="mt-1 text-xs text-zinc-500">
          Adiciona a primeira refeição para acompanhar o teu dia.
        </p>
      </div>

      <section
        v-for="group in mealEntries"
        :key="group.meal"
        :aria-label="group.meal"
        class="space-y-2"
      >
        <h3 class="px-1 text-sm font-semibold text-zinc-300">{{ group.meal }}</h3>
        <article
          v-for="entry in group.entries"
          :key="entry.id"
          class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <h4 class="truncate font-medium">{{ entry.foodName }}</h4>
              <p class="mt-1 text-xs text-zinc-500">
                {{ formatMacro(entry.grams) }} g · {{ formatMacro(entry.calories, 0) }} kcal
              </p>
            </div>
            <div class="flex shrink-0">
              <button
                type="button"
                :aria-label="`Duplicar ${entry.foodName}`"
                class="flex h-11 w-11 items-center justify-center rounded-lg p-2 text-zinc-500 hover:bg-zinc-800 hover:text-lime-300"
                @click="duplicateEntry(entry)"
              >
                <Copy :size="16" />
              </button>
              <button
                type="button"
                :aria-label="`Apagar ${entry.foodName}`"
                class="flex h-11 w-11 items-center justify-center rounded-lg p-2 text-zinc-500 hover:bg-red-400/10 hover:text-red-300"
                @click="deleteEntry(entry)"
              >
                <Trash2 :size="16" />
              </button>
            </div>
          </div>
          <div class="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-400">
            <span>Prot. {{ formatMacro(entry.protein) }} g</span>
            <span>Hidr. {{ formatMacro(entry.carbs) }} g</span>
            <span>Gord. {{ formatMacro(entry.fat) }} g</span>
          </div>
          <p v-if="entry.note" class="mt-3 text-sm text-zinc-400">{{ entry.note }}</p>
          <img
            v-if="entry.photo"
            :src="entry.photo"
            :alt="`Fotografia de ${entry.foodName}`"
            class="mt-3 h-24 w-24 rounded-xl object-cover"
          />
        </article>
      </section>
    </section>

    <section aria-labelledby="food-catalog-title" class="space-y-3">
      <div class="flex items-center justify-between">
        <div>
          <h2 id="food-catalog-title" class="text-lg font-semibold">Catálogo de alimentos</h2>
          <p class="mt-1 text-xs text-zinc-500">Valores nutricionais por 100 g</p>
        </div>
        <button
          type="button"
          class="flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-lime-300"
          @click="openNewFood"
        >
          <Plus :size="16" /> Novo
        </button>
      </div>
      <div class="divide-y divide-zinc-800 rounded-2xl border border-zinc-800 bg-zinc-900">
        <div
          v-for="food in nutrition.foods"
          :key="food.id"
          class="flex items-center justify-between gap-3 px-4 py-3"
        >
          <button type="button" class="min-h-11 min-w-0 flex-1 text-left" @click="selectFood(food)">
            <span class="block truncate text-sm font-medium">{{ food.name }}</span>
            <span class="mt-1 block text-xs text-zinc-500">
              {{ formatMacro(food.calories, 0) }} kcal · P {{ formatMacro(food.protein) }} · H
              {{ formatMacro(food.carbs) }} · G {{ formatMacro(food.fat) }}
            </span>
          </button>
          <div class="flex shrink-0">
            <button
              type="button"
              :aria-label="
                food.favorite
                  ? `Remover ${food.name} dos favoritos`
                  : `Adicionar ${food.name} aos favoritos`
              "
              class="flex h-11 w-11 items-center justify-center rounded-lg p-2 text-zinc-500 hover:text-pink-300"
              @click="nutrition.toggleFavorite(food.id)"
            >
              <Heart
                :size="16"
                :fill="food.favorite ? 'currentColor' : 'none'"
                :class="food.favorite ? 'text-pink-300' : ''"
              />
            </button>
            <button
              type="button"
              :aria-label="`Editar ${food.name}`"
              class="flex h-11 w-11 items-center justify-center rounded-lg p-2 text-zinc-500 hover:text-lime-300"
              @click="openEditFood(food)"
            >
              <Pencil :size="16" />
            </button>
          </div>
        </div>
      </div>
    </section>

    <p
      v-if="notice"
      role="status"
      class="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-300"
    >
      {{ notice }}
    </p>

    <Teleport to="body">
      <div
        v-if="foodModalOpen"
        class="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
        @click.self="foodModalOpen = false"
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="food-modal-title"
          class="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl"
        >
          <div class="mb-5 flex items-center justify-between">
            <div>
              <h2 id="food-modal-title" class="text-xl font-semibold">
                {{ editingFoodId ? 'Editar alimento' : 'Novo alimento' }}
              </h2>
              <p class="mt-1 text-sm text-zinc-500">Valores nutricionais por 100 g.</p>
            </div>
            <button
              type="button"
              aria-label="Fechar"
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full p-2 text-zinc-500 hover:bg-zinc-800"
              @click="foodModalOpen = false"
            >
              <X :size="20" />
            </button>
          </div>
          <div
            v-if="!editingFoodId"
            class="mb-5 space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
          >
            <label for="meal-description" class="block text-sm font-medium text-zinc-300">
              Descreve o que comeste
            </label>
            <textarea
              id="meal-description"
              v-model="mealDescription"
              rows="3"
              maxlength="2000"
              placeholder="Ex.: 180g peito de frango grelhado, 150g arroz branco"
              class="w-full resize-y rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-3 text-base outline-none placeholder:text-zinc-600 focus:border-lime-300"
            />
            <button
              type="button"
              :disabled="mealParseLoading"
              class="flex min-h-12 w-full items-center justify-center rounded-xl bg-lime-300 px-4 py-3 text-center font-semibold text-zinc-950 disabled:cursor-wait disabled:opacity-60"
              @click="calculateMeal"
            >
              {{ mealParseLoading ? 'A calcular...' : 'Calcular com IA' }}
            </button>
            <p v-if="mealParseError" role="alert" class="text-sm text-red-300">
              {{ mealParseError }}
            </p>
            <div v-if="mealItems.length" class="space-y-3">
              <article
                v-for="(item, index) in mealItems"
                :key="`${item.name}-${index}`"
                class="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-3"
              >
                <div class="flex min-w-0 items-center gap-2">
                  <p class="min-w-0 flex-1 break-words text-sm font-medium">{{ item.name }}</p>
                  <label
                    class="flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 px-2"
                  >
                    <input
                      v-model="item.gramsInput"
                      type="text"
                      inputmode="decimal"
                      aria-label="Quantidade em gramas"
                      class="w-16 bg-transparent py-2 text-right text-sm tabular-nums outline-none"
                      @input="updateMealItemGrams(item, $event)"
                    />
                    <span class="text-xs text-zinc-500">g</span>
                  </label>
                  <button
                    type="button"
                    :aria-label="`Remover ${item.name}`"
                    class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-red-400/10 hover:text-red-300"
                    @click="mealItems.splice(index, 1)"
                  >
                    <Trash2 :size="17" />
                  </button>
                </div>
                <div class="grid grid-cols-2 gap-2 text-xs text-zinc-400 sm:grid-cols-4">
                  <span>{{ formatMacro(item.calories, 0) }} kcal</span>
                  <span>Proteína {{ formatMacro(item.protein) }} g</span>
                  <span>Hidratos {{ formatMacro(item.carbs) }} g</span>
                  <span>Gordura {{ formatMacro(item.fat) }} g</span>
                </div>
              </article>
              <button
                type="button"
                :disabled="mealItems.some((item) => item.grams <= 0)"
                class="min-h-12 w-full rounded-xl border border-lime-300/30 px-4 py-3 font-semibold text-lime-200 disabled:cursor-not-allowed disabled:opacity-50"
                @click="saveMealItems"
              >
                Guardar refeição no diário
              </button>
            </div>
          </div>
          <form class="space-y-4" @submit.prevent="saveFood">
            <label class="block space-y-2">
              <span class="text-sm text-zinc-300">Nome do alimento</span>
              <input
                v-model="foodForm.name"
                required
                maxlength="80"
                class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 outline-none focus:border-lime-300"
              />
            </label>
            <div class="grid grid-cols-2 gap-3">
              <label v-for="macro in macroRows" :key="macro.key" class="space-y-2">
                <span class="block text-sm text-zinc-300">
                  {{ macro.label }}
                  <span class="text-zinc-600">{{
                    macro.key === 'calories' ? '(kcal)' : '(g)'
                  }}</span>
                </span>
                <input
                  v-model.number="foodForm[macro.key]"
                  type="number"
                  inputmode="decimal"
                  min="0"
                  step="0.1"
                  required
                  class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 outline-none focus:border-lime-300"
                />
              </label>
            </div>
            <p v-if="foodError" role="alert" class="text-sm text-red-300">{{ foodError }}</p>
            <div class="flex gap-3 pt-1">
              <button
                v-if="
                  editingFoodId && nutrition.foods.find((food) => food.id === editingFoodId)?.custom
                "
                type="button"
                class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-red-400/20 px-4 py-3 text-sm text-red-300"
                @click="deleteEditingFood"
              >
                <Trash2 :size="16" /> Apagar
              </button>
              <button
                type="submit"
                class="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-lime-300 px-4 py-3 font-semibold text-zinc-950"
              >
                <Check :size="17" /> Guardar
              </button>
            </div>
          </form>
        </section>
      </div>
    </Teleport>
  </section>
</template>
