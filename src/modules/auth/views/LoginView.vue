<script setup lang="ts">
import { ref } from 'vue'
import {
  getAuthEmailForName,
  InvalidLoginNameError,
  signInWithName,
} from '../../../lib/auth'
import { isSupabaseConfigured } from '../../../lib/supabase'

const name = ref('')
const password = ref('')
const errorMessage = ref('')
const isSubmitting = ref(false)

async function submitLogin(): Promise<void> {
  errorMessage.value = ''

  try {
    getAuthEmailForName(name.value)
  } catch (error) {
    errorMessage.value =
      error instanceof InvalidLoginNameError
        ? error.message
        : 'Não foi possível validar o nome de acesso.'
    return
  }

  if (!isSupabaseConfigured) {
    errorMessage.value = 'A autenticação não está configurada neste ambiente.'
    return
  }

  isSubmitting.value = true
  try {
    await signInWithName(name.value, password.value)
  } catch (error) {
    errorMessage.value =
      error instanceof TypeError
        ? 'Não foi possível ligar ao serviço de autenticação. Tenta novamente mais tarde.'
        : error instanceof Error
          ? error.message
          : 'Não foi possível iniciar sessão.'
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <section class="mx-auto flex min-h-[calc(100dvh-3rem)] max-w-sm items-center py-8">
    <div
      class="w-full space-y-6 rounded-3xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl shadow-black/30"
    >
      <header class="space-y-2">
        <p class="text-sm font-semibold uppercase tracking-[0.18em] text-lime-300">
          Gym & Macro Tracker
        </p>
        <h1 class="text-3xl font-semibold tracking-tight">Acesso</h1>
        <p class="text-sm leading-6 text-zinc-400">
          Entra com o teu nome e palavra-passe para aceder aos teus dados.
        </p>
      </header>

      <form class="space-y-4" @submit.prevent="submitLogin">
        <label class="block space-y-2">
          <span class="text-sm font-medium text-zinc-300">Nome</span>
          <input
            v-model="name"
            type="text"
            name="username"
            autocomplete="username"
            autocapitalize="none"
            spellcheck="false"
            required
            maxlength="80"
            :disabled="isSubmitting"
            class="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-base outline-none transition focus:border-lime-300 disabled:opacity-60"
            placeholder="O teu nome de acesso"
          />
        </label>

        <label class="block space-y-2">
          <span class="text-sm font-medium text-zinc-300">Password</span>
          <input
            v-model="password"
            type="password"
            name="password"
            autocomplete="current-password"
            required
            maxlength="128"
            :disabled="isSubmitting"
            class="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-base outline-none transition focus:border-lime-300 disabled:opacity-60"
            placeholder="A tua palavra-passe"
          />
        </label>

        <p
          v-if="errorMessage"
          role="alert"
          class="rounded-xl border border-red-900/70 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          {{ errorMessage }}
        </p>

        <p
          v-if="!isSupabaseConfigured"
          role="status"
          class="rounded-xl border border-amber-900/70 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
        >
          Configura o Supabase para poderes iniciar sessão.
        </p>

        <button
          type="submit"
          :disabled="isSubmitting || !isSupabaseConfigured"
          class="flex w-full items-center justify-center rounded-xl bg-lime-300 px-4 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-lime-200 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {{ isSubmitting ? 'A autenticar…' : 'Entrar' }}
        </button>
      </form>
    </div>
  </section>
</template>
