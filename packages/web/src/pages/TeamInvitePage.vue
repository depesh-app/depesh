<script setup lang="ts">
import type { ApiError } from '@/lib/api'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { formatLongDay } from '@/i18n'
import { track } from '@/lib/analytics'
import { signOut } from '@/lib/auth'
import { answerInvitation, fetchInvitation } from '@/lib/team'

const { t } = useI18n()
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
  return from.name ? `${from.name} (${from.email})` : from.email
})

const respond = useMutation({
  mutationFn: async (accept: boolean) => ({ accept, result: await answerInvitation(id, accept) }),
  onSuccess: ({ accept, result }) => {
    outcome.value = accept ? 'joined' : 'declined'
    track(accept ? 'team-join' : 'team-decline')
    hasAgent.value = 'hasAgent' in result && result.hasAgent === true
    void queryClient.invalidateQueries({ queryKey: ['team'] })
    void queryClient.invalidateQueries({ queryKey: ['contacts'] })
  },
})

async function switchAccount(): Promise<void> {
  await signOut()
  await router.push({ name: 'sign-in', query: { redirect: route.fullPath } })
}
</script>

<template>
  <AuthCard :title="t('teamInvite.title')">
    <p v-if="isPending" class="text-sm text-muted-foreground">
      {{ t('common.loading') }}
    </p>
    <div v-else-if="loadError" class="space-y-4 text-sm">
      <p class="text-destructive">
        {{ loadError.message }}
      </p>
      <Button v-if="otherAddress" class="w-full" @click="switchAccount">
        {{ t('invite.switchAccount') }}
      </Button>
    </div>
    <div v-else-if="outcome === 'joined' && invitation" class="space-y-4 text-sm">
      <p>{{ t('teamInvite.joined', { team: invitation.team }) }}</p>
      <p v-if="hasAgent" class="text-muted-foreground">
        {{ t('teamInvite.askAgent', { team: invitation.team }) }}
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
      <Button as-child :variant="hasAgent ? 'default' : 'outline'" class="w-full">
        <RouterLink :to="{ name: 'team' }">
          {{ t('teamInvite.seeTeam') }}
        </RouterLink>
      </Button>
    </div>
    <p v-else-if="outcome === 'declined'" class="text-sm">
      {{ t('teamInvite.declined') }}
    </p>
    <div v-else-if="invitation" class="space-y-5 text-sm">
      <i18n-t keypath="teamInvite.wants" tag="p">
        <template #inviter>
          <strong>{{ inviter }}</strong>
        </template>
        <template #team>
          <strong class="break-words">{{ invitation.team }}</strong>
        </template>
      </i18n-t>
      <p class="text-muted-foreground">
        {{ t('teamInvite.explain') }}
      </p>
      <i18n-t v-if="invitation.currentTeam" keypath="teamInvite.alreadyInTeam" tag="p" class="text-muted-foreground">
        <template #team>
          <RouterLink :to="{ name: 'team' }" class="font-medium text-foreground underline underline-offset-4">
            {{ invitation.currentTeam }}
          </RouterLink>
        </template>
      </i18n-t>
      <p v-if="respond.error.value" class="text-destructive">
        {{ respond.error.value.message }}
      </p>
      <div class="flex gap-2">
        <Button variant="outline" class="flex-1" :disabled="respond.isPending.value" @click="respond.mutate(false)">
          {{ t('invite.decline') }}
        </Button>
        <Button class="flex-1" :disabled="respond.isPending.value || Boolean(invitation.currentTeam)" @click="respond.mutate(true)">
          {{ t('teamInvite.join') }}
        </Button>
      </div>
      <p class="text-xs text-muted-foreground">
        {{ t('teamInvite.expires', { day: formatLongDay(invitation.expiresAt) }) }}
      </p>
    </div>
  </AuthCard>
</template>
