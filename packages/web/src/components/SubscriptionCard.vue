<script setup lang="ts">
import type { Interval } from '@/lib/billing'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { track } from '@/lib/analytics'
import { fetchBilling, formatPrice, openPortal, SEAT_PRICES, startCheckout } from '@/lib/billing'
import { formatLongDay } from '@/lib/format'

const INTERVAL_LABELS: Record<Interval, string> = { year: 'Yearly', month: 'Monthly' }

const PRICE_LINES: Record<Interval, (price: string) => string> = {
  year: price => `${price} per person per year, two months free`,
  month: price => `${price} per person per month`,
}

const route = useRoute()
const queryClient = useQueryClient()

// Back from Polar's checkout, the subscription shows once its webhook lands: poll until then, a minute at most.
const justPaid = ref(route.query.checkout === 'success')
const polls = ref(0)
const { data: billing, error } = useQuery({
  queryKey: ['billing'],
  queryFn: fetchBilling,
  refetchInterval: query => justPaid.value && !query.state.data?.covered && polls.value++ < 20
    ? 3000
    : false,
})

const live = computed(() => {
  const status = billing.value?.subscription?.status
  return status === 'active' || status === 'trialing'
})
const isOwner = computed(() => !billing.value?.team || billing.value.team.role === 'owner')
const minimumSeats = computed(() => Math.max(1, (billing.value?.members ?? 0) + (billing.value?.pendingInvitations ?? 0)))

const TERMS_URL = 'https://depesh.app/terms'

const interval = ref<Interval>('year')
const seats = ref(1)
watch(minimumSeats, (value) => {
  seats.value = Math.max(seats.value, value)
}, { immediate: true })

const checkout = useMutation({
  mutationFn: () => startCheckout(interval.value, Math.max(minimumSeats.value, Math.floor(seats.value) || 1)),
  onSuccess: ({ url }) => {
    track('checkout', { interval: interval.value })
    window.location.assign(url)
  },
})

const portal = useMutation({
  mutationFn: openPortal,
  onSuccess: ({ url }) => window.location.assign(url),
})

const statusLine = computed(() => {
  const sub = billing.value?.subscription
  if (!sub || !live.value)
    return ''
  const count = sub.seats === 1
    ? '1 seat'
    : `${sub.seats} seats`
  const plan = sub.interval
    ? `${INTERVAL_LABELS[sub.interval]}, ${count}`
    : count
  if (sub.status === 'trialing' && sub.trialEnd)
    return `${plan} · trial until ${formatLongDay(sub.trialEnd)}`
  if (sub.cancelAtPeriodEnd && sub.currentPeriodEnd)
    return `${plan} · ends on ${formatLongDay(sub.currentPeriodEnd)}`
  return sub.currentPeriodEnd
    ? `${plan} · renews on ${formatLongDay(sub.currentPeriodEnd)}`
    : plan
})

// Links from agents and the inbox point at #subscription: the card only exists once the page has loaded.
onMounted(async () => {
  if (route.hash === '#subscription') {
    await nextTick()
    document.getElementById('subscription')?.scrollIntoView()
  }
})

watch(() => billing.value?.covered, (covered) => {
  if (covered && justPaid.value) {
    void queryClient.invalidateQueries({
      queryKey: ['team'],
    })
  }
})
</script>

<template>
  <!-- A self-hosted instance sells nothing: no card. -->
  <Card v-if="error || billing?.enabled" id="subscription" class="scroll-mt-6">
    <CardHeader>
      <CardTitle class="flex items-center gap-2">
        Subscription
        <Badge v-if="billing?.subscription?.status === 'trialing'" variant="secondary">
          Trial
        </Badge>
      </CardTitle>
      <CardDescription v-if="billing">
        <template v-if="billing.exempt">
          Your account needs no subscription: your agent can write to anyone.
        </template>
        <template v-else-if="billing.covered && billing.team && billing.team.role !== 'owner'">
          You are covered by the subscription of {{ billing.team.name }}, which {{ billing.team.owner.name || billing.team.owner.email }} manages.
        </template>
        <template v-else-if="billing.covered">
          Your agent can write to anyone, add contacts, and use groups and your team.
        </template>
        <template v-else>
          Without a subscription, your agent reads your inbox, replies to the people in a thread and writes to you. With one, it can write to anyone, add contacts, and use groups and teams.
        </template>
      </CardDescription>
    </CardHeader>
    <CardContent class="space-y-4">
      <p v-if="error" class="text-sm text-destructive">
        {{ error.message }}
      </p>
      <p v-if="justPaid && billing && !billing.covered" class="text-sm text-muted-foreground">
        Payment received. Your subscription shows here as soon as Polar confirms it.
      </p>

      <template v-if="billing && !billing.exempt">
        <!-- The owner's running subscription: details here, changes in Polar's portal. -->
        <div v-if="live && isOwner" class="space-y-3">
          <p class="text-sm">
            {{ statusLine }}
          </p>
          <p class="text-sm text-muted-foreground">
            Seats used: {{ billing.members + billing.pendingInvitations }} of {{ billing.subscription!.seats }}, counting pending invitations.
          </p>
          <div class="flex flex-wrap gap-2">
            <Button size="sm" :disabled="portal.isPending.value" @click="portal.mutate()">
              Manage billing
            </Button>
            <Button as-child size="sm" variant="outline">
              <RouterLink :to="{ name: 'team' }">
                Invite to the team
              </RouterLink>
            </Button>
          </div>
          <p v-if="portal.error.value" class="text-sm text-destructive">
            {{ portal.error.value.message }}
          </p>
        </div>

        <!-- A member the team's subscription does not cover: only the owner can change that. -->
        <p v-else-if="!billing.covered && billing.team && billing.team.role !== 'owner'" class="text-sm text-muted-foreground">
          <template v-if="live">
            The subscription of {{ billing.team.name }} has no seat left for you. Ask {{ billing.team.owner.name || billing.team.owner.email }} to add one.
          </template>
          <template v-else>
            {{ billing.team.name }} has no subscription running. Ask {{ billing.team.owner.name || billing.team.owner.email }}, who manages it.
          </template>
        </p>

        <form v-else-if="!billing.covered" class="space-y-4" @submit.prevent="checkout.mutate()">
          <fieldset class="grid gap-2 sm:grid-cols-2">
            <legend class="sr-only">
              Billing period
            </legend>
            <label
              v-for="option in (['year', 'month'] as const)"
              :key="option"
              class="flex cursor-pointer flex-col gap-0.5 rounded-md border px-3 py-2.5 text-sm has-[:checked]:border-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
            >
              <input v-model="interval" type="radio" name="interval" :value="option" class="sr-only">
              <span class="font-medium">{{ INTERVAL_LABELS[option] }}</span>
              <span class="text-muted-foreground">{{ PRICE_LINES[option](formatPrice(SEAT_PRICES[option])) }}</span>
            </label>
          </fieldset>
          <div class="space-y-2">
            <Label for="billing-seats">Seats</Label>
            <Input id="billing-seats" v-model.number="seats" type="number" :min="minimumSeats" max="1000" class="w-28" />
            <p class="text-xs text-muted-foreground">
              One per person in your team, you included. {{ formatPrice(SEAT_PRICES[interval] * Math.max(minimumSeats, seats || 1)) }} in all, before taxes. You can change it later.
            </p>
          </div>
          <p v-if="checkout.error.value" class="text-sm text-destructive">
            {{ checkout.error.value.message }}
          </p>
          <Button type="submit" :disabled="checkout.isPending.value">
            Start the 14-day trial
          </Button>
          <p class="text-xs text-muted-foreground">
            Polar handles the payment. A card is asked up front and charged when the trial ends; cancel any time before from the billing portal.
            Starting the trial means you accept the <a :href="TERMS_URL" target="_blank" rel="noopener" class="underline underline-offset-4">terms of service</a>.
          </p>
        </form>
      </template>
    </CardContent>
  </Card>
</template>
