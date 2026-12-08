<template>
  <div class="min-h-dvh bg-zinc-950 text-zinc-100">
    <main
      class="mx-auto min-h-dvh max-w-xl px-5 pt-[calc(1.5rem+env(safe-area-inset-top))]"
      :class="profileSession ? 'pb-32' : 'pb-8'"
    >
      <div v-if="!authInitialized" role="status" class="py-12 text-center text-sm text-zinc-400">
        A carregar a sessão…
      </div>
      <LoginView v-else-if="!profileSession" />
      <RouterView v-else />
    </main>
    <BottomNav v-if="authInitialized && profileSession" />
  </div>
</template>

<script setup lang="ts">
import { RouterView } from 'vue-router'
import BottomNav from './components/BottomNav.vue'
import LoginView from './modules/auth/views/LoginView.vue'
import { authInitialized, initializeAuth, profileSession } from './lib/auth'

void initializeAuth()
</script>
