<script setup lang="ts">
import { ChevronRight, UserRound } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'

const settingOptions = ['Perfil', 'Preferências', 'Notificações']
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
    </header>

    <div class="flex items-center gap-4 rounded-3xl border border-zinc-800 bg-zinc-900 p-5">
      <span
        class="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800 text-zinc-300"
      >
        <UserRound :size="21" />
      </span>
      <div>
        <p class="font-semibold">A tua conta</p>
        <p class="mt-1 text-sm text-zinc-500">Personaliza a tua experiência.</p>
      </div>
    </div>

    <section
      aria-label="Opções de definições"
      class="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900"
    >
      <button
        v-for="(option, index) in settingOptions"
        :key="option"
        type="button"
        class="flex w-full items-center justify-between px-4 py-4 text-left text-sm font-medium transition hover:bg-zinc-800/70"
        :class="index > 0 ? 'border-t border-zinc-800' : ''"
      >
        {{ option }}
        <ChevronRight class="text-zinc-500" :size="18" />
      </button>
    </section>
  </section>
</template>
