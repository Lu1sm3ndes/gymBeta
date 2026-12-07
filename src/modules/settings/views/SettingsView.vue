<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronRight, Trash2, UserRound } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'
import { useSettingsStore, type DailyGoals, type Semester } from '../stores/useSettingsStore'
import { cloudSyncStatus } from '../../../lib/offlineSync'

const settings = useSettingsStore()
const syncStatusLabel = computed(() => {
  if (cloudSyncStatus.value === 'synced') return 'Sincronizado'
  if (cloudSyncStatus.value === 'saving') return 'A guardar'
  return 'Offline'
})
const syncStatusColor = computed(() => {
  if (cloudSyncStatus.value === 'synced') return 'bg-lime-300'
  if (cloudSyncStatus.value === 'saving') return 'bg-amber-300'
  return 'bg-zinc-500'
})
const newCourseNames = ref<Record<Semester, string>>({
  '1.º Semestre': '',
  '2.º Semestre': '',
})
const semesters: Semester[] = ['1.º Semestre', '2.º Semestre']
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

function addCourse(semester: Semester): void {
  if (!settings.addCourse(newCourseNames.value[semester], semester)) {
    courseMessage.value = 'Indica o nome da cadeira.'
    return
  }

  newCourseNames.value[semester] = ''
  courseMessage.value = `Cadeira adicionada ao ${semester.toLocaleLowerCase()}.`
}

function removeCourse(id: string, name: string): void {
  settings.removeCourse(id)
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
      <p
        role="status"
        aria-live="polite"
        class="mt-3 inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-400"
      >
        <span class="h-1.5 w-1.5 rounded-full" :class="syncStatusColor" />
        {{ syncStatusLabel }}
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

    <section aria-labelledby="gym-profile-title" class="space-y-4">
      <div>
        <h2 id="gym-profile-title" class="text-lg font-semibold">Perfil do ginásio</h2>
        <p class="mt-1 text-sm text-zinc-500">Este contexto aparece junto ao teu treino.</p>
      </div>
      <label class="block space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <span class="block text-sm text-zinc-400">Ginásio</span>
        <input
          v-model="settings.gymName"
          type="text"
          maxlength="80"
          class="w-full bg-transparent text-base font-medium outline-none"
        />
      </label>
      <label class="block space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <span class="block text-sm text-zinc-400">Marca do equipamento</span>
        <input
          v-model="settings.equipmentBrand"
          type="text"
          maxlength="60"
          class="w-full bg-transparent text-base font-medium outline-none"
        />
        <span class="block text-xs text-zinc-500">
          A maioria das máquinas do ginásio são Precor.
        </span>
      </label>
    </section>

    <section aria-labelledby="courses-title" class="space-y-4">
      <div>
        <h2 id="courses-title" class="text-lg font-semibold">Cadeiras</h2>
        <p class="mt-1 text-sm text-zinc-500">
          Organizadas por semestre. Altera os nomes e os métodos de avaliação quando quiseres.
        </p>
      </div>
      <p v-if="courseMessage" aria-live="polite" class="text-sm text-zinc-400">
        {{ courseMessage }}
      </p>
      <section
        v-for="semester in semesters"
        :key="semester"
        :aria-label="semester"
        class="space-y-3"
      >
        <h3 class="text-sm font-semibold text-zinc-300">{{ semester }}</h3>
        <ul
          v-if="settings.courses.some((course) => course.semester === semester)"
          class="space-y-3"
        >
          <li
            v-for="course in settings.courses.filter((item) => item.semester === semester)"
            :key="course.id"
            class="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
          >
            <div class="flex items-center gap-2">
              <input
                v-model="course.name"
                type="text"
                maxlength="60"
                :aria-label="`Nome da cadeira (${semester})`"
                class="min-w-0 flex-1 rounded-lg bg-zinc-950 px-3 py-2 text-sm font-medium outline-none focus:ring-1 focus:ring-lime-300"
              />
              <button
                type="button"
                :aria-label="`Remover ${course.name}`"
                class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-red-400/10 hover:text-red-300"
                @click="removeCourse(course.id, course.name)"
              >
                <Trash2 :size="17" />
              </button>
            </div>
            <label class="block space-y-2">
              <span class="text-xs text-zinc-500">Método de avaliação</span>
              <input
                v-model="course.evaluationMethod"
                type="text"
                maxlength="80"
                placeholder="Exame Final, Avaliação Contínua, Projeto + Teste..."
                :aria-label="`Método de avaliação de ${course.name}`"
                class="w-full rounded-lg bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:ring-1 focus:ring-lime-300"
              />
            </label>
          </li>
        </ul>
        <p
          v-else
          class="rounded-xl border border-dashed border-zinc-800 px-4 py-3 text-sm text-zinc-500"
        >
          Ainda sem cadeiras neste semestre.
        </p>
        <form class="flex gap-2" @submit.prevent="addCourse(semester)">
          <input
            v-model="newCourseNames[semester]"
            type="text"
            maxlength="60"
            :placeholder="`Nova cadeira — ${semester}`"
            :aria-label="`Nova cadeira (${semester})`"
            class="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm outline-none transition placeholder:text-zinc-600 focus:border-lime-300"
          />
          <button
            type="submit"
            class="rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-lime-200"
          >
            Adicionar
          </button>
        </form>
      </section>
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
