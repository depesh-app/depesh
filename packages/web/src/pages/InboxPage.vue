<script setup lang="ts">
import type { InboxStatus } from '@/lib/inbox'
import { PaperclipIcon } from '@lucide/vue'
import { useInfiniteQuery, useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatWhen } from '@/i18n'
import { fetchBilling } from '@/lib/billing'
import { displayName, fetchInbox, fetchOverview } from '@/lib/inbox'

const STATUSES = ['open', 'unread', 'done'] as const satisfies InboxStatus[]

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

// In the URL, so going back from a message returns to the same tab.
const status = computed<InboxStatus>({
  get: () => STATUSES.find(s => s === route.query.status) ?? 'open',
  set: value => void router.replace({ query: value === 'open' ? {} : { status: value } }),
})

const { data: overview } = useQuery({ queryKey: ['inbox', 'overview'], queryFn: fetchOverview, refetchInterval: 60_000 })
// Reading and replying stay free: the banner only says what a subscription adds.
const { data: billing } = useQuery({ queryKey: ['billing'], queryFn: fetchBilling })

const inbox = useInfiniteQuery({
  queryKey: computed(() => ['inbox', 'list', status.value]),
  queryFn: ({ pageParam }) => fetchInbox(status.value, pageParam),
  initialPageParam: undefined as string | undefined,
  getNextPageParam: last => last.hasMore ? last.entries.at(-1)?.id : undefined,
  refetchInterval: 60_000,
})

const entries = computed(() => inbox.data.value?.pages.flatMap(page => page.entries) ?? [])
const counts = computed(() => ({ open: overview.value?.open, unread: overview.value?.unread, done: undefined }))
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-10 space-y-6">
    <AppHeader />

    <div v-if="overview && (!overview.hasAgent || overview.requests || billing?.covered === false)" class="space-y-2">
      <p v-if="overview.hasAgent && billing?.covered === false" class="flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 text-sm">
        <span>{{ t('billing.inboxBanner') }}</span>
        <RouterLink :to="{ name: 'settings', hash: '#subscription' }" class="font-medium underline underline-offset-4">
          {{ t('billing.inboxLink') }}
        </RouterLink>
      </p>
      <p v-if="!overview.hasAgent" class="flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 text-sm">
        <span>{{ t('inbox.connectBanner') }}</span>
        <RouterLink :to="{ name: 'connect' }" class="font-medium underline underline-offset-4">
          {{ t('inbox.connectLink') }}
        </RouterLink>
      </p>
      <p v-if="overview.requests" class="flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 text-sm">
        <span>{{ t('inbox.requestsBanner', overview.requests) }}</span>
        <RouterLink :to="{ name: 'contacts' }" class="font-medium underline underline-offset-4">
          {{ t('inbox.requestsLink') }}
        </RouterLink>
      </p>
    </div>

    <Card class="gap-0 py-0">
      <CardContent class="px-0">
        <Tabs v-model="status" class="border-b p-3">
          <TabsList class="w-full">
            <TabsTrigger v-for="value in STATUSES" :key="value" :value="value">
              {{ t(`inbox.tabs.${value}`) }}
              <span v-if="counts[value]" class="text-muted-foreground tabular-nums">{{ counts[value] }}</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div v-if="inbox.isPending.value" class="space-y-3 p-4">
          <Skeleton v-for="n in 3" :key="n" class="h-12 w-full" />
        </div>
        <p v-else-if="inbox.error.value" class="p-6 text-sm text-destructive">
          {{ inbox.error.value.message }}
        </p>
        <p v-else-if="!entries.length" class="p-6 text-center text-sm text-muted-foreground">
          {{ t(`inbox.empty.${status}`) }}
        </p>
        <ul v-else class="divide-y">
          <li v-for="entry in entries" :key="entry.id">
            <RouterLink
              :to="{ name: 'message', params: { id: entry.id } }"
              class="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none"
            >
              <span class="mt-2 size-2 shrink-0 rounded-full" :class="entry.read ? 'bg-transparent' : 'bg-primary'">
                <span v-if="!entry.read" class="sr-only">{{ t('inbox.unread') }}</span>
              </span>
              <span class="min-w-0 flex-1">
                <span class="flex items-baseline justify-between gap-3">
                  <span class="truncate text-sm" :class="entry.read ? 'text-muted-foreground' : 'font-semibold'">
                    {{ displayName(entry.sender) }}
                  </span>
                  <span class="shrink-0 text-xs text-muted-foreground tabular-nums">{{ formatWhen(entry.deliveredAt) }}</span>
                </span>
                <span class="flex items-center gap-2">
                  <span class="truncate text-sm" :class="!entry.read && 'font-medium'">{{ entry.subject }}</span>
                  <span v-if="entry.files" class="flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground" :title="t('inbox.files', entry.files)">
                    <PaperclipIcon class="size-3.5" />
                    {{ entry.files }}
                  </span>
                </span>
              </span>
            </RouterLink>
          </li>
        </ul>
        <div v-if="inbox.hasNextPage.value" class="border-t p-3 text-center">
          <Button variant="ghost" size="sm" :disabled="inbox.isFetchingNextPage.value" @click="inbox.fetchNextPage()">
            {{ t('inbox.loadMore') }}
          </Button>
        </div>
      </CardContent>
    </Card>

    <p class="text-center text-xs text-muted-foreground">
      {{ t('inbox.retention') }}
    </p>
  </main>
</template>
