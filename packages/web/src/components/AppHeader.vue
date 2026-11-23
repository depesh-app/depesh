<script setup lang="ts">
import type { SessionUser } from '@/lib/auth'
import { ChartColumnIcon, LogOutIcon, PlugIcon, SettingsIcon, UsersIcon } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AppLogo from '@/components/AppLogo.vue'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { currentUser, isAdmin, signOut } from '@/lib/auth'
import { fetchOverview } from '@/lib/inbox'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const user = ref<SessionUser | null>(null)

onMounted(async () => {
  user.value = await currentUser()
})

const initial = computed(() => (user.value?.name || user.value?.email || '?').charAt(0).toUpperCase())

const { data: overview } = useQuery({ queryKey: ['inbox', 'overview'], queryFn: fetchOverview, refetchInterval: 60_000 })
const unread = computed(() => overview.value?.unread ?? 0)

// The daily pages stay in the bar; setup and account pages live in the menu. The inbox link also covers its messages.
const links = [
  // On phones the inbox takes its short name, so the bar fits next to the avatar.
  { name: 'inbox', label: 'nav.inbox', short: 'nav.inboxShort', pages: ['inbox', 'message'] },
  { name: 'contacts', label: 'nav.contacts', short: 'nav.contacts', pages: ['contacts'] },
] as const

const isActive = (pages: readonly string[]) => pages.includes(String(route.name))

async function leave(): Promise<void> {
  await signOut()
  await router.push({ name: 'sign-in' })
}
</script>

<template>
  <header class="flex items-center justify-between gap-2">
    <nav class="flex min-w-0 items-center gap-0.5 sm:gap-1">
      <RouterLink :to="{ name: 'home' }" class="mr-1 shrink-0 sm:mr-3">
        <AppLogo class="h-6 sm:h-7" />
      </RouterLink>
      <Button v-for="link in links" :key="link.name" as-child variant="ghost" size="sm" :class="isActive(link.pages) && 'bg-accent text-accent-foreground'">
        <RouterLink :to="{ name: link.name }">
          <span class="sm:hidden">{{ t(link.short) }}</span>
          <span class="hidden sm:inline">{{ t(link.label) }}</span>
          <Badge v-if="link.name === 'inbox' && unread" class="h-5 min-w-5 rounded-full px-1.5 tabular-nums" :aria-label="`${unread} ${t('inbox.unread')}`">
            {{ unread }}
          </Badge>
        </RouterLink>
      </Button>
    </nav>

    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <button
          type="button"
          class="shrink-0 rounded-full ring-1 ring-border transition-shadow hover:ring-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          :aria-label="t('nav.account')"
          :title="user?.email"
        >
          <Avatar>
            <AvatarFallback class="text-xs font-semibold">
              {{ initial }}
            </AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="w-60">
        <DropdownMenuLabel v-if="user" class="flex min-w-0 flex-col">
          <span v-if="user.name" class="truncate text-sm font-medium">{{ user.name }}</span>
          <span class="truncate text-xs font-normal text-muted-foreground">{{ user.email }}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem as-child>
          <RouterLink :to="{ name: 'connect' }">
            <PlugIcon />
            {{ t('nav.connect') }}
          </RouterLink>
        </DropdownMenuItem>
        <DropdownMenuItem as-child>
          <RouterLink :to="{ name: 'team' }">
            <UsersIcon />
            {{ t('nav.team') }}
          </RouterLink>
        </DropdownMenuItem>
        <DropdownMenuItem as-child>
          <RouterLink :to="{ name: 'settings' }">
            <SettingsIcon />
            {{ t('nav.settings') }}
          </RouterLink>
        </DropdownMenuItem>
        <DropdownMenuItem v-if="isAdmin(user)" as-child>
          <RouterLink :to="{ name: 'admin' }">
            <ChartColumnIcon />
            {{ t('nav.admin') }}
          </RouterLink>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem @select="leave">
          <LogOutIcon />
          {{ t('common.signOut') }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </header>
</template>
