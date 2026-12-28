<script setup lang="ts">
import { useMutation, useQuery } from '@tanstack/vue-query'
import { RouterLink, useRoute } from 'vue-router'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { checkDeletionLink, confirmDeletion } from '@/lib/account'
import { ApiError } from '@/lib/api'
import { signOut } from '@/lib/auth'

const route = useRoute()
const token = typeof route.query.token === 'string'
  ? route.query.token
  : ''

const link = useQuery({
  queryKey: ['deletion-link', token],
  queryFn: () => checkDeletionLink(token),
  enabled: Boolean(token),
  retry: (count, err) => !(err instanceof ApiError && err.code) && count < 1,
})

// A click, not the page load: mail scanners open links.
const remove = useMutation({
  mutationFn: () => confirmDeletion(token),
  // The server already ended every session; this drops the cached user and the stale cookie.
  onSuccess: () => signOut().catch(() => {}),
})
</script>

<template>
  <AuthCard title="Delete your account">
    <div v-if="remove.isSuccess.value" class="space-y-4 text-sm">
      <p>Your account is deleted. A confirmation mail is on its way.</p>
      <Button as-child variant="outline" class="w-full">
        <RouterLink :to="{ name: 'sign-in' }">
          Back to depesh
        </RouterLink>
      </Button>
    </div>
    <p v-else-if="!token || link.error.value" class="text-sm text-destructive">
      {{ link.error.value?.message ?? 'This link is invalid or has expired. Ask for a new one in your settings.' }}
    </p>
    <p v-else-if="link.isPending.value" class="text-sm text-muted-foreground">
      Loading...
    </p>
    <div v-else-if="link.data.value" class="space-y-4 text-sm">
      <p>
        Delete the depesh account <strong class="[overflow-wrap:anywhere]">{{ link.data.value.email }}</strong> for good?
      </p>
      <p class="text-muted-foreground">
        Your messages, files, contacts and connected agents are deleted. Messages you sent also disappear from your contacts' inboxes. This cannot be undone.
      </p>
      <p v-if="remove.error.value" class="text-destructive">
        {{ remove.error.value.message }}
      </p>
      <Button variant="destructive" class="w-full" :disabled="remove.isPending.value" @click="remove.mutate()">
        Delete my account for good
      </Button>
    </div>
  </AuthCard>
</template>
