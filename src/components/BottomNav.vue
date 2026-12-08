<script setup lang="ts">
import { Apple, ChartNoAxesColumnIncreasing, Dumbbell, House, ListTodo } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'

const items = [
  { label: 'Treino', to: '/workout', icon: Dumbbell },
  { label: 'Comida', to: '/nutrition', icon: Apple },
  { label: 'Hoje', to: '/dashboard', icon: House, featured: true },
  { label: 'Tarefas', to: '/tasks', icon: ListTodo },
  { label: 'Progresso', to: '/progress', icon: ChartNoAxesColumnIncreasing },
]
</script>

<template>
  <nav
    aria-label="Navegação principal"
    class="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-xl px-4"
    style="padding-bottom: max(0.75rem, env(safe-area-inset-bottom))"
  >
    <div
      class="grid grid-cols-5 items-end rounded-2xl border border-white/5 bg-zinc-900/95 px-2 pt-2 shadow-2xl shadow-black/40 backdrop-blur-xl"
    >
      <RouterLink
        v-for="item in items"
        :key="item.to"
        :to="item.to"
        custom
        v-slot="{ isExactActive, href, navigate }"
      >
        <a
          :href="href"
          @click="navigate"
          :aria-current="isExactActive ? 'page' : undefined"
          class="flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 py-1 text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300"
          :class="isExactActive ? 'text-lime-300' : 'text-zinc-500 hover:text-zinc-300'"
        >
          <span
            v-if="item.featured"
            class="-mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-lime-300 text-zinc-950 shadow-lg shadow-lime-950/30"
            :class="isExactActive ? 'ring-4 ring-zinc-900' : ''"
          >
            <component :is="item.icon" :size="21" :stroke-width="2.25" />
          </span>
          <component :is="item.icon" v-else :size="20" :stroke-width="isExactActive ? 2.25 : 1.8" />
          <span>{{ item.label }}</span>
        </a>
      </RouterLink>
    </div>
  </nav>
</template>
