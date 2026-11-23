<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { firstName } from '@/i18n'
import { track } from '@/lib/analytics'
import { authClient, currentUser } from '@/lib/auth'
import { saveSettings } from '@/lib/settings'

const { t } = useI18n()
const params = new URLSearchParams(window.location.search)
const clientId = params.get('client_id') ?? ''
// Signed by the server with the rest of the query: the consent post fails if it was changed.
const redirectHost = safeHost(params.get('redirect_uri'))
const clientName = ref<string | null>(null)
const loadError = ref<string | null>(null)
const error = ref<string | null>(null)
const submitting = ref(false)
// Magic-link accounts start without a name; this is the one page every new user of an agent goes through.
const needsName = ref(false)
const name = ref('')

function safeHost(url: string | null): string | null {
  if (!url)
    return null
  try {
    return new URL(url).host
  }
  catch {
    return null
  }
}

onMounted(async () => {
  needsName.value = !(await currentUser())?.name
  const { data, error: failure } = await authClient.oauth2.publicClient({ query: { client_id: clientId } })
  if (failure) {
    loadError.value = t('consent.invalid')
    return
  }
  clientName.value = data?.client_name ?? null
})

async function decide(accept: boolean): Promise<void> {
  submitting.value = true
  error.value = null
  try {
    if (accept && needsName.value)
      await saveSettings({ name: name.value })
  }
  catch (failure) {
    error.value = (failure as Error).message
    submitting.value = false
    return
  }
  // Sent before the call: on success the browser leaves for the agent's app (the tracker's request survives it).
  track('consent', { choice: accept ? 'allow' : 'deny' })
  const { error: failure } = await authClient.oauth2.consent({ accept })
  submitting.value = false
  if (failure)
    error.value = t('consent.failed')
}
</script>

<template>
  <AuthCard :title="t('consent.title')">
    <p v-if="loadError" class="text-sm text-destructive">
      {{ loadError }}
    </p>
    <form v-else class="space-y-5 text-sm" @submit.prevent="decide(true)">
      <i18n-t keypath="consent.wants" tag="p">
        <template #client>
          <strong>{{ clientName ?? t('consent.anAgent') }}</strong>
        </template>
      </i18n-t>
      <div v-if="needsName" class="space-y-2">
        <Label for="name">{{ t('consent.yourName') }}</Label>
        <Input id="name" v-model="name" autocomplete="name" maxlength="80" required />
        <p class="text-xs text-muted-foreground">
          {{ t('consent.nameHelp', { first: firstName(name) }) }}
        </p>
      </div>
      <i18n-t v-if="redirectHost" keypath="consent.returnTo" tag="p" class="text-muted-foreground">
        <template #host>
          <strong>{{ redirectHost }}</strong>
        </template>
      </i18n-t>
      <p v-if="error" class="text-destructive">
        {{ error }}
      </p>
      <div class="flex gap-2">
        <Button type="button" variant="outline" class="flex-1" :disabled="submitting" @click="decide(false)">
          {{ t('consent.deny') }}
        </Button>
        <Button type="submit" class="flex-1" :disabled="submitting">
          {{ t('consent.allow') }}
        </Button>
      </div>
    </form>
  </AuthCard>
</template>
