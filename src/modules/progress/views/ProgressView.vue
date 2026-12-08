<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Check,
  ImagePlus,
  Pencil,
  Plus,
  Scale,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-vue-next'
import { useSettingsStore } from '../../settings/stores/useSettingsStore'
import {
  useProgressStore,
  type ProgressCategory,
  type ProgressGoal,
} from '../stores/useProgressStore'

const progress = useProgressStore()
const settings = useSettingsStore()
const categories: ProgressCategory[] = ['Ginásio', 'Universidade', 'Geral']
const today = new Date()
const todayString = [
  today.getFullYear(),
  String(today.getMonth() + 1).padStart(2, '0'),
  String(today.getDate()).padStart(2, '0'),
].join('-')

const weighInDate = ref(todayString)
const weighInWeight = ref('')
const weighInBodyFat = ref('')
const weighInMuscleMass = ref('')
const weighInNote = ref('')
const weighInPhoto = ref<string | null>(null)
const editingWeighInId = ref<string | null>(null)
const weighInError = ref('')
const isCompressingPhoto = ref(false)

const isGoalFormOpen = ref(false)
const editingGoalId = ref<string | null>(null)
const goalTitle = ref('')
const goalCategory = ref<ProgressCategory>('Ginásio')
const goalType = ref<'numeric' | 'milestones'>('numeric')
const goalCurrentValue = ref('0')
const goalTargetValue = ref('')
const goalMilestonesText = ref('')
const goalError = ref('')

const sortedWeighIns = computed(() =>
  [...progress.weighIns].sort((a, b) => a.date.localeCompare(b.date)),
)
const historyWeighIns = computed(() =>
  [...sortedWeighIns.value].reverse(),
)
const currentWeight = computed(() => settings.currentWeight)
const initialWeight = computed(() => sortedWeighIns.value[0]?.weight ?? null)
const weightDifference = computed(() =>
  currentWeight.value !== null && initialWeight.value !== null
    ? currentWeight.value - initialWeight.value
    : null,
)
const remainingToTarget = computed(() =>
  currentWeight.value !== null && settings.targetWeight !== null
    ? Math.abs(currentWeight.value - settings.targetWeight)
    : null,
)

const chartPoints = computed(() => {
  const entries = sortedWeighIns.value
  if (!entries.length) return []
  const weights = entries.map((entry) => entry.weight)
  const min = Math.min(...weights)
  const max = Math.max(...weights)
  const range = max - min
  return entries.map((entry, index) => ({
    id: entry.id,
    x: entries.length === 1 ? 160 : 12 + (index / (entries.length - 1)) * 296,
    y: range === 0 ? 70 : 128 - ((entry.weight - min) / range) * 112,
  }))
})
const chartPolyline = computed(() =>
  chartPoints.value.map((point) => `${point.x},${point.y}`).join(' '),
)
const weeklyAveragePoints = computed(() => {
  const entries = sortedWeighIns.value
  if (!entries.length) return []

  const weights = entries.map((entry) => entry.weight)
  const min = Math.min(...weights)
  const range = Math.max(...weights) - min
  return entries.map((entry, index) => {
    const windowStart = new Date(`${entry.date}T00:00:00`)
    windowStart.setDate(windowStart.getDate() - 6)
    const average = entries
      .filter((item) => {
        const date = new Date(`${item.date}T00:00:00`)
        return date >= windowStart && item.date <= entry.date
      })
      .reduce((sum, item, _, window) => sum + item.weight / window.length, 0)
    return {
      id: entry.id,
      x: entries.length === 1 ? 160 : 12 + (index / (entries.length - 1)) * 296,
      y: range === 0 ? 70 : 128 - ((average - min) / range) * 112,
    }
  })
})
const weeklyAveragePolyline = computed(() =>
  weeklyAveragePoints.value.map((point) => `${point.x},${point.y}`).join(' '),
)

function parseOptionalNumber(value: string): number | null {
  if (!value.trim()) return null
  const parsed = Number(value.replace(',', '.'))
  if (!Number.isFinite(parsed)) throw new Error('Usa um valor numérico válido.')
  return parsed
}

function formatWeight(weight: number | null): string {
  return weight === null
    ? '—'
    : new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 1 }).format(weight)
}

function formatDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('pt-PT', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function resetWeighInForm(): void {
  editingWeighInId.value = null
  weighInDate.value = todayString
  weighInWeight.value = ''
  weighInBodyFat.value = ''
  weighInMuscleMass.value = ''
  weighInNote.value = ''
  weighInPhoto.value = null
  weighInError.value = ''
}

function syncCurrentWeight(): void {
  const latest = [...progress.weighIns].sort((a, b) => b.date.localeCompare(a.date))[0]
  settings.currentWeight = latest?.weight ?? null
}

function saveWeighIn(): void {
  weighInError.value = ''
  try {
    const weight = parseOptionalNumber(weighInWeight.value)
    if (weight === null) throw new Error('Indica o peso em quilogramas.')
    const input = {
      date: weighInDate.value,
      weight,
      bodyFat: parseOptionalNumber(weighInBodyFat.value),
      muscleMass: parseOptionalNumber(weighInMuscleMass.value),
      note: weighInNote.value,
      photo: weighInPhoto.value,
    }

    if (editingWeighInId.value) {
      progress.updateWeighIn(editingWeighInId.value, input)
    } else {
      progress.addWeighIn(input)
    }
    syncCurrentWeight()
    resetWeighInForm()
  } catch (error) {
    weighInError.value =
      error instanceof Error ? error.message : 'Não foi possível guardar a pesagem.'
  }
}

function editWeighIn(id: string): void {
  const entry = progress.weighIns.find((item) => item.id === id)
  if (!entry) return
  editingWeighInId.value = entry.id
  weighInDate.value = entry.date
  weighInWeight.value = String(entry.weight)
  weighInBodyFat.value = entry.bodyFat === null ? '' : String(entry.bodyFat)
  weighInMuscleMass.value = entry.muscleMass === null ? '' : String(entry.muscleMass)
  weighInNote.value = entry.note
  weighInPhoto.value = entry.photo
  weighInError.value = ''
  document.getElementById('weigh-in-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function removeWeighIn(id: string): void {
  progress.removeWeighIn(id)
  syncCurrentWeight()
  if (editingWeighInId.value === id) resetWeighInForm()
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Não foi possível abrir esta imagem. Tenta outro ficheiro.'))
    }
    image.src = url
  })
}

async function compressPhoto(event: Event): Promise<void> {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  const file = input.files?.[0]
  if (!file) return
  weighInError.value = ''
  if (!file.type.startsWith('image/')) {
    weighInError.value = 'Seleciona um ficheiro de imagem.'
    input.value = ''
    return
  }

  isCompressingPhoto.value = true
  try {
    const image = await loadImage(file)
    const maxDimension = 1400
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Não foi possível comprimir a imagem neste dispositivo.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const compressedPhoto = await new Promise<string>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Não foi possível comprimir a imagem selecionada.'))
            return
          }
          const reader = new FileReader()
          reader.onload = () =>
            typeof reader.result === 'string'
              ? resolve(reader.result)
              : reject(new Error('Não foi possível ler a imagem comprimida.'))
          reader.onerror = () => reject(new Error('Não foi possível ler a imagem comprimida.'))
          reader.readAsDataURL(blob)
        },
        'image/jpeg',
        0.76,
      )
    })
    weighInPhoto.value = compressedPhoto
  } catch (error) {
    weighInError.value =
      error instanceof Error ? error.message : 'Não foi possível processar a imagem.'
  } finally {
    isCompressingPhoto.value = false
    input.value = ''
  }
}

function resetGoalForm(): void {
  isGoalFormOpen.value = false
  editingGoalId.value = null
  goalTitle.value = ''
  goalCategory.value = 'Ginásio'
  goalType.value = 'numeric'
  goalCurrentValue.value = '0'
  goalTargetValue.value = ''
  goalMilestonesText.value = ''
  goalError.value = ''
}

function editGoal(goal: ProgressGoal): void {
  editingGoalId.value = goal.id
  goalTitle.value = goal.title
  goalCategory.value = goal.category
  goalType.value = goal.type
  goalCurrentValue.value = String(goal.currentValue)
  goalTargetValue.value = String(goal.targetValue)
  goalMilestonesText.value = goal.milestones.map((milestone) => milestone.title).join('\n')
  goalError.value = ''
  isGoalFormOpen.value = true
}

function saveGoal(): void {
  goalError.value = ''
  try {
    const input = {
      title: goalTitle.value,
      category: goalCategory.value,
      type: goalType.value,
      currentValue: parseOptionalNumber(goalCurrentValue.value) ?? 0,
      targetValue: parseOptionalNumber(goalTargetValue.value) ?? 0,
      milestones: goalMilestonesText.value
        .split(/\r?\n/)
        .map((title) => title.trim())
        .filter(Boolean)
        .map((title) => ({ title, completed: false })),
    }
    if (editingGoalId.value) progress.updateGoal(editingGoalId.value, input)
    else progress.addGoal(input)
    resetGoalForm()
  } catch (error) {
    goalError.value =
      error instanceof Error ? error.message : 'Não foi possível guardar o objetivo.'
  }
}

function isGoalComplete(goal: ProgressGoal): boolean {
  if (goal.completed) return true
  if (goal.type === 'numeric') return goal.currentValue >= goal.targetValue
  return goal.milestones.length > 0 && goal.milestones.every((milestone) => milestone.completed)
}

function goalProgress(goal: ProgressGoal): number {
  if (goal.type === 'milestones') {
    return goal.milestones.length
      ? (goal.milestones.filter((milestone) => milestone.completed).length /
          goal.milestones.length) *
          100
      : 0
  }
  return goal.targetValue > 0
    ? Math.min(100, (goal.currentValue / goal.targetValue) * 100)
    : 0
}
</script>

<template>
  <section class="space-y-7">
    <header>
      <p class="text-sm font-medium text-zinc-500">Acompanha o teu percurso</p>
      <h1 class="mt-1 text-3xl font-semibold tracking-tight">Progresso</h1>
      <p class="mt-2 text-sm text-zinc-500">Pequenos passos, consistência e metas à tua medida.</p>
    </header>

    <section aria-labelledby="weight-summary-title" class="space-y-3">
      <div class="flex items-center gap-2">
        <Scale class="text-lime-300" :size="19" />
        <h2 id="weight-summary-title" class="text-lg font-semibold">Evolução do peso</h2>
      </div>
      <div class="rounded-3xl border border-zinc-800 bg-zinc-900 p-5">
        <div class="grid grid-cols-2 gap-4">
          <div class="col-span-2 rounded-2xl bg-zinc-950 p-4">
            <p class="text-sm text-zinc-500">Peso atual</p>
            <p class="mt-1 text-3xl font-semibold">
              {{ formatWeight(currentWeight) }} <span class="text-base text-zinc-500">kg</span>
            </p>
          </div>
          <div class="rounded-2xl bg-zinc-950 p-4">
            <p class="text-xs text-zinc-500">Desde o registo inicial</p>
            <p class="mt-2 flex items-center gap-1 text-lg font-semibold">
              <component
                :is="(weightDifference ?? 0) <= 0 ? TrendingDown : TrendingUp"
                v-if="weightDifference !== null && weightDifference !== 0"
                :size="17"
                class="text-lime-300"
              />
              {{ weightDifference === null ? '—' : `${weightDifference > 0 ? '+' : ''}${formatWeight(weightDifference)} kg` }}
            </p>
          </div>
          <div class="rounded-2xl bg-zinc-950 p-4">
            <p class="text-xs text-zinc-500">Falta para o peso-alvo</p>
            <p class="mt-2 text-lg font-semibold">
              {{ remainingToTarget === null ? '—' : `${formatWeight(remainingToTarget)} kg` }}
            </p>
            <p v-if="settings.targetWeight !== null" class="mt-1 text-xs text-zinc-600">
              Alvo: {{ formatWeight(settings.targetWeight) }} kg
            </p>
          </div>
        </div>

        <div class="mt-5">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold">Histórico de pesagens</h3>
            <span class="text-xs text-zinc-500">
              {{ progress.weighIns.length }}
              {{ progress.weighIns.length === 1 ? 'registo' : 'registos' }}
            </span>
          </div>
          <div
            v-if="chartPoints.length"
            class="mt-3 overflow-hidden rounded-2xl bg-zinc-950 px-3 pt-3 pb-2"
          >
            <svg
              viewBox="0 0 320 144"
              role="img"
              :aria-label="`Gráfico de evolução do peso com ${chartPoints.length} pesagens`"
              class="h-36 w-full"
              preserveAspectRatio="none"
            >
              <line x1="0" y1="128" x2="320" y2="128" stroke="#3f3f46" stroke-width="1" />
              <polyline
                v-if="chartPoints.length > 1"
                :points="chartPolyline"
                fill="none"
                stroke="#d9f99d"
                stroke-width="3"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
              <polyline
                v-if="weeklyAveragePoints.length > 1"
                :points="weeklyAveragePolyline"
                fill="none"
                stroke="#38bdf8"
                stroke-width="2.5"
                stroke-dasharray="5 4"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
              <circle
                v-for="point in chartPoints"
                :key="point.id"
                :cx="point.x"
                :cy="point.y"
                r="4"
                fill="#d9f99d"
                stroke="#18181b"
                stroke-width="2"
              />
            </svg>
            <div class="flex justify-between text-[11px] text-zinc-500">
              <span>{{ formatDate(sortedWeighIns[0]!.date) }}</span>
              <span>{{ formatDate(sortedWeighIns[sortedWeighIns.length - 1]!.date) }}</span>
            </div>
            <div class="mt-2 flex gap-4 text-[11px] text-zinc-400">
              <span><i class="mr-1 inline-block h-0.5 w-3 bg-lime-200 align-middle" />Pesagens</span>
              <span><i class="mr-1 inline-block h-0.5 w-3 bg-sky-400 align-middle" />Média móvel (7 dias)</span>
            </div>
          </div>
          <p v-else class="mt-3 rounded-2xl bg-zinc-950 px-4 py-5 text-sm text-zinc-500">
            Regista a tua primeira pesagem para veres a evolução aqui.
          </p>
        </div>
      </div>
    </section>

    <section aria-labelledby="weigh-in-title" class="space-y-3">
      <div>
        <h2 id="weigh-in-title" class="text-lg font-semibold">
          {{ editingWeighInId ? 'Editar pesagem' : 'Registar pesagem' }}
        </h2>
        <p class="mt-1 text-sm text-zinc-500">Regista os dados da balança Prozis.</p>
      </div>
      <form
        id="weigh-in-form"
        class="space-y-4 rounded-3xl border border-zinc-800 bg-zinc-900 p-4"
        @submit.prevent="saveWeighIn"
      >
        <div class="grid grid-cols-2 gap-3">
          <label class="space-y-2">
            <span class="text-xs text-zinc-400">Data</span>
            <input
              v-model="weighInDate"
              type="date"
              required
              class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm text-zinc-200 outline-none focus:border-lime-300"
            />
          </label>
          <label class="space-y-2">
            <span class="text-xs text-zinc-400">Peso (kg)</span>
            <input
              v-model="weighInWeight"
              type="text"
              inputmode="decimal"
              required
              placeholder="Ex.: 72,5"
              class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none placeholder:text-zinc-600 focus:border-lime-300"
            />
          </label>
          <label class="space-y-2">
            <span class="text-xs text-zinc-400">Gordura corporal (%)</span>
            <input
              v-model="weighInBodyFat"
              type="text"
              inputmode="decimal"
              placeholder="Opcional"
              class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none placeholder:text-zinc-600 focus:border-lime-300"
            />
          </label>
          <label class="space-y-2">
            <span class="text-xs text-zinc-400">Massa muscular (%)</span>
            <input
              v-model="weighInMuscleMass"
              type="text"
              inputmode="decimal"
              placeholder="Opcional"
              class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none placeholder:text-zinc-600 focus:border-lime-300"
            />
          </label>
        </div>
        <label class="block space-y-2">
          <span class="text-xs text-zinc-400">Nota (opcional)</span>
          <textarea
            v-model="weighInNote"
            rows="2"
            maxlength="500"
            placeholder="Como te sentiste ou outras observações..."
            class="w-full resize-y rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none placeholder:text-zinc-600 focus:border-lime-300"
          />
        </label>
        <div class="space-y-2">
          <span class="block text-xs text-zinc-400">Print da balança (opcional)</span>
          <label
            class="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-700 px-3 py-3 text-sm text-zinc-300 transition hover:border-lime-300 hover:text-lime-300"
          >
            <ImagePlus :size="17" />
            {{ isCompressingPhoto ? 'A comprimir imagem…' : 'Escolher imagem' }}
            <input
              type="file"
              accept="image/*"
              class="sr-only"
              :disabled="isCompressingPhoto"
              @change="compressPhoto"
            />
          </label>
          <div v-if="weighInPhoto" class="flex items-center gap-3 rounded-xl bg-zinc-950 p-2">
            <img
              :src="weighInPhoto"
              alt="Pré-visualização do print da balança"
              class="h-16 w-16 rounded-lg object-cover"
            />
            <p class="min-w-0 flex-1 text-xs text-zinc-500">Imagem comprimida para poupar espaço.</p>
            <button
              type="button"
              aria-label="Remover imagem"
              class="flex h-11 w-11 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-800 hover:text-white"
              @click="weighInPhoto = null"
            >
              <X :size="17" />
            </button>
          </div>
        </div>
        <p v-if="weighInError" aria-live="polite" class="text-sm text-red-300">
          {{ weighInError }}
        </p>
        <div class="flex gap-2">
          <button
            v-if="editingWeighInId"
            type="button"
            class="flex-1 rounded-xl border border-zinc-700 px-4 py-3 text-sm font-medium text-zinc-300"
            @click="resetWeighInForm"
          >
            Cancelar
          </button>
          <button
            type="submit"
            :disabled="isCompressingPhoto"
            class="flex-1 rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-lime-200 disabled:opacity-50"
          >
            {{ editingWeighInId ? 'Guardar alterações' : 'Guardar pesagem' }}
          </button>
        </div>
      </form>

      <ul v-if="historyWeighIns.length" class="space-y-2">
        <li
          v-for="entry in historyWeighIns"
          :key="entry.id"
          class="flex items-start gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
        >
          <img
            v-if="entry.photo"
            :src="entry.photo"
            alt="Print da balança"
            class="h-12 w-12 shrink-0 rounded-xl object-cover"
          />
          <span
            v-else
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-lime-300"
          >
            <Scale :size="18" />
          </span>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <p class="font-semibold">{{ formatWeight(entry.weight) }} kg</p>
              <time :datetime="entry.date" class="text-xs text-zinc-500">
                {{ formatDate(entry.date) }}
              </time>
            </div>
            <p v-if="entry.bodyFat !== null || entry.muscleMass !== null" class="mt-1 text-xs text-zinc-400">
              <span v-if="entry.bodyFat !== null">Gordura {{ formatWeight(entry.bodyFat) }}%</span>
              <span v-if="entry.bodyFat !== null && entry.muscleMass !== null"> · </span>
              <span v-if="entry.muscleMass !== null">Músculo {{ formatWeight(entry.muscleMass) }}%</span>
            </p>
            <p v-if="entry.note" class="mt-1 whitespace-pre-wrap text-sm text-zinc-400">
              {{ entry.note }}
            </p>
          </div>
          <div class="flex shrink-0 gap-1">
            <button
              type="button"
              :aria-label="`Editar pesagem de ${formatDate(entry.date)}`"
              class="flex h-11 w-11 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-800 hover:text-lime-300"
              @click="editWeighIn(entry.id)"
            >
              <Pencil :size="16" />
            </button>
            <button
              type="button"
              :aria-label="`Eliminar pesagem de ${formatDate(entry.date)}`"
              class="flex h-11 w-11 items-center justify-center rounded-full text-zinc-500 transition hover:bg-red-400/10 hover:text-red-300"
              @click="removeWeighIn(entry.id)"
            >
              <Trash2 :size="16" />
            </button>
          </div>
        </li>
      </ul>
    </section>

    <section aria-labelledby="goals-title" class="space-y-4">
      <div class="flex items-end justify-between gap-3">
        <div>
          <p class="text-sm text-zinc-500">Ginásio, universidade e dia a dia</p>
          <h2 id="goals-title" class="mt-1 text-lg font-semibold">Objetivos pessoais</h2>
        </div>
        <button
          type="button"
          class="flex shrink-0 items-center gap-1.5 rounded-xl bg-lime-300 px-3 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-lime-200"
          @click="
            isGoalFormOpen
              ? resetGoalForm()
              : ((isGoalFormOpen = true), (editingGoalId = null), (goalError = ''))
          "
        >
          <Plus :size="17" />
          {{ isGoalFormOpen ? 'Fechar' : 'Novo objetivo' }}
        </button>
      </div>

      <form
        v-if="isGoalFormOpen"
        class="space-y-4 rounded-3xl border border-zinc-800 bg-zinc-900 p-4"
        @submit.prevent="saveGoal"
      >
        <h3 class="font-semibold">{{ editingGoalId ? 'Editar objetivo' : 'Novo objetivo' }}</h3>
        <label class="block space-y-2">
          <span class="text-sm text-zinc-400">Nome</span>
          <input
            v-model="goalTitle"
            required
            maxlength="100"
            placeholder="Ex.: Correr 5 km"
            class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none placeholder:text-zinc-600 focus:border-lime-300"
          />
        </label>
        <div class="grid grid-cols-2 gap-3">
          <label class="space-y-2">
            <span class="text-sm text-zinc-400">Categoria</span>
            <select
              v-model="goalCategory"
              class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-lime-300"
            >
              <option v-for="category in categories" :key="category" :value="category">
                {{ category }}
              </option>
            </select>
          </label>
          <label class="space-y-2">
            <span class="text-sm text-zinc-400">Acompanhar por</span>
            <select
              v-model="goalType"
              class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-lime-300"
            >
              <option value="numeric">Valor</option>
              <option value="milestones">Marcos</option>
            </select>
          </label>
        </div>
        <template v-if="goalType === 'numeric'">
          <div class="grid grid-cols-2 gap-3">
            <label class="space-y-2">
              <span class="text-sm text-zinc-400">Valor atual</span>
              <input
                v-model="goalCurrentValue"
                type="text"
                inputmode="decimal"
                class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-lime-300"
              />
            </label>
            <label class="space-y-2">
              <span class="text-sm text-zinc-400">Valor alvo</span>
              <input
                v-model="goalTargetValue"
                type="text"
                inputmode="decimal"
                required
                class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-lime-300"
              />
            </label>
          </div>
        </template>
        <label v-else class="block space-y-2">
          <span class="text-sm text-zinc-400">Marcos (um por linha)</span>
          <textarea
            v-model="goalMilestonesText"
            rows="4"
            placeholder="Inscrever-me no ginásio&#10;Treinar 3 vezes por semana"
            class="w-full resize-y rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none placeholder:text-zinc-600 focus:border-lime-300"
          />
        </label>
        <p v-if="goalError" aria-live="polite" class="text-sm text-red-300">{{ goalError }}</p>
        <div class="flex gap-2">
          <button
            type="button"
            class="flex-1 rounded-xl border border-zinc-700 px-4 py-3 text-sm font-medium text-zinc-300"
            @click="resetGoalForm"
          >
            Cancelar
          </button>
          <button
            type="submit"
            class="flex-1 rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950"
          >
            Guardar objetivo
          </button>
        </div>
      </form>

      <section v-for="category in categories" :key="category" :aria-label="category">
        <h3 class="mb-2 flex items-center gap-2 text-sm font-semibold text-zinc-300">
          <Target :size="16" class="text-lime-300" />
          {{ category }}
        </h3>
        <ul v-if="progress.goals.some((goal) => goal.category === category)" class="space-y-2">
          <li
            v-for="goal in progress.goals.filter((item) => item.category === category)"
            :key="goal.id"
            class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
          >
            <div class="flex items-start gap-3">
              <button
                v-if="isGoalComplete(goal)"
                type="button"
                :aria-label="`Objetivo concluído: ${goal.title}`"
                aria-pressed="true"
                class="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-lime-300 text-zinc-950"
              >
                <Check :size="13" />
              </button>
              <button
                v-else
                type="button"
                :aria-label="`Concluir objetivo ${goal.title}`"
                aria-pressed="false"
                class="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-zinc-600 text-transparent transition hover:border-lime-300 hover:text-lime-300"
                @click="progress.toggleGoalCompleted(goal.id)"
              >
                <Check :size="13" />
              </button>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <p class="font-medium" :class="isGoalComplete(goal) ? 'text-zinc-500 line-through' : ''">
                    {{ goal.title }}
                  </p>
                  <span
                    v-if="isGoalComplete(goal)"
                    class="rounded-full bg-lime-300/10 px-2 py-0.5 text-[10px] font-medium text-lime-300"
                  >
                    Concluído
                  </span>
                </div>
                <div v-if="goal.type === 'numeric'" class="mt-3">
                  <div class="flex justify-between text-xs text-zinc-500">
                    <span>{{ formatWeight(goal.currentValue) }} / {{ formatWeight(goal.targetValue) }}</span>
                    <span>{{ Math.round(goalProgress(goal)) }}%</span>
                  </div>
                  <div
                    class="mt-2 h-2 overflow-hidden rounded-full bg-zinc-800"
                    role="progressbar"
                    :aria-valuenow="Math.round(goalProgress(goal))"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    :aria-label="`Progresso de ${goal.title}`"
                  >
                    <div
                      class="h-full rounded-full bg-lime-300 transition-all"
                      :style="{ width: `${goalProgress(goal)}%` }"
                    />
                  </div>
                </div>
                <ul v-else class="mt-3 space-y-2">
                  <li v-for="milestone in goal.milestones" :key="milestone.id">
                    <button
                      type="button"
                      :aria-pressed="milestone.completed"
                      class="flex w-full items-center gap-2 text-left text-sm"
                      :class="milestone.completed ? 'text-zinc-500 line-through' : 'text-zinc-300'"
                      @click="progress.toggleMilestone(goal.id, milestone.id)"
                    >
                      <span
                        class="flex h-4 w-4 shrink-0 items-center justify-center rounded border"
                        :class="
                          milestone.completed
                            ? 'border-lime-300 bg-lime-300 text-zinc-950'
                            : 'border-zinc-600'
                        "
                      >
                        <Check v-if="milestone.completed" :size="12" />
                      </span>
                      {{ milestone.title }}
                    </button>
                  </li>
                </ul>
              </div>
              <div class="flex shrink-0 gap-1">
                <button
                  type="button"
                  :aria-label="`Editar objetivo ${goal.title}`"
                  class="flex h-11 w-11 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-800 hover:text-lime-300"
                  @click="editGoal(goal)"
                >
                  <Pencil :size="16" />
                </button>
                <button
                  type="button"
                  :aria-label="`Eliminar objetivo ${goal.title}`"
                  class="flex h-11 w-11 items-center justify-center rounded-full text-zinc-500 transition hover:bg-red-400/10 hover:text-red-300"
                  @click="progress.removeGoal(goal.id)"
                >
                  <Trash2 :size="16" />
                </button>
              </div>
            </div>
            <div v-if="goal.type === 'milestones'" class="mt-3">
              <div class="flex justify-between text-xs text-zinc-500">
                <span>Marcos concluídos</span>
                <span>{{ Math.round(goalProgress(goal)) }}%</span>
              </div>
              <div
                class="mt-2 h-2 overflow-hidden rounded-full bg-zinc-800"
                role="progressbar"
                :aria-valuenow="Math.round(goalProgress(goal))"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="`Progresso de ${goal.title}`"
              >
                <div
                  class="h-full rounded-full bg-lime-300 transition-all"
                  :style="{ width: `${goalProgress(goal)}%` }"
                />
              </div>
            </div>
          </li>
        </ul>
        <p
          v-else
          class="rounded-2xl border border-dashed border-zinc-800 px-4 py-3 text-sm text-zinc-600"
        >
          Ainda sem objetivos nesta categoria.
        </p>
      </section>
    </section>
  </section>
</template>
