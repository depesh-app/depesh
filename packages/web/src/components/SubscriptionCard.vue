<script setup lang="ts">
import type { Interval } from '@/lib/billing'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { currentLocale, formatLongDay } from '@/i18n'
import { track } from '@/lib/analytics'
import { fetchBilling, formatPrice, openPortal, SEAT_PRICES, startCheckout } from '@/lib/billing'

const { t } = useI18n()
const route = useRoute()
const queryClient = useQueryClient()

// Back from Polar's checkout, the subscription shows once its webhook lands: poll until then, a minute at most.
const justPaid = ref(route.query.checkout === 'success')
const polls = ref(0)
const { data: billing, error } = useQuery({
  queryKey: ['billing'],
  queryFn: fetchBilling,
  refetchInterval: query => justPaid.value && !query.state.data?.covered && polls.value++ < 20 ? 3000 : false,
})

const live = computed(() => {
  const status = billing.value?.subscription?.status
  return status === 'active' || status === 'trialing'
})
const isOwner = computed(() => !billing.value?.team || billing.value.team.role === 'owner')
const minimumSeats = computed(() => Math.max(1, (billing.value?.members ?? 0) + (billing.value?.pendingInvitations ?? 0)))

const termsUrl = computed(() => currentLocale() === 'fr' ? 'https://depesh.app/fr/conditions' : 'https://depesh.app/terms')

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
  const plan = t(`billing.plan.${sub.interval ?? 'other'}`, { seats: sub.seats }, sub.seats)
  if (sub.status === 'trialing' && sub.trialEnd)
    return `${plan} · ${t('billing.trialUntil', { day: formatLongDay(sub.trialEnd) })}`
  if (sub.cancelAtPeriodEnd && sub.currentPeriodEnd)
    return `${plan} · ${t('billing.endsOn', { day: formatLongDay(sub.currentPeriodEnd) })}`
  return sub.currentPeriodEnd ? `${plan} · ${t('billing.renewsOn', { day: formatLongDay(sub.currentPeriodEnd) })}` : plan
})

// Links from agents and the inbox point at #subscription: the card only exists once the page has loaded.
onMounted(async () => {
  if (route.hash === '#subscription') {
    await nextTick()
    document.getElementById('subscription')?.scrollIntoView()
  }
})

watch(() => billing.value?.covered, (covered) => {
  if (covered && justPaid.value)
    void queryClient.invalidateQueries({ queryKey: ['team'] })
})
</script>

<template>
  <Card id="subscription" class="scroll-mt-6">
    <CardHeader>
      <CardTitle class="flex items-center gap-2">
        {{ t('billing.title') }}
        <Badge v-if="billing?.subscription?.status === 'trialing'" variant="secondary">
          {{ t('billing.trial') }}
        </Badge>
      </CardTitle>
      <CardDescription v-if="billing">
        <template v-if="billing.exempt">
          {{ t('billing.exempt') }}
        </template>
        <template v-else-if="billing.covered && billing.team && billing.team.role !== 'owner'">
          {{ t('billing.coveredByTeam', { team: billing.team.name, owner: billing.team.owner.name || billing.team.owner.email }) }}
        </template>
        <template v-else-if="billing.covered">
          {{ t('billing.covered') }}
        </template>
        <template v-else>
          {{ t('billing.free') }}
        </template>
      </CardDescription>
    </CardHeader>
    <CardContent class="space-y-4">
      <p v-if="error" class="text-sm text-destructive">
        {{ error.message }}
      </p>
      <p v-if="justPaid && billing && !billing.covered" class="text-sm text-muted-foreground">
        {{ t('billing.confirming') }}
      </p>

      <template v-if="billing && !billing.exempt">
        <!-- The owner's running subscription: details here, changes in Polar's portal. -->
        <div v-if="live && isOwner" class="space-y-3">
          <p class="text-sm">
            {{ statusLine }}
          </p>
          <p class="text-sm text-muted-foreground">
            {{ t('billing.seatsUsed', { used: billing.members + billing.pendingInvitations, seats: billing.subscription!.seats }) }}
          </p>
          <div class="flex flex-wrap gap-2">
            <Button size="sm" :disabled="portal.isPending.value" @click="portal.mutate()">
              {{ t('billing.manage') }}
            </Button>
            <Button as-child size="sm" variant="outline">
              <RouterLink :to="{ name: 'team' }">
                {{ t('billing.inviteTeam') }}
              </RouterLink>
            </Button>
          </div>
          <p v-if="portal.error.value" class="text-sm text-destructive">
            {{ portal.error.value.message }}
          </p>
        </div>

        <!-- A member the team's subscription does not cover: only the owner can change that. -->
        <p v-else-if="!billing.covered && billing.team && billing.team.role !== 'owner'" class="text-sm text-muted-foreground">
          {{ t(live ? 'billing.noSeat' : 'billing.teamUnpaid', { team: billing.team.name, owner: billing.team.owner.name || billing.team.owner.email }) }}
        </p>

        <form v-else-if="!billing.covered" class="space-y-4" @submit.prevent="checkout.mutate()">
          <fieldset class="grid gap-2 sm:grid-cols-2">
            <legend class="sr-only">
              {{ t('billing.intervalLabel') }}
            </legend>
            <label
              v-for="option in (['year', 'month'] as const)"
              :key="option"
              class="flex cursor-pointer flex-col gap-0.5 rounded-md border px-3 py-2.5 text-sm has-[:checked]:border-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
            >
              <input v-model="interval" type="radio" name="interval" :value="option" class="sr-only">
              <span class="font-medium">{{ t(`billing.interval.${option}`) }}</span>
              <span class="text-muted-foreground">{{ t(`billing.price.${option}`, { price: formatPrice(SEAT_PRICES[option]) }) }}</span>
            </label>
          </fieldset>
          <div class="space-y-2">
            <Label for="billing-seats">{{ t('billing.seatsLabel') }}</Label>
            <Input id="billing-seats" v-model.number="seats" type="number" :min="minimumSeats" max="1000" class="w-28" />
            <p class="text-xs text-muted-foreground">
              {{ t('billing.seatsHelp', { total: formatPrice(SEAT_PRICES[interval] * Math.max(minimumSeats, seats || 1)) }) }}
            </p>
          </div>
          <p v-if="checkout.error.value" class="text-sm text-destructive">
            {{ checkout.error.value.message }}
          </p>
          <Button type="submit" :disabled="checkout.isPending.value">
            {{ t('billing.startTrial') }}
          </Button>
          <p class="text-xs text-muted-foreground">
            {{ t('billing.trialNote') }}
            <i18n-t keypath="billing.acceptTerms" tag="span">
              <template #terms>
                <a :href="termsUrl" target="_blank" rel="noopener" class="underline underline-offset-4">{{ t('billing.terms') }}</a>
              </template>
            </i18n-t>
          </p>
        </form>
      </template>
    </CardContent>
  </Card>
</template>
