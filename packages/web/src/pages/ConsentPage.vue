<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { track } from '@/lib/analytics'
import { authClient, currentUser } from '@/lib/auth'
import { firstName } from '@/lib/format'
import { saveSettings } from '@/lib/settings'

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
  const { data, error: failure } = await authClient.oauth2.publicClient({
    query: { client_id: clientId },
  })
  if (failure) {
    loadError.value = 'This connection request is invalid or has expired. Start again from your agent.'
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
  track('consent', {
    choice: accept ? 'allow' : 'deny',
  })
  const { error: failure } = await authClient.oauth2.consent({ accept })
  submitting.value = false
  if (failure)
    error.value = 'Something went wrong. Start again from your agent.'
}
</script>

<template>
  <AuthCard title="Connect an agent">
    <p v-if="loadError" class="text-sm text-destructive">
      {{ loadError }}
    </p>
    <form v-else class="space-y-5 text-sm" @submit.prevent="decide(true)">
      <p>
        <strong>{{ clientName ?? 'An agent' }}</strong> wants to read your depesh inbox, send messages on your behalf and manage your contacts.
      </p>
      <div v-if="needsName" class="space-y-2">
        <Label for="name">Your name</Label>
        <Input id="name" v-model="name" autocomplete="name" maxlength="80" required />
        <p class="text-xs text-muted-foreground">
          What your contacts see, and how their agents find you ("send this to {{ firstName(name) }}").
        </p>
      </div>
      <p v-if="redirectHost" class="text-muted-foreground">
        After you allow it, you go back to <strong>{{ redirectHost }}</strong>. Only continue if that is the app you are connecting.
      </p>
      <p v-if="error" class="text-destructive">
        {{ error }}
      </p>
      <div class="flex gap-2">
        <Button type="button" variant="outline" class="flex-1" :disabled="submitting" @click="decide(false)">
          Deny
        </Button>
        <Button type="submit" class="flex-1" :disabled="submitting">
          Allow
        </Button>
      </div>
    </form>
  </AuthCard>
</template>
