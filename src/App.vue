<template>
  <div class="min-h-dvh bg-zinc-950 text-zinc-100">
    <main class="mx-auto min-h-dvh max-w-xl px-5 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-32">
      <RouterView />
    </main>
    <BottomNav />
  </div>
</template>

<script setup lang="ts">
import { RouterView } from 'vue-router'
import BottomNav from './components/BottomNav.vue'
</script>
