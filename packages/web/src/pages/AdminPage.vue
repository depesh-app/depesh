<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeader from '@/components/AppHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { currentLocale, formatDay } from '@/i18n'
import { fetchAdminAccounts, fetchAdminOverview } from '@/lib/admin'
import { formatPrice } from '@/lib/billing'

// Counts and accounts only: nothing anyone wrote ever reaches this page.
const { t } = useI18n()
// A non-admin gets a 404 at once: no retry, and the page stays empty.
const { data: overview, error: overviewError } = useQuery({ queryKey: ['admin', 'overview'], queryFn: fetchAdminOverview, retry: false })
const { data: accounts, error: accountsError } = useQuery({ queryKey: ['admin', 'accounts'], queryFn: fetchAdminAccounts, retry: false })

const number = (value: number) => new Intl.NumberFormat(currentLocale()).format(value)

const tiles = computed(() => {
  const o = overview.value
  if (!o)
    return []
  return [
    { label: t('admin.accounts'), value: number(o.accounts.total), detail: t('admin.accountsDetail', { week: o.accounts.last7Days, month: o.accounts.last30Days }) },
    { label: t('admin.withAgent'), value: number(o.accounts.withAgent), detail: t('admin.withAgentDetail', { percent: o.accounts.total ? Math.round(100 * o.accounts.withAgent / o.accounts.total) : 0 }) },
    { label: t('admin.messages'), value: number(o.messages.last30Days), detail: t('admin.messagesDetail', { senders: o.messages.senders30Days }) },
    { label: t('admin.contacts'), value: number(o.contacts), detail: t('admin.teamsDetail', { teams: o.teams.total, members: o.teams.members }) },
    { label: t('admin.subscriptions'), value: number(o.subscriptions.active), detail: t('admin.subscriptionsDetail', { trialing: o.subscriptions.trialing, seats: o.subscriptions.paidSeats }) },
    { label: t('admin.revenue'), value: formatPrice(o.subscriptions.monthlyRevenue), detail: t('admin.revenueDetail') },
  ]
})

// Bars scaled to the busiest bucket: enough to see a trend without a chart library.
function scaled(buckets: { start: string, count: number }[]) {
  const max = Math.max(1, ...buckets.map(b => b.count))
  return buckets.map(b => ({ ...b, width: `${Math.max(2, Math.round(100 * b.count / max))}%` }))
}
</script>

<template>
  <main class="mx-auto max-w-4xl px-4 py-10 space-y-6">
    <AppHeader />

    <p v-if="overviewError" class="text-sm text-destructive">
      {{ overviewError.message }}
    </p>

    <template v-if="overview">
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Card v-for="tile in tiles" :key="tile.label" class="gap-1 py-4">
          <CardHeader class="px-4">
            <CardDescription>{{ tile.label }}</CardDescription>
            <CardTitle class="text-2xl tabular-nums">
              {{ tile.value }}
            </CardTitle>
          </CardHeader>
          <CardContent class="px-4 text-xs text-muted-foreground">
            {{ tile.detail }}
          </CardContent>
        </Card>
      </div>
      <p class="-mt-3 text-xs text-muted-foreground">
        {{ t('admin.excluded') }}
      </p>

      <div class="grid gap-3 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{{ t('admin.signupsTitle') }}</CardTitle>
          </CardHeader>
          <CardContent>
            <p v-if="!overview.signupsPerWeek.length" class="text-sm text-muted-foreground">
              {{ t('admin.none') }}
            </p>
            <ul class="space-y-1.5 text-sm">
              <li v-for="bucket in scaled(overview.signupsPerWeek)" :key="bucket.start" class="grid grid-cols-[6rem_1fr_2.5rem] items-center gap-2">
                <span class="text-muted-foreground">{{ formatDay(bucket.start) }}</span>
                <span class="h-2 rounded-sm bg-foreground/70" :style="{ width: bucket.width }" />
                <span class="text-right tabular-nums">{{ bucket.count }}</span>
              </li>
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{{ t('admin.messagesTitle') }}</CardTitle>
          </CardHeader>
          <CardContent>
            <p v-if="!overview.messages.perDay.length" class="text-sm text-muted-foreground">
              {{ t('admin.none') }}
            </p>
            <ul class="space-y-1.5 text-sm">
              <li v-for="bucket in scaled(overview.messages.perDay)" :key="bucket.start" class="grid grid-cols-[6rem_1fr_2.5rem] items-center gap-2">
                <span class="text-muted-foreground">{{ formatDay(bucket.start) }}</span>
                <span class="h-2 rounded-sm bg-foreground/70" :style="{ width: bucket.width }" />
                <span class="text-right tabular-nums">{{ bucket.count }}</span>
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{{ t('admin.agentsTitle') }}</CardTitle>
          <CardDescription>{{ t('admin.agentsDescription') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <p v-if="!overview.agents.length" class="text-sm text-muted-foreground">
            {{ t('admin.none') }}
          </p>
          <ul class="divide-y text-sm">
            <li v-for="agent in overview.agents" :key="`${agent.domain}|${agent.verified}`" class="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
              <span class="flex min-w-0 items-center gap-2">
                <span class="truncate">{{ agent.domain || '?' }}</span>
                <Badge v-if="!agent.verified" variant="outline">{{ t('admin.unverified') }}</Badge>
              </span>
              <span class="tabular-nums">{{ t('admin.accountsCount', agent.accounts) }}</span>
            </li>
          </ul>
        </CardContent>
      </Card>
    </template>

    <Card v-if="overview">
      <CardHeader>
        <CardTitle>{{ t('admin.accountsTitle') }}</CardTitle>
        <CardDescription>{{ t('admin.accountsDescription') }}</CardDescription>
      </CardHeader>
      <CardContent class="overflow-x-auto">
        <p v-if="accountsError" class="text-sm text-destructive">
          {{ accountsError.message }}
        </p>
        <table v-else-if="accounts" class="w-full min-w-[40rem] text-sm">
          <thead class="text-left text-muted-foreground">
            <tr class="border-b">
              <th class="py-2 pr-3 font-normal">
                {{ t('admin.colAccount') }}
              </th>
              <th class="py-2 pr-3 font-normal">
                {{ t('admin.colSince') }}
              </th>
              <th class="py-2 pr-3 text-right font-normal">
                {{ t('admin.colAgents') }}
              </th>
              <th class="py-2 pr-3 text-right font-normal">
                {{ t('admin.colSent') }}
              </th>
              <th class="py-2 pr-3 font-normal">
                {{ t('admin.colTeam') }}
              </th>
              <th class="py-2 font-normal">
                {{ t('admin.colPlan') }}
              </th>
            </tr>
          </thead>
          <tbody class="divide-y">
            <tr v-for="account in accounts" :key="account.id">
              <td class="max-w-[16rem] py-2 pr-3">
                <p class="flex items-center gap-2">
                  <span class="truncate font-medium">{{ account.name || account.email }}</span>
                  <Badge v-if="account.admin" variant="secondary">
                    {{ t('nav.admin') }}
                  </Badge>
                  <Badge v-else-if="account.comp" variant="outline">
                    {{ t('admin.comp') }}
                  </Badge>
                  <Badge v-if="account.internal && !account.admin" variant="outline">
                    {{ t('admin.internal') }}
                  </Badge>
                </p>
                <p v-if="account.name" class="truncate text-muted-foreground">
                  {{ account.email }}
                </p>
              </td>
              <td class="py-2 pr-3 whitespace-nowrap text-muted-foreground">
                {{ formatDay(account.createdAt) }}
              </td>
              <td class="py-2 pr-3 text-right tabular-nums">
                {{ account.agents }}
              </td>
              <td class="py-2 pr-3 text-right tabular-nums">
                {{ account.sent30Days }}
              </td>
              <td class="max-w-[10rem] truncate py-2 pr-3">
                <template v-if="account.team">
                  {{ account.team.name }}<span v-if="account.team.role === 'owner'" class="text-muted-foreground"> · {{ t('team.owner') }}</span>
                </template>
              </td>
              <td class="py-2 whitespace-nowrap">
                <template v-if="account.subscription?.status">
                  {{ t(`admin.status.${account.subscription.status}`, account.subscription.status) }} · {{ t('admin.seats', account.subscription.seats) }}
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </CardContent>
    </Card>
  </main>
</template>
