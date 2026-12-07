<script setup lang="ts">
import { ArrowRight, Dumbbell, Plus } from 'lucide-vue-next'
import { useSettingsStore } from '../../settings/stores/useSettingsStore'

const settings = useSettingsStore()
</script>

<template>
  <section class="space-y-6">
    <header>
      <p class="text-sm font-medium text-zinc-500">Movimento e consistência</p>
      <h1 class="mt-1 text-3xl font-semibold tracking-tight">Treino</h1>
      <span
        class="mt-3 inline-flex rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-400"
      >
        {{ settings.gymName }} ({{ settings.equipmentBrand }})
      </span>
    </header>

    <button
      type="button"
      class="flex w-full items-center justify-between rounded-3xl bg-lime-300 p-5 text-left text-zinc-950 transition hover:bg-lime-200"
    >
      <div>
        <p class="text-sm font-semibold">O teu próximo treino</p>
        <p class="mt-1 text-xl font-bold">Começar sessão</p>
      </div>
      <span class="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-950/10">
        <Dumbbell :size="22" />
      </span>
    </button>

    <section aria-labelledby="plans-title">
      <div class="mb-3 flex items-center justify-between">
        <h2 id="plans-title" class="text-lg font-semibold">Planos de treino</h2>
        <button
          type="button"
          aria-label="Adicionar plano"
          class="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-900 text-zinc-300"
        >
          <Plus :size="18" />
        </button>
      </div>
      <div
        class="flex items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
      >
        <div>
          <p class="font-medium">Ainda sem planos</p>
          <p class="mt-1 text-sm text-zinc-500">Cria uma rotina para organizares as sessões.</p>
        </div>
        <ArrowRight class="shrink-0 text-zinc-500" :size="18" />
      </div>
    </section>

    <section aria-labelledby="history-title">
      <h2 id="history-title" class="mb-3 text-lg font-semibold">Atividade recente</h2>
      <div class="rounded-2xl border border-dashed border-zinc-800 px-4 py-8 text-center">
        <p class="text-sm text-zinc-500">Os teus treinos concluídos vão aparecer aqui.</p>
      </div>
    </section>
  </section>
</template>
