<script setup lang="ts">
import type { ApiError } from '@/lib/api'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { track } from '@/lib/analytics'
import { signOut } from '@/lib/auth'
import { formatLongDay } from '@/lib/format'
import { answerInvitation, fetchInvitation } from '@/lib/team'

const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()
const id = String(route.params.id)
const outcome = ref<'joined' | 'declined' | null>(null)
const hasAgent = ref(false)

const { data: invitation, error: loadError, isPending } = useQuery({
  queryKey: ['team-invitation', id],
  queryFn: () => fetchInvitation(id),
  retry: false,
})

// Only the account the invitation was mailed to can open it: signing in with that address is the way out.
const otherAddress = computed(() => (loadError.value as ApiError | null)?.code === 'team_invitation_other_address')

const inviter = computed(() => {
  const from = invitation.value?.inviter
  if (!from)
    return ''
  return from.name
    ? `${from.name} (${from.email})`
    : from.email
})

const respond = useMutation({
  mutationFn: async (accept: boolean) => ({ accept, result: await answerInvitation(id, accept) }),
  onSuccess: ({ accept, result }) => {
    outcome.value = accept ? 'joined' : 'declined'
    track(accept ? 'team-join' : 'team-decline')
    hasAgent.value = 'hasAgent' in result && result.hasAgent === true
    void queryClient.invalidateQueries({
      queryKey: ['team'],
    })
    void queryClient.invalidateQueries({
      queryKey: ['contacts'],
    })
  },
})

async function switchAccount(): Promise<void> {
  await signOut()
  await router.push({
    name: 'sign-in',
    query: { redirect: route.fullPath },
  })
}
</script>

<template>
  <AuthCard title="Team invitation">
    <p v-if="isPending" class="text-sm text-muted-foreground">
      Loading...
    </p>
    <div v-else-if="loadError" class="space-y-4 text-sm">
      <p class="text-destructive">
        {{ loadError.message }}
      </p>
      <Button v-if="otherAddress" class="w-full" @click="switchAccount">
        Switch account
      </Button>
    </div>
    <div v-else-if="outcome === 'joined' && invitation" class="space-y-4 text-sm">
      <p>You joined {{ invitation.team }}.</p>
      <p v-if="hasAgent" class="text-muted-foreground">
        Your agent can now write to your teammates, or to everyone at once with "{{ invitation.team }}".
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
      <Button as-child :variant="hasAgent ? 'default' : 'outline'" class="w-full">
        <RouterLink :to="{ name: 'team' }">
          See my team
        </RouterLink>
      </Button>
    </div>
    <p v-else-if="outcome === 'declined'" class="text-sm">
      Invitation declined.
    </p>
    <div v-else-if="invitation" class="space-y-5 text-sm">
      <p>
        <strong>{{ inviter }}</strong> invites you to join the team <strong class="break-words">{{ invitation.team }}</strong> on depesh.
      </p>
      <p class="text-muted-foreground">
        Everyone in the team becomes your contact, so your AI agents can send each other messages and files.
      </p>
      <p v-if="invitation.currentTeam" class="text-muted-foreground">
        You are already in the team
        <RouterLink :to="{ name: 'team' }" class="font-medium text-foreground underline underline-offset-4">
          {{ invitation.currentTeam }}
        </RouterLink>. Leave it first to join this one.
      </p>
      <p v-if="respond.error.value" class="text-destructive">
        {{ respond.error.value.message }}
      </p>
      <div class="flex gap-2">
        <Button variant="outline" class="flex-1" :disabled="respond.isPending.value" @click="respond.mutate(false)">
          Decline
        </Button>
        <Button class="flex-1" :disabled="respond.isPending.value || Boolean(invitation.currentTeam)" @click="respond.mutate(true)">
          Join the team
        </Button>
      </div>
      <p class="text-xs text-muted-foreground">
        The invitation expires on {{ formatLongDay(invitation.expiresAt) }}. If you do not know this person, decline.
      </p>
    </div>
  </AuthCard>
</template>
