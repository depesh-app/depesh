<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { currentUser, signOut } from '@/lib/auth'
import { fetchOverview } from '@/lib/inbox'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const email = ref('')

onMounted(async () => {
  email.value = (await currentUser())?.email ?? ''
})

const { data: overview } = useQuery({ queryKey: ['inbox', 'overview'], queryFn: fetchOverview, refetchInterval: 60_000 })
const unread = computed(() => overview.value?.unread ?? 0)

// A link is active on every page it leads to: the inbox also covers the messages opened from it.
const links = [
  { name: 'inbox', label: 'nav.inbox', pages: ['inbox', 'message'] },
  { name: 'contacts', label: 'nav.contacts', pages: ['contacts'] },
  { name: 'connect', label: 'nav.connect', pages: ['connect'] },
  { name: 'settings', label: 'nav.settings', pages: ['settings'] },
] as const

const isActive = (pages: readonly string[]) => pages.includes(String(route.name))

async function leave(): Promise<void> {
  await signOut()
  await router.push({ name: 'sign-in' })
}
</script>

<template>
  <header class="flex flex-wrap items-center justify-between gap-2">
    <nav class="flex flex-wrap items-center gap-1">
      <RouterLink :to="{ name: 'home' }" class="mr-2 font-semibold tracking-tight">
        depesh
      </RouterLink>
      <Button v-for="link in links" :key="link.name" as-child variant="ghost" size="sm" :class="isActive(link.pages) && 'bg-accent text-accent-foreground'">
        <RouterLink :to="{ name: link.name }">
          {{ t(link.label) }}
          <Badge v-if="link.name === 'inbox' && unread" class="h-5 min-w-5 rounded-full px-1.5 tabular-nums" :aria-label="`${unread} ${t('inbox.unread')}`">
            {{ unread }}
          </Badge>
        </RouterLink>
      </Button>
    </nav>
    <div class="flex items-center gap-2 text-sm text-muted-foreground">
      <span class="truncate">{{ email }}</span>
      <Button variant="ghost" size="sm" @click="leave">
        {{ t('common.signOut') }}
      </Button>
    </div>
  </header>
</template>
