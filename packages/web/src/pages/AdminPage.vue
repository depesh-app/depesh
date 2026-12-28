<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { fetchAdminAccounts, fetchAdminOverview } from '@/lib/admin'
import { formatPrice } from '@/lib/billing'
import { formatDay } from '@/lib/format'

// Counts and accounts only: nothing anyone wrote ever reaches this page.
// A non-admin gets a 404 at once: no retry, and the page stays empty.
const { data: overview, error: overviewError } = useQuery({
  queryKey: ['admin', 'overview'],
  queryFn: fetchAdminOverview,
  retry: false,
})
const { data: accounts, error: accountsError } = useQuery({
  queryKey: ['admin', 'accounts'],
  queryFn: fetchAdminAccounts,
  retry: false,
})

const number = (value: number) => new Intl.NumberFormat('en-US').format(value)

const STATUS_LABELS: Partial<Record<string, string>> = { active: 'Active', trialing: 'Trial' }

const tiles = computed(() => {
  const o = overview.value
  if (!o)
    return []
  return [
    {
      label: 'Accounts',
      value: number(o.accounts.total),
      detail: `${o.accounts.last7Days} this week, ${o.accounts.last30Days} in 30 days`,
    },
    {
      label: 'With an agent',
      value: number(o.accounts.withAgent),
      detail: `${o.accounts.total
        ? Math.round(100 * o.accounts.withAgent / o.accounts.total)
        : 0}% of accounts`,
    },
    {
      label: 'Messages, 30 days',
      value: number(o.messages.last30Days),
      detail: `from ${o.messages.senders30Days} senders`,
    },
    {
      label: 'Contact pairs',
      value: number(o.contacts),
      detail: `${o.teams.total} teams, ${o.teams.members} members`,
    },
    {
      label: 'Paying subscriptions',
      value: number(o.subscriptions.active),
      detail: `${o.subscriptions.trialing} in trial, ${o.subscriptions.paidSeats} paid seats`,
    },
    {
      label: 'Monthly revenue',
      value: formatPrice(o.subscriptions.monthlyRevenue),
      detail: 'Paid seats, yearly spread over 12 months, before taxes',
    },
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
        Your own accounts are left out of every figure: admins, and the + variants of their addresses.
      </p>

      <div class="grid gap-3 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Sign-ups per week</CardTitle>
          </CardHeader>
          <CardContent>
            <p v-if="!overview.signupsPerWeek.length" class="text-sm text-muted-foreground">
              Nothing yet.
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
            <CardTitle>Messages per day</CardTitle>
          </CardHeader>
          <CardContent>
            <p v-if="!overview.messages.perDay.length" class="text-sm text-muted-foreground">
              Nothing yet.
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
          <CardTitle>Agents</CardTitle>
          <CardDescription>Accounts per client, by the host of its metadata (verified) or of its redirect address.</CardDescription>
        </CardHeader>
        <CardContent>
          <p v-if="!overview.agents.length" class="text-sm text-muted-foreground">
            Nothing yet.
          </p>
          <ul class="divide-y text-sm">
            <li v-for="agent in overview.agents" :key="`${agent.domain}|${agent.verified}`" class="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
              <span class="flex min-w-0 items-center gap-2">
                <span class="truncate">{{ agent.domain || '?' }}</span>
                <Badge v-if="!agent.verified" variant="outline">unverified</Badge>
              </span>
              <span class="tabular-nums">{{ agent.accounts === 1 ? '1 account' : `${agent.accounts} accounts` }}</span>
            </li>
          </ul>
        </CardContent>
      </Card>
    </template>

    <Card v-if="overview">
      <CardHeader>
        <CardTitle>Accounts</CardTitle>
        <CardDescription>The 200 newest. What people write never shows here.</CardDescription>
      </CardHeader>
      <CardContent class="overflow-x-auto">
        <p v-if="accountsError" class="text-sm text-destructive">
          {{ accountsError.message }}
        </p>
        <table v-else-if="accounts" class="w-full min-w-[40rem] text-sm">
          <thead class="text-left text-muted-foreground">
            <tr class="border-b">
              <th class="py-2 pr-3 font-normal">
                Account
              </th>
              <th class="py-2 pr-3 font-normal">
                Signed up
              </th>
              <th class="py-2 pr-3 text-right font-normal">
                Agents
              </th>
              <th class="py-2 pr-3 text-right font-normal">
                Sent, 30 days
              </th>
              <th class="py-2 pr-3 font-normal">
                Team
              </th>
              <th class="py-2 font-normal">
                Subscription
              </th>
            </tr>
          </thead>
          <tbody class="divide-y">
            <tr v-for="account in accounts" :key="account.id">
              <td class="max-w-[16rem] py-2 pr-3">
                <p class="flex items-center gap-2">
                  <span class="truncate font-medium">{{ account.name || account.email }}</span>
                  <Badge v-if="account.admin" variant="secondary">
                    Admin
                  </Badge>
                  <Badge v-else-if="account.comp" variant="outline">
                    Comp
                  </Badge>
                  <Badge v-if="account.internal && !account.admin" variant="outline">
                    Internal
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
                  {{ account.team.name }}<span v-if="account.team.role === 'owner'" class="text-muted-foreground"> · Owner</span>
                </template>
              </td>
              <td class="py-2 whitespace-nowrap">
                <template v-if="account.subscription?.status">
                  {{ STATUS_LABELS[account.subscription.status] ?? account.subscription.status }} · {{ account.subscription.seats === 1 ? '1 seat' : `${account.subscription.seats} seats` }}
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </CardContent>
    </Card>
  </main>
</template>
