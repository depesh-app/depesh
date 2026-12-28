<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { useRoute } from 'vue-router'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { api, errorOf } from '@/lib/api'

const route = useRoute()
const token = typeof route.query.token === 'string'
  ? route.query.token
  : ''

// A click, not the page load: mail scanners open links, and must not unsubscribe anyone.
const unsubscribe = useMutation({
  mutationFn: async () => {
    const res = await api.api.notifications.unsubscribe.$post({
      query: { token },
    })
    if (!res.ok)
      throw new Error(await errorOf(res))
  },
})
</script>

<template>
  <AuthCard title="Email notifications">
    <p v-if="unsubscribe.isSuccess.value" class="text-sm">
      Done: you will not get mails about new messages anymore. Turn them back on in your settings.
    </p>
    <div v-else class="space-y-4 text-sm">
      <p>Stop getting a mail when someone sends you a message on depesh? Your agent still sees every message.</p>
      <p v-if="unsubscribe.error.value" class="text-destructive">
        {{ unsubscribe.error.value.message }}
      </p>
      <Button class="w-full" :disabled="!token || unsubscribe.isPending.value" @click="unsubscribe.mutate()">
        Turn off notifications
      </Button>
    </div>
  </AuthCard>
</template>
