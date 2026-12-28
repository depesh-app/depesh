<script setup lang="ts">
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { track } from '@/lib/analytics'
import { authClient, hasSignedOAuthQuery, magicLinkCallback } from '@/lib/auth'

const route = useRoute()
const email = ref('')
const sending = ref(false)
const sentTo = ref<string | null>(null)
const error = ref<string | null>(null)
const connecting = hasSignedOAuthQuery()

async function submit(): Promise<void> {
  sending.value = true
  error.value = null
  const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/')
    ? route.query.redirect
    : '/'
  const { error: failure } = await authClient.signIn.magicLink({
    email: email.value.trim(),
    callbackURL: magicLinkCallback(redirect),
  })
  sending.value = false
  if (failure) {
    error.value = 'Could not send the link. Try again.'
    return
  }
  sentTo.value = email.value.trim()
  track('sign-in-link', {
    from: connecting ? 'agent' : 'app',
  })
}
</script>

<template>
  <AuthCard title="Sign in" :description="connecting ? 'Your agent wants to connect to your depesh inbox. Sign in to continue.' : 'We email you a link, no password needed.'">
    <div v-if="sentTo" class="space-y-2 text-sm">
      <p>
        Check your inbox: a sign-in link is on its way to <strong>{{ sentTo }}</strong>.
      </p>
      <p class="text-muted-foreground">
        Open it in this browser to continue.
      </p>
    </div>
    <form v-else class="space-y-4" @submit.prevent="submit">
      <div class="space-y-2">
        <Label for="email">Email</Label>
        <Input id="email" v-model="email" type="email" autocomplete="email" required autofocus />
      </div>
      <p v-if="error" class="text-sm text-destructive">
        {{ error }}
      </p>
      <Button type="submit" class="w-full" :disabled="sending">
        {{ sending ? 'Sending...' : 'Email me a link' }}
      </Button>
    </form>
  </AuthCard>
</template>
