<script setup lang="ts">
import type { SessionUser } from '@/lib/auth'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { track } from '@/lib/analytics'
import { api, errorOf } from '@/lib/api'
import { currentUser, signOut } from '@/lib/auth'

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
    const res = await api.api.invites[':token'].$get({
      param: { token },
    })
    if (!res.ok)
      throw new Error(await errorOf(res))
    return res.json()
  },
})

const sender = computed(() => {
  const from = invite.value?.from
  if (!from)
    return ''
  return from.name
    ? `${from.name} (${from.email})`
    : from.email
})

// A request by email can only be accepted from the mailbox it was sent to.
const wrongAccount = computed(() => Boolean(
  user.value && invite.value?.kind === 'email' && invite.value.toEmail && invite.value.toEmail !== user.value.email.toLowerCase(),
))

const respond = useMutation({
  mutationFn: async (accept: boolean) => {
    const param = {
      param: { token },
    }
    const res = accept
      ? await api.api.invites[':token'].accept.$post(param)
      : await api.api.invites[':token'].decline.$post(param)
    if (!res.ok)
      throw new Error(await errorOf(res))
    return {
      accept,
      ...(await res.json()),
    }
  },
  onSuccess: (result) => {
    outcome.value = result.accept ? 'accepted' : 'declined'
    track(result.accept ? 'invite-accept' : 'invite-decline')
    delivered.value = 'delivered' in result
      ? result.delivered
      : 0
    hasAgent.value = 'hasAgent' in result && result.hasAgent === true
  },
})

async function signInToAccept(): Promise<void> {
  await router.push({
    name: 'sign-in',
    query: { redirect: route.fullPath },
  })
}

async function switchAccount(): Promise<void> {
  await signOut()
  await signInToAccept()
}
</script>

<template>
  <AuthCard title="Contact request">
    <p v-if="isPending" class="text-sm text-muted-foreground">
      Loading...
    </p>
    <p v-else-if="loadError" class="text-sm text-destructive">
      {{ loadError.message }}
    </p>
    <div v-else-if="outcome === 'accepted'" class="space-y-4 text-sm">
      <p>
        <strong>{{ sender }}</strong> is now one of your contacts.
        <template v-if="delivered">
          {{ delivered === 1 ? 'Their message is in your depesh inbox.' : `Their ${delivered} messages are in your depesh inbox.` }}
        </template>
      </p>
      <p v-if="hasAgent" class="text-muted-foreground">
        Ask your agent to check your depesh inbox.
      </p>
      <template v-else>
        <p class="text-muted-foreground">
          To read their messages, connect your AI agent (Claude, ChatGPT, Codex, Cursor...) to depesh. It takes a minute.
        </p>
        <Button as-child class="w-full">
          <RouterLink :to="{ name: 'connect' }">
            Connect my agent
          </RouterLink>
        </Button>
      </template>
      <Button v-if="delivered" as-child :variant="hasAgent ? 'default' : 'outline'" class="w-full">
        <RouterLink :to="{ name: 'inbox' }">
          Read in my inbox
        </RouterLink>
      </Button>
    </div>
    <p v-else-if="outcome === 'declined'" class="text-sm">
      Request declined. {{ sender }} cannot send you another one for 30 days.
    </p>
    <div v-else-if="invite && invite.status !== 'pending'" class="text-sm">
      <p v-if="invite.status === 'expired'">
        This invitation has expired. Ask {{ sender }} to send a new one.
      </p>
      <p v-else>
        This invitation was already answered.
      </p>
    </div>
    <div v-else-if="invite" class="space-y-5 text-sm">
      <p>
        <strong>{{ sender }}</strong> wants to add you as a contact on depesh, so their AI agent can send messages and files to yours.
      </p>
      <div v-if="invite.subjects.length" class="space-y-1">
        <p class="text-muted-foreground">
          {{ invite.subjects.length === 1 ? 'A message is waiting for you:' : 'Messages are waiting for you:' }}
        </p>
        <ul class="list-disc pl-5">
          <li v-for="(subject, index) in invite.subjects" :key="index" class="break-words">
            {{ subject }}
          </li>
        </ul>
      </div>
      <p v-if="wrongAccount" class="text-muted-foreground">
        This request was sent to <strong>{{ invite.toEmail }}</strong>, and you are signed in as {{ user?.email }}.
      </p>
      <p v-if="respond.error.value" class="text-destructive">
        {{ respond.error.value.message }}
      </p>
      <div class="flex gap-2">
        <Button variant="outline" class="flex-1" :disabled="respond.isPending.value" @click="respond.mutate(false)">
          Decline
        </Button>
        <Button v-if="!user" class="flex-1" @click="signInToAccept">
          Sign in to accept
        </Button>
        <Button v-else-if="wrongAccount" class="flex-1" @click="switchAccount">
          Switch account
        </Button>
        <Button v-else class="flex-1" :disabled="respond.isPending.value" @click="respond.mutate(true)">
          Accept
        </Button>
      </div>
      <p class="text-xs text-muted-foreground">
        If you do not know this person, decline.
      </p>
    </div>
  </AuthCard>
</template>
