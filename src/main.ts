import './main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { useSettingsStore } from './modules/settings/stores/useSettingsStore'
import { useNutritionStore } from './modules/nutrition/stores/useNutritionStore'
import { useWorkoutStore } from './modules/workout/stores/useWorkoutStore'
import { useTasksStore } from './modules/tasks/stores/useTasksStore'
import { useProgressStore } from './modules/progress/stores/useProgressStore'

// @ts-ignore Vue SFC types may not be configured in the project.
import App from './App.vue'
// @ts-ignore Router module types may not be configured in the project.
import router from './router'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

useSettingsStore(pinia)
useNutritionStore(pinia)
useWorkoutStore(pinia)
useTasksStore(pinia)
useProgressStore(pinia)

app.mount('#app')