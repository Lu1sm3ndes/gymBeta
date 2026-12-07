<script setup lang="ts">
import { ArrowUpRight, Flame, Settings } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'
import { useSettingsStore } from '../../settings/stores/useSettingsStore'

const settings = useSettingsStore()
</script>

<template>
  <section class="space-y-6">
    <header class="flex items-center justify-between">
      <div>
        <p class="text-sm font-medium text-zinc-500">O teu resumo diário</p>
        <h1 class="mt-1 text-3xl font-semibold tracking-tight">Hoje</h1>
      </div>
      <RouterLink
        to="/settings"
        aria-label="Abrir definições"
        class="flex h-11 w-11 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:border-zinc-700 hover:text-white"
      >
        <Settings :size="20" />
      </RouterLink>
    </header>

    <div class="rounded-3xl bg-lime-300 p-5 text-zinc-950">
      <div class="flex items-center justify-between">
        <p class="text-sm font-semibold">Consistência em primeiro lugar</p>
        <Flame :size="19" />
      </div>
      <p class="mt-3 text-2xl font-bold">Um passo de cada vez.</p>
      <p class="mt-1 text-sm text-zinc-800">Regista o teu treino, alimentação e tarefas de hoje.</p>
    </div>

    <div class="grid grid-cols-2 gap-3">
      <RouterLink
        to="/workout"
        class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 transition hover:border-zinc-700"
      >
        <p class="text-sm text-zinc-400">Treino</p>
        <p class="mt-3 text-lg font-semibold">Pronto para começar?</p>
        <span
          class="mt-3 inline-flex max-w-full rounded-full bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-400"
        >
          {{ settings.gymName }} ({{ settings.equipmentBrand }})
        </span>
        <ArrowUpRight class="mt-3 text-lime-300" :size="18" />
      </RouterLink>
      <RouterLink
        to="/nutrition"
        class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 transition hover:border-zinc-700"
      >
        <p class="text-sm text-zinc-400">Comida</p>
        <p class="mt-3 text-lg font-semibold">Regista uma refeição</p>
        <ArrowUpRight class="mt-3 text-lime-300" :size="18" />
      </RouterLink>
    </div>

    <section aria-labelledby="today-tasks-title">
      <div class="mb-3 flex items-center justify-between">
        <h2 id="today-tasks-title" class="text-lg font-semibold">Para hoje</h2>
        <RouterLink to="/tasks" class="text-sm font-medium text-lime-300">Ver tarefas</RouterLink>
      </div>
      <div class="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <p class="text-sm text-zinc-400">As tuas tarefas e prazos aparecem aqui.</p>
      </div>
    </section>
  </section>
</template>
