<script setup lang="ts">
import type { SessionUser } from '@/lib/auth'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { track } from '@/lib/analytics'
import { api, errorOf } from '@/lib/api'
import { currentUser, signOut } from '@/lib/auth'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const token = String(route.params.token)
const user = ref<SessionUser | null>(null)
const outcome = ref<'accepted' | 'declined' | null>(null)
const delivered = ref(0)
const hasAgent = ref(false)

onMounted(async () => {
  user.value = await currentUser()
})

const { data: invite, error: loadError, isPending } = useQuery({
  queryKey: ['invite', token],
  queryFn: async () => {
    const res = await api.api.invites[':token'].$get({ param: { token } })
    if (!res.ok)
      throw new Error(await errorOf(res))
    return res.json()
  },
})

const sender = computed(() => {
  const from = invite.value?.from
  if (!from)
    return ''
  return from.name ? `${from.name} (${from.email})` : from.email
})

// A request by email can only be accepted from the mailbox it was sent to.
const wrongAccount = computed(() => Boolean(
  user.value && invite.value?.kind === 'email' && invite.value.toEmail && invite.value.toEmail !== user.value.email.toLowerCase(),
))

const respond = useMutation({
  mutationFn: async (accept: boolean) => {
    const param = { param: { token } }
    const res = accept ? await api.api.invites[':token'].accept.$post(param) : await api.api.invites[':token'].decline.$post(param)
    if (!res.ok)
      throw new Error(await errorOf(res))
    return { accept, ...(await res.json()) }
  },
  onSuccess: (result) => {
    outcome.value = result.accept ? 'accepted' : 'declined'
    track(result.accept ? 'invite-accept' : 'invite-decline')
    delivered.value = 'delivered' in result ? result.delivered : 0
    hasAgent.value = 'hasAgent' in result && result.hasAgent === true
  },
})

async function signInToAccept(): Promise<void> {
  await router.push({ name: 'sign-in', query: { redirect: route.fullPath } })
}

async function switchAccount(): Promise<void> {
  await signOut()
  await signInToAccept()
}
</script>

<template>
  <AuthCard :title="t('invite.title')">
    <p v-if="isPending" class="text-sm text-muted-foreground">
      {{ t('common.loading') }}
    </p>
    <p v-else-if="loadError" class="text-sm text-destructive">
      {{ loadError.message }}
    </p>
    <div v-else-if="outcome === 'accepted'" class="space-y-4 text-sm">
      <p>
        <i18n-t keypath="invite.nowContact" tag="span">
          <template #sender>
            <strong>{{ sender }}</strong>
          </template>
        </i18n-t>
        <template v-if="delivered">
          {{ ' ' }}{{ t('invite.delivered', delivered) }}
        </template>
      </p>
      <p v-if="hasAgent" class="text-muted-foreground">
        {{ t('invite.askAgent') }}
      </p>
      <template v-else>
        <p class="text-muted-foreground">
          {{ t('invite.connectHint') }}
        </p>
        <Button as-child class="w-full">
          <RouterLink :to="{ name: 'connect' }">
            {{ t('invite.connectAgent') }}
          </RouterLink>
        </Button>
      </template>
      <Button v-if="delivered" as-child :variant="hasAgent ? 'default' : 'outline'" class="w-full">
        <RouterLink :to="{ name: 'inbox' }">
          {{ t('invite.openInbox') }}
        </RouterLink>
      </Button>
    </div>
    <p v-else-if="outcome === 'declined'" class="text-sm">
      {{ t('invite.declined', { sender }) }}
    </p>
    <div v-else-if="invite && invite.status !== 'pending'" class="text-sm">
      <p v-if="invite.status === 'expired'">
        {{ t('invite.expired', { sender }) }}
      </p>
      <p v-else>
        {{ t('invite.answered') }}
      </p>
    </div>
    <div v-else-if="invite" class="space-y-5 text-sm">
      <i18n-t keypath="invite.wants" tag="p">
        <template #sender>
          <strong>{{ sender }}</strong>
        </template>
      </i18n-t>
      <div v-if="invite.subjects.length" class="space-y-1">
        <p class="text-muted-foreground">
          {{ t('invite.waiting', invite.subjects.length) }}
        </p>
        <ul class="list-disc pl-5">
          <li v-for="(subject, index) in invite.subjects" :key="index" class="break-words">
            {{ subject }}
          </li>
        </ul>
      </div>
      <i18n-t v-if="wrongAccount" keypath="invite.wrongAccount" tag="p" class="text-muted-foreground">
        <template #email>
          <strong>{{ invite.toEmail }}</strong>
        </template>
        <template #current>
          {{ user?.email }}
        </template>
      </i18n-t>
      <p v-if="respond.error.value" class="text-destructive">
        {{ respond.error.value.message }}
      </p>
      <div class="flex gap-2">
        <Button variant="outline" class="flex-1" :disabled="respond.isPending.value" @click="respond.mutate(false)">
          {{ t('invite.decline') }}
        </Button>
        <Button v-if="!user" class="flex-1" @click="signInToAccept">
          {{ t('invite.signInToAccept') }}
        </Button>
        <Button v-else-if="wrongAccount" class="flex-1" @click="switchAccount">
          {{ t('invite.switchAccount') }}
        </Button>
        <Button v-else class="flex-1" :disabled="respond.isPending.value" @click="respond.mutate(true)">
          {{ t('invite.accept') }}
        </Button>
      </div>
      <p class="text-xs text-muted-foreground">
        {{ t('invite.unknown') }}
      </p>
    </div>
  </AuthCard>
</template>
