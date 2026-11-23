<script setup lang="ts">
import { useMutation, useQuery } from '@tanstack/vue-query'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { checkDeletionLink, confirmDeletion } from '@/lib/account'
import { ApiError } from '@/lib/api'
import { signOut } from '@/lib/auth'

const { t } = useI18n()
const route = useRoute()
const token = typeof route.query.token === 'string' ? route.query.token : ''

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
  <AuthCard :title="t('deleteAccount.title')">
    <div v-if="remove.isSuccess.value" class="space-y-4 text-sm">
      <p>{{ t('deleteAccount.done') }}</p>
      <Button as-child variant="outline" class="w-full">
        <RouterLink :to="{ name: 'sign-in' }">
          {{ t('deleteAccount.back') }}
        </RouterLink>
      </Button>
    </div>
    <p v-else-if="!token || link.error.value" class="text-sm text-destructive">
      {{ link.error.value?.message ?? t('errors.deletion_link_invalid') }}
    </p>
    <p v-else-if="link.isPending.value" class="text-sm text-muted-foreground">
      {{ t('common.loading') }}
    </p>
    <div v-else-if="link.data.value" class="space-y-4 text-sm">
      <i18n-t keypath="deleteAccount.question" tag="p">
        <template #email>
          <strong class="[overflow-wrap:anywhere]">{{ link.data.value.email }}</strong>
        </template>
      </i18n-t>
      <p class="text-muted-foreground">
        {{ t('deleteAccount.consequences') }}
      </p>
      <p v-if="remove.error.value" class="text-destructive">
        {{ remove.error.value.message }}
      </p>
      <Button variant="destructive" class="w-full" :disabled="remove.isPending.value" @click="remove.mutate()">
        {{ t('deleteAccount.confirm') }}
      </Button>
    </div>
  </AuthCard>
</template>
