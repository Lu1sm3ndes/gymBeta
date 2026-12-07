import './main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

// @ts-ignore Vue SFC types may not be configured in the project.
import App from './App.vue'
// @ts-ignore Router module types may not be configured in the project.
import router from './router'

const app = createApp(App)

app.use(createPinia())
app.use(router)

app.mount('#app')