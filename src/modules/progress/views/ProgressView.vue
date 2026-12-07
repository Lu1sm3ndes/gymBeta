<script setup lang="ts">
import { ChartNoAxesColumnIncreasing, Target, TrendingUp } from 'lucide-vue-next'
</script>

<template>
  <section class="space-y-6">
    <header>
      <p class="text-sm font-medium text-zinc-500">Acompanha o teu percurso</p>
      <h1 class="mt-1 text-3xl font-semibold tracking-tight">Progresso</h1>
    </header>

    <section aria-labelledby="goals-title" class="rounded-3xl bg-zinc-900 p-5">
      <div class="flex items-center gap-3">
        <span
          class="flex h-11 w-11 items-center justify-center rounded-full bg-lime-300/10 text-lime-300"
        >
          <Target :size="21" />
        </span>
        <div>
          <h2 id="goals-title" class="font-semibold">Objetivos</h2>
          <p class="text-sm text-zinc-500">Define metas que funcionem para ti.</p>
        </div>
      </div>
      <button
        type="button"
        class="mt-5 w-full rounded-xl border border-zinc-700 px-4 py-3 text-sm font-medium transition hover:border-lime-300 hover:text-lime-300"
      >
        Criar objetivo
      </button>
    </section>

    <section aria-labelledby="activity-title">
      <h2 id="activity-title" class="mb-3 text-lg font-semibold">Atividade</h2>
      <div class="rounded-3xl border border-zinc-800 bg-zinc-900 p-5">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-sm text-zinc-500">Esta semana</p>
            <p class="mt-1 text-xl font-semibold">A tua evolução</p>
          </div>
          <TrendingUp class="text-lime-300" :size="21" />
        </div>
        <div class="mt-8 flex h-24 items-end justify-between gap-2" aria-hidden="true">
          <span
            v-for="day in 7"
            :key="day"
            class="w-full rounded-t-md bg-zinc-800"
            :class="day === 7 ? 'h-2' : 'h-3'"
          />
        </div>
        <p class="mt-4 flex items-center gap-2 text-sm text-zinc-500">
          <ChartNoAxesColumnIncreasing :size="17" />
          Regista a tua primeira atividade para veres o progresso.
        </p>
      </div>
    </section>
  </section>
</template>
