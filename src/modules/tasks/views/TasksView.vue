<script setup lang="ts">
import { computed, ref } from 'vue'
import { CalendarDays, Check, Plus, Trash2 } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'
import { useSettingsStore } from '../../settings/stores/useSettingsStore'
import { useTasksStore, type TaskCategory } from '../stores/useTasksStore'

const taskStore = useTasksStore()
const settings = useSettingsStore()
const isFormOpen = ref(false)
const title = ref('')
const category = ref<TaskCategory>('Uni')
const selectedCourses = ref<string[]>([])
const dueDate = ref('')
const formError = ref('')
const pendingCount = computed(() => taskStore.tasks.filter((task) => !task.completed).length)

function addTask(): void {
  if (!title.value.trim()) {
    formError.value = 'Escreve um nome para a tarefa.'
    return
  }

  taskStore.addTask({
    title: title.value,
    category: category.value,
    tags: category.value === 'Uni' ? selectedCourses.value : [],
    dueDate: dueDate.value || null,
  })

  title.value = ''
  selectedCourses.value = []
  dueDate.value = ''
  formError.value = ''
  isFormOpen.value = false
}

function formatDueDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('pt-PT', {
    day: 'numeric',
    month: 'short',
  })
}
</script>

<template>
  <section class="space-y-6">
    <header class="flex items-end justify-between">
      <div>
        <p class="text-sm font-medium text-zinc-500">Universidade e dia a dia</p>
        <h1 class="mt-1 text-3xl font-semibold tracking-tight">Tarefas</h1>
      </div>
      <button
        type="button"
        aria-label="Adicionar tarefa"
        class="flex h-11 w-11 items-center justify-center rounded-full bg-lime-300 text-zinc-950"
        @click="isFormOpen = !isFormOpen"
      >
        <Plus :size="20" />
      </button>
    </header>

    <form
      v-if="isFormOpen"
      class="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
      @submit.prevent="addTask"
    >
      <h2 class="font-semibold">Nova tarefa</h2>
      <label class="block space-y-2">
        <span class="text-sm text-zinc-400">O que tens de fazer?</span>
        <input
          v-model="title"
          type="text"
          maxlength="120"
          required
          placeholder="Nome da tarefa"
          class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none transition placeholder:text-zinc-600 focus:border-lime-300"
        />
      </label>
      <label class="block space-y-2">
        <span class="text-sm text-zinc-400">Categoria</span>
        <select
          v-model="category"
          class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-lime-300"
        >
          <option value="Uni">Universidade</option>
          <option value="Geral">Geral</option>
        </select>
      </label>
      <fieldset v-if="category === 'Uni' && settings.courses.length" class="space-y-2">
        <legend class="text-sm text-zinc-400">Cadeiras associadas</legend>
        <label
          v-for="course in settings.courses"
          :key="course"
          class="flex items-center gap-2 text-sm text-zinc-300"
        >
          <input
            v-model="selectedCourses"
            type="checkbox"
            :value="course"
            class="accent-lime-300"
          />
          {{ course }}
        </label>
      </fieldset>
      <p v-else-if="category === 'Uni'" class="text-sm text-zinc-500">
        Podes adicionar cadeiras nas
        <RouterLink to="/settings" class="text-lime-300">Definições</RouterLink>.
      </p>
      <label class="block space-y-2">
        <span class="text-sm text-zinc-400">Data limite (opcional)</span>
        <input
          v-model="dueDate"
          type="date"
          class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm text-zinc-200 outline-none focus:border-lime-300"
        />
      </label>
      <p v-if="formError" aria-live="polite" class="text-sm text-red-300">{{ formError }}</p>
      <div class="flex gap-2">
        <button
          type="button"
          class="flex-1 rounded-xl border border-zinc-700 px-4 py-3 text-sm font-medium text-zinc-300"
          @click="isFormOpen = false"
        >
          Cancelar
        </button>
        <button
          type="submit"
          class="flex-1 rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950"
        >
          Guardar tarefa
        </button>
      </div>
    </form>

    <div class="grid grid-cols-2 gap-3">
      <div class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <p class="text-sm text-zinc-500">Por fazer</p>
        <p class="mt-2 text-2xl font-semibold">{{ pendingCount }}</p>
      </div>
      <div class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <p class="text-sm text-zinc-500">Universidade</p>
        <p class="mt-2 flex items-center gap-2 text-sm font-medium">
          <CalendarDays class="text-lime-300" :size="17" />
          {{ taskStore.universityTasks.length }} tarefas
        </p>
      </div>
    </div>

    <section aria-labelledby="university-tasks-title">
      <div class="mb-3 flex items-center justify-between">
        <h2 id="university-tasks-title" class="text-lg font-semibold">Universidade</h2>
        <span class="rounded-full bg-zinc-900 px-2.5 py-1 text-xs text-zinc-400"
          >Cadeiras e prazos</span
        >
      </div>
      <ul v-if="taskStore.universityTasks.length" class="space-y-2">
        <li
          v-for="task in taskStore.universityTasks"
          :key="task.id"
          class="flex items-start gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
          :class="task.completed ? 'opacity-60' : ''"
        >
          <button
            type="button"
            :aria-label="task.completed ? `Reabrir ${task.title}` : `Concluir ${task.title}`"
            :aria-pressed="task.completed"
            class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-zinc-600 transition"
            :class="
              task.completed
                ? 'border-lime-300 bg-lime-300 text-zinc-950'
                : 'text-transparent hover:border-lime-300 hover:text-lime-300'
            "
            @click="taskStore.toggleTask(task.id)"
          >
            <Check :size="13" />
          </button>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium" :class="task.completed ? 'line-through' : ''">
              {{ task.title }}
            </p>
            <div class="mt-2 flex flex-wrap gap-2">
              <span
                v-for="tag in task.tags"
                :key="tag"
                class="rounded-full bg-zinc-800 px-2 py-1 text-xs text-zinc-300"
              >
                {{ tag }}
              </span>
              <span v-if="task.dueDate" class="flex items-center gap-1 text-xs text-zinc-500">
                <CalendarDays :size="13" />
                {{ formatDueDate(task.dueDate) }}
              </span>
            </div>
          </div>
          <button
            type="button"
            :aria-label="`Eliminar ${task.title}`"
            class="text-zinc-600 transition hover:text-red-300"
            @click="taskStore.removeTask(task.id)"
          >
            <Trash2 :size="17" />
          </button>
        </li>
      </ul>
      <p
        v-else
        class="rounded-2xl border border-dashed border-zinc-800 px-4 py-5 text-sm text-zinc-500"
      >
        Ainda não há tarefas da universidade.
      </p>
    </section>

    <section aria-labelledby="general-tasks-title">
      <h2 id="general-tasks-title" class="mb-3 text-lg font-semibold">Tarefas gerais</h2>
      <ul v-if="taskStore.generalTasks.length" class="space-y-2">
        <li
          v-for="task in taskStore.generalTasks"
          :key="task.id"
          class="flex items-start gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
          :class="task.completed ? 'opacity-60' : ''"
        >
          <button
            type="button"
            :aria-label="task.completed ? `Reabrir ${task.title}` : `Concluir ${task.title}`"
            :aria-pressed="task.completed"
            class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-zinc-600 transition"
            :class="
              task.completed
                ? 'border-lime-300 bg-lime-300 text-zinc-950'
                : 'text-transparent hover:border-lime-300 hover:text-lime-300'
            "
            @click="taskStore.toggleTask(task.id)"
          >
            <Check :size="13" />
          </button>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium" :class="task.completed ? 'line-through' : ''">
              {{ task.title }}
            </p>
            <span v-if="task.dueDate" class="mt-2 flex items-center gap-1 text-xs text-zinc-500">
              <CalendarDays :size="13" />
              {{ formatDueDate(task.dueDate) }}
            </span>
          </div>
          <button
            type="button"
            :aria-label="`Eliminar ${task.title}`"
            class="text-zinc-600 transition hover:text-red-300"
            @click="taskStore.removeTask(task.id)"
          >
            <Trash2 :size="17" />
          </button>
        </li>
      </ul>
      <p
        v-else
        class="rounded-2xl border border-dashed border-zinc-800 px-4 py-5 text-sm text-zinc-500"
      >
        Ainda não há tarefas gerais.
      </p>
    </section>
  </section>
</template>
