import { createRouter, createWebHistory } from 'vue-router'
import { currentUser } from '@/lib/auth'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: () => import('@/pages/ConnectPage.vue') },
    { path: '/sign-in', name: 'sign-in', component: () => import('@/pages/SignInPage.vue'), meta: { guest: true } },
    { path: '/consent', name: 'consent', component: () => import('@/pages/ConsentPage.vue') },
  ],
})

router.beforeEach(async (to) => {
  const user = await currentUser()
  if (to.meta.guest)
    return user ? { name: 'home' } : undefined
  if (!user)
    return { name: 'sign-in', query: to.fullPath === '/' ? undefined : { redirect: to.fullPath } }
  return undefined
})
