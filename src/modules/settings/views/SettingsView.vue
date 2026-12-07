<script setup lang="ts">
import { ref } from 'vue'
import { ChevronRight, Trash2, UserRound } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'
import { useSettingsStore, type DailyGoals } from '../stores/useSettingsStore'

const settings = useSettingsStore()
const newCourse = ref('')
const courseMessage = ref('')

function updateGoal(key: keyof DailyGoals, event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return

  const value = Number(input.value)
  if (Number.isFinite(value) && value >= 0) settings.dailyGoals[key] = value
}

function updateWeight(key: 'currentWeight' | 'targetWeight', event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return

  const value = input.value === '' ? null : Number(input.value)
  if (value === null || (Number.isFinite(value) && value >= 0)) settings[key] = value
}

function addCourse(): void {
  if (!settings.addCourse(newCourse.value)) {
    courseMessage.value = 'Indica uma cadeira nova; as cadeiras não podem repetir-se.'
    return
  }

  newCourse.value = ''
  courseMessage.value = 'Cadeira adicionada.'
}

function removeCourse(name: string): void {
  settings.removeCourse(name)
  courseMessage.value = `${name} removida.`
}
</script>

<template>
  <section class="space-y-6">
    <header>
      <RouterLink
        to="/dashboard"
        class="text-sm font-medium text-lime-300 transition hover:text-lime-200"
      >
        Voltar a Hoje
      </RouterLink>
      <h1 class="mt-4 text-3xl font-semibold tracking-tight">Definições</h1>
      <p class="mt-2 text-sm text-zinc-500">
        As alterações são guardadas automaticamente neste dispositivo.
      </p>
    </header>

    <div class="flex items-center gap-4 rounded-3xl border border-zinc-800 bg-zinc-900 p-5">
      <span
        class="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800 text-zinc-300"
      >
        <UserRound :size="21" />
      </span>
      <div>
        <p class="font-semibold">Objetivos pessoais</p>
        <p class="mt-1 text-sm text-zinc-500">Ajusta as tuas metas diárias e de peso.</p>
      </div>
    </div>

    <section aria-labelledby="daily-goals-title" class="space-y-4">
      <div>
        <h2 id="daily-goals-title" class="text-lg font-semibold">Metas diárias</h2>
        <p class="mt-1 text-sm text-zinc-500">Calorias e macronutrientes</p>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Calorias (kcal)</span>
          <input
            type="number"
            min="0"
            step="50"
            :value="settings.dailyGoals.calories"
            class="w-full bg-transparent text-xl font-semibold outline-none"
            @input="updateGoal('calories', $event)"
          />
        </label>
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Proteína (g)</span>
          <input
            type="number"
            min="0"
            step="5"
            :value="settings.dailyGoals.protein"
            class="w-full bg-transparent text-xl font-semibold outline-none"
            @input="updateGoal('protein', $event)"
          />
        </label>
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Hidratos (g)</span>
          <input
            type="number"
            min="0"
            step="5"
            :value="settings.dailyGoals.carbs"
            class="w-full bg-transparent text-xl font-semibold outline-none"
            @input="updateGoal('carbs', $event)"
          />
        </label>
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Gordura (g)</span>
          <input
            type="number"
            min="0"
            step="5"
            :value="settings.dailyGoals.fat"
            class="w-full bg-transparent text-xl font-semibold outline-none"
            @input="updateGoal('fat', $event)"
          />
        </label>
      </div>
    </section>

    <section aria-labelledby="weight-goals-title" class="space-y-4">
      <div>
        <h2 id="weight-goals-title" class="text-lg font-semibold">Peso</h2>
        <p class="mt-1 text-sm text-zinc-500">Define o teu peso atual e o teu objetivo.</p>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Peso atual (kg)</span>
          <input
            type="number"
            min="0"
            step="0.1"
            :value="settings.currentWeight ?? ''"
            placeholder="—"
            class="w-full bg-transparent text-xl font-semibold outline-none placeholder:text-zinc-600"
            @input="updateWeight('currentWeight', $event)"
          />
        </label>
        <label class="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <span class="block text-sm text-zinc-400">Peso alvo (kg)</span>
          <input
            type="number"
            min="0"
            step="0.1"
            :value="settings.targetWeight ?? ''"
            placeholder="—"
            class="w-full bg-transparent text-xl font-semibold outline-none placeholder:text-zinc-600"
            @input="updateWeight('targetWeight', $event)"
          />
        </label>
      </div>
    </section>

    <section aria-labelledby="courses-title" class="space-y-4">
      <div>
        <h2 id="courses-title" class="text-lg font-semibold">Cadeiras</h2>
        <p class="mt-1 text-sm text-zinc-500">
          Organiza as cadeiras e associa-as a tarefas da universidade.
        </p>
      </div>
      <form class="flex gap-2" @submit.prevent="addCourse">
        <input
          v-model="newCourse"
          type="text"
          maxlength="60"
          placeholder="Nome da cadeira"
          aria-label="Nome da cadeira"
          class="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm outline-none transition placeholder:text-zinc-600 focus:border-lime-300"
        />
        <button
          type="submit"
          class="rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-lime-200"
        >
          Adicionar
        </button>
      </form>
      <p v-if="courseMessage" aria-live="polite" class="text-sm text-zinc-400">
        {{ courseMessage }}
      </p>
      <ul
        v-if="settings.courses.length"
        class="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900"
      >
        <li
          v-for="(course, index) in settings.courses"
          :key="course"
          class="flex items-center justify-between px-4 py-3.5"
          :class="index > 0 ? 'border-t border-zinc-800' : ''"
        >
          <span class="text-sm font-medium">{{ course }}</span>
          <button
            type="button"
            :aria-label="`Remover ${course}`"
            class="flex h-9 w-9 items-center justify-center rounded-full text-zinc-500 transition hover:bg-red-400/10 hover:text-red-300"
            @click="removeCourse(course)"
          >
            <Trash2 :size="17" />
          </button>
        </li>
      </ul>
      <div
        v-else
        class="rounded-2xl border border-dashed border-zinc-800 px-4 py-5 text-sm text-zinc-500"
      >
        Ainda não adicionaste cadeiras.
      </div>
    </section>

    <RouterLink
      to="/dashboard"
      class="flex items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-4 text-sm font-medium transition hover:border-zinc-700"
    >
      Voltar ao resumo de hoje
      <ChevronRight class="text-zinc-500" :size="18" />
    </RouterLink>
  </section>
</template>
