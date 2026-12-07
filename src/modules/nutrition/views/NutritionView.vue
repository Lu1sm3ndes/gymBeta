<script setup lang="ts">
import { Apple, Plus } from 'lucide-vue-next'
</script>

<template>
  <section class="space-y-6">
    <header>
      <p class="text-sm font-medium text-zinc-500">Alimentação diária</p>
      <h1 class="mt-1 text-3xl font-semibold tracking-tight">Comida</h1>
    </header>

    <section
      aria-labelledby="nutrition-summary-title"
      class="rounded-3xl border border-zinc-800 bg-zinc-900 p-5"
    >
      <div class="flex items-center justify-between">
        <div>
          <p class="text-sm text-zinc-400">Resumo de hoje</p>
          <h2 id="nutrition-summary-title" class="mt-1 text-xl font-semibold">As tuas refeições</h2>
        </div>
        <span
          class="flex h-11 w-11 items-center justify-center rounded-full bg-lime-300/10 text-lime-300"
        >
          <Apple :size="21" />
        </span>
      </div>
      <div class="mt-5 h-2 overflow-hidden rounded-full bg-zinc-800">
        <div class="h-full w-0 rounded-full bg-lime-300" />
      </div>
      <p class="mt-2 text-sm text-zinc-500">Regista uma refeição para começar o teu dia.</p>
    </section>

    <button
      type="button"
      class="flex w-full items-center justify-center gap-2 rounded-2xl bg-lime-300 px-4 py-3.5 font-semibold text-zinc-950 transition hover:bg-lime-200"
    >
      <Plus :size="19" />
      Adicionar refeição
    </button>

    <section aria-labelledby="meals-title">
      <h2 id="meals-title" class="mb-3 text-lg font-semibold">Diário alimentar</h2>
      <div class="space-y-3">
        <article
          v-for="meal in ['Pequeno-almoço', 'Almoço', 'Jantar', 'Lanches']"
          :key="meal"
          class="flex items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-4"
        >
          <div>
            <h3 class="font-medium">{{ meal }}</h3>
            <p class="mt-1 text-sm text-zinc-500">Sem refeições registadas</p>
          </div>
          <Plus class="text-zinc-500" :size="18" />
        </article>
      </div>
    </section>
  </section>
</template>
