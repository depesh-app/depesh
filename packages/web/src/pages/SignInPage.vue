<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { currentLocale } from '@/i18n'
import { track } from '@/lib/analytics'
import { authClient, hasSignedOAuthQuery, magicLinkCallback } from '@/lib/auth'

const { t } = useI18n()
const route = useRoute()
const email = ref('')
const sending = ref(false)
const sentTo = ref<string | null>(null)
const error = ref<string | null>(null)
const connecting = hasSignedOAuthQuery()

async function submit(): Promise<void> {
  sending.value = true
  error.value = null
  const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/'
  // The server writes the mail in the language of this page.
  const { error: failure } = await authClient.signIn.magicLink({
    email: email.value.trim(),
    callbackURL: magicLinkCallback(redirect),
    metadata: { locale: currentLocale() },
  })
  sending.value = false
  if (failure) {
    error.value = t('signIn.failed')
    return
  }
  sentTo.value = email.value.trim()
  track('sign-in-link', { from: connecting ? 'agent' : 'app' })
}
</script>

<template>
  <AuthCard :title="t('signIn.title')" :description="connecting ? t('signIn.connecting') : t('signIn.description')">
    <div v-if="sentTo" class="space-y-2 text-sm">
      <i18n-t keypath="signIn.sentTo" tag="p">
        <template #email>
          <strong>{{ sentTo }}</strong>
        </template>
      </i18n-t>
      <p class="text-muted-foreground">
        {{ t('signIn.openHere') }}
      </p>
    </div>
    <form v-else class="space-y-4" @submit.prevent="submit">
      <div class="space-y-2">
        <Label for="email">{{ t('signIn.email') }}</Label>
        <Input id="email" v-model="email" type="email" autocomplete="email" required autofocus />
      </div>
      <p v-if="error" class="text-sm text-destructive">
        {{ error }}
      </p>
      <Button type="submit" class="w-full" :disabled="sending">
        {{ sending ? t('signIn.sending') : t('signIn.sendLink') }}
      </Button>
    </form>
  </AuthCard>
</template>
