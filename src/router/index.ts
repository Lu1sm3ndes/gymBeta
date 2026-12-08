import { createRouter, createWebHistory } from 'vue-router'
import { flushPendingSync } from '../lib/offlineSync'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: '/dashboard',
    },
    {
      path: '/workout',
      name: 'workout',
      component: () => import('../modules/workout/views/WorkoutView.vue'),
    },
    {
      path: '/nutrition',
      name: 'nutrition',
      component: () => import('../modules/nutrition/views/NutritionView.vue'),
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('../modules/dashboard/views/DashboardView.vue'),
    },
    {
      path: '/tasks',
      name: 'tasks',
      component: () => import('../modules/tasks/views/TasksView.vue'),
    },
    {
      path: '/progress',
      name: 'progress',
      component: () => import('../modules/progress/views/ProgressView.vue'),
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('../modules/settings/views/SettingsView.vue'),
    },
  ],
})

router.afterEach(() => {
  void flushPendingSync()
})

export default router
