import { createRouter, createWebHistory } from 'vue-router'
import { currentUser } from '@/lib/auth'
import { fetchOverview } from '@/lib/inbox'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    // The inbox once there is something to read in it or an agent to read it, the setup page until then.
    {
      path: '/',
      name: 'home',
      component: () => import('@/pages/InboxPage.vue'),
      beforeEnter: async () => {
        const overview = await fetchOverview().catch(() => null)
        return {
          name: overview && (overview.hasAgent || overview.total > 0)
            ? 'inbox'
            : 'connect',
          replace: true,
        }
      },
    },
    {
      path: '/inbox',
      name: 'inbox',
      component: () => import('@/pages/InboxPage.vue'),
    },
    {
      path: '/inbox/:id',
      name: 'message',
      component: () => import('@/pages/MessagePage.vue'),
    },
    {
      path: '/connect',
      name: 'connect',
      component: () => import('@/pages/ConnectPage.vue'),
    },
    {
      path: '/sign-in',
      name: 'sign-in',
      component: () => import('@/pages/SignInPage.vue'),
      meta: { guest: true },
    },
    {
      path: '/consent',
      name: 'consent',
      component: () => import('@/pages/ConsentPage.vue'),
    },
    {
      path: '/contacts',
      name: 'contacts',
      component: () => import('@/pages/ContactsPage.vue'),
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/pages/SettingsPage.vue'),
    },
    {
      path: '/team',
      name: 'team',
      component: () => import('@/pages/TeamPage.vue'),
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('@/pages/AdminPage.vue'),
    },
    // Opened from the invitation mail: only the account it was sent to can see it, so signing in comes first.
    {
      path: '/team/invite/:id',
      name: 'team-invite',
      component: () => import('@/pages/TeamInvitePage.vue'),
    },
    // Opened from a mail or a shared link, often before the reader has an account.
    {
      path: '/invite/:token',
      name: 'invite',
      component: () => import('@/pages/InvitePage.vue'),
      meta: { public: true },
    },
    {
      path: '/unsubscribe',
      name: 'unsubscribe',
      component: () => import('@/pages/UnsubscribePage.vue'),
      meta: { public: true },
    },
    // The link alone confirms, from any browser: it proves the mailbox, as signing in does.
    {
      path: '/account/delete',
      name: 'delete-account',
      component: () => import('@/pages/DeleteAccountPage.vue'),
      meta: { public: true },
    },
  ],
})

router.beforeEach(async (to) => {
  if (to.meta.public)
    return undefined
  const user = await currentUser()
  if (to.meta.guest) {
    return user
      ? { name: 'home' }
      : undefined
  }
  if (!user) {
    return {
      name: 'sign-in',
      query: to.fullPath === '/'
        ? undefined
        : { redirect: to.fullPath },
    }
  }
  return undefined
})
