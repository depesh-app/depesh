<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AuthCard from '@/components/AuthCard.vue'
import { Button } from '@/components/ui/button'
import { authClient } from '@/lib/auth'

const params = new URLSearchParams(window.location.search)
const clientId = params.get('client_id') ?? ''
// Signed by the server with the rest of the query: the consent post fails if it was changed.
const redirectHost = safeHost(params.get('redirect_uri'))
const clientName = ref<string | null>(null)
const error = ref<string | null>(null)
const submitting = ref(false)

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
  const { data, error: failure } = await authClient.oauth2.publicClient({ query: { client_id: clientId } })
  if (failure) {
    error.value = 'This connection request is invalid or has expired. Start again from your agent.'
    return
  }
  clientName.value = data?.client_name ?? null
})

async function decide(accept: boolean): Promise<void> {
  submitting.value = true
  const { error: failure } = await authClient.oauth2.consent({ accept })
  submitting.value = false
  if (failure)
    error.value = failure.message ?? 'Something went wrong. Start again from your agent.'
}
</script>

<template>
  <AuthCard title="Connect an agent">
    <p v-if="error" class="text-sm text-destructive">
      {{ error }}
    </p>
    <div v-else class="space-y-5 text-sm">
      <p>
        <strong>{{ clientName ?? 'An agent' }}</strong> wants to read your depesh inbox, send messages
        on your behalf and manage your contacts.
      </p>
      <p v-if="redirectHost" class="text-muted-foreground">
        After you allow it, you go back to <strong>{{ redirectHost }}</strong>. Only continue if that is the app you are connecting.
      </p>
      <div class="flex gap-2">
        <Button variant="outline" class="flex-1" :disabled="submitting" @click="decide(false)">
          Deny
        </Button>
        <Button class="flex-1" :disabled="submitting" @click="decide(true)">
          Allow
        </Button>
      </div>
    </div>
  </AuthCard>
</template>
