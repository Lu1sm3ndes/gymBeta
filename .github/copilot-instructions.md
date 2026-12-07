# Regras do Projeto — Gym & Macro Tracker
- Stack: Vue 3 (`<script setup lang="ts">`), TypeScript estrito (sem `any`), Vue Router, Pinia, Tailwind CSS v4, Lucide Icons, Supabase.
- Alvo: Mobile-first PWA para iPhone (tema escuro `bg-zinc-950`, respeitar `env(safe-area-inset-bottom)` e `env(safe-area-inset-top)`).
- Estrutura: Organizar funcionalidades por domínio em `src/modules/` (`dashboard`, `workout`, `nutrition`, `body`).
- Escopo: Alterar apenas o pedido e manter componentes simples e modulares.

## Contexto de domínio
- O ginásio ativo é o Sports Place, em Braga, com equipamento maioritariamente Precor.
- A gestão académica organiza 1 cadeira no 1.º semestre e 2 cadeiras no 2.º semestre; nomes e métodos de avaliação são editáveis.