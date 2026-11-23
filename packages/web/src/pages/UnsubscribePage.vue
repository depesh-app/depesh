<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { api, errorOf } from '@/lib/api'

const { t } = useI18n()
const route = useRoute()
const token = typeof route.query.token === 'string' ? route.query.token : ''

// A click, not the page load: mail scanners open links, and must not unsubscribe anyone.
const unsubscribe = useMutation({
  mutationFn: async () => {
    const res = await api.api.notifications.unsubscribe.$post({ query: { token } })
    if (!res.ok)
      throw new Error(await errorOf(res))
  },
})
</script>

<template>
  <AuthCard :title="t('unsubscribe.title')">
    <p v-if="unsubscribe.isSuccess.value" class="text-sm">
      {{ t('unsubscribe.done') }}
    </p>
    <div v-else class="space-y-4 text-sm">
      <p>{{ t('unsubscribe.question') }}</p>
      <p v-if="unsubscribe.error.value" class="text-destructive">
        {{ unsubscribe.error.value.message }}
      </p>
      <Button class="w-full" :disabled="!token || unsubscribe.isPending.value" @click="unsubscribe.mutate()">
        {{ t('unsubscribe.turnOff') }}
      </Button>
    </div>
  </AuthCard>
</template>
