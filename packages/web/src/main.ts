import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createApp } from 'vue'
import App from './App.vue'
import { i18n } from './i18n'
import { initAnalytics } from './lib/analytics'
import { initSentry } from './lib/sentry'
import { router } from './router'
import './style.css'

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
})

const app = createApp(App)
initSentry(app)
initAnalytics(router)
app.use(i18n).use(router).use(VueQueryPlugin, { queryClient }).mount('#app')
