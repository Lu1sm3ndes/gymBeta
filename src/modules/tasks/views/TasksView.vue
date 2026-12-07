<script setup lang="ts">
import { CalendarDays, Check, Plus } from 'lucide-vue-next'

const universityTasks = ['Rever apontamentos de Matemática', 'Entregar trabalho de Biologia']
const generalTasks = ['Preparar a mochila para amanhã']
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
      >
        <Plus :size="20" />
      </button>
    </header>

    <div class="grid grid-cols-2 gap-3">
      <div class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <p class="text-sm text-zinc-500">Por fazer</p>
        <p class="mt-2 text-2xl font-semibold">
          {{ universityTasks.length + generalTasks.length }}
        </p>
      </div>
      <div class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <p class="text-sm text-zinc-500">Próximo prazo</p>
        <p class="mt-2 flex items-center gap-2 text-sm font-medium">
          <CalendarDays class="text-lime-300" :size="17" />
          Define um prazo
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
      <ul class="space-y-2">
        <li
          v-for="task in universityTasks"
          :key="task"
          class="flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
        >
          <button
            type="button"
            :aria-label="`Concluir ${task}`"
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-zinc-600 text-transparent transition hover:border-lime-300 hover:text-lime-300"
          >
            <Check :size="13" />
          </button>
          <span class="text-sm font-medium">{{ task }}</span>
        </li>
      </ul>
    </section>

    <section aria-labelledby="general-tasks-title">
      <h2 id="general-tasks-title" class="mb-3 text-lg font-semibold">Tarefas gerais</h2>
      <ul class="space-y-2">
        <li
          v-for="task in generalTasks"
          :key="task"
          class="flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
        >
          <button
            type="button"
            :aria-label="`Concluir ${task}`"
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-zinc-600 text-transparent transition hover:border-lime-300 hover:text-lime-300"
          >
            <Check :size="13" />
          </button>
          <span class="text-sm font-medium">{{ task }}</span>
        </li>
      </ul>
    </section>
  </section>
</template>
