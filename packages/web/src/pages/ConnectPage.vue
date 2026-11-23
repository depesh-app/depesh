<script setup lang="ts">
import { CheckIcon, CopyIcon } from '@lucide/vue'
import { useClipboard } from '@vueuse/core'
import { onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { currentUser, signOut } from '@/lib/auth'

const router = useRouter()
const connectorUrl = `${window.location.origin}/mcp`
const { copy, copied, text: copiedText } = useClipboard()
const email = ref('')
const hasName = ref(true)

onMounted(async () => {
  const user = await currentUser()
  email.value = user?.email ?? ''
  hasName.value = Boolean(user?.name)
})

async function leave(): Promise<void> {
  await signOut()
  await router.push({ name: 'sign-in' })
}

// Per-client steps get checked against each app before launch; only the Claude Code command is verified so far.
const clients = [
  { name: 'Claude', steps: 'Add a custom connector in Claude\'s settings, paste the URL, then connect.' },
  { name: 'ChatGPT (Business, Enterprise)', steps: 'Add a custom MCP connector in ChatGPT\'s settings and paste the URL.' },
  { name: 'Claude Code', command: `claude mcp add --transport http depesh ${connectorUrl}` },
  { name: 'Codex, Cursor and other MCP clients', steps: 'Add a remote (HTTP) MCP server with this URL.' },
]
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-10 space-y-6">
    <header class="flex items-center justify-between">
      <p class="font-semibold tracking-tight">
        depesh
      </p>
      <div class="flex items-center gap-3 text-sm text-muted-foreground">
        <span>{{ email }}</span>
        <Button as-child variant="ghost" size="sm">
          <RouterLink :to="{ name: 'settings' }">
            Settings
          </RouterLink>
        </Button>
        <Button variant="ghost" size="sm" @click="leave">
          Sign out
        </Button>
      </div>
    </header>

    <p v-if="!hasName" class="rounded-md border px-4 py-3 text-sm">
      Add your name in <RouterLink :to="{ name: 'settings' }" class="underline underline-offset-4">settings</RouterLink>: it is what your contacts see, and how their agents find you.
    </p>

    <Card>
      <CardHeader>
        <CardTitle>Connect your agent</CardTitle>
        <CardDescription>Add depesh as a connector in your AI app, then sign in when it asks.</CardDescription>
      </CardHeader>
      <CardContent class="space-y-6">
        <InputGroup>
          <InputGroupInput :model-value="connectorUrl" readonly aria-label="Connector URL" class="font-mono text-sm" />
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-xs" :aria-label="copied && copiedText === connectorUrl ? 'Copied' : 'Copy the URL'" @click="copy(connectorUrl)">
              <CheckIcon v-if="copied && copiedText === connectorUrl" />
              <CopyIcon v-else />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        <ul class="space-y-4 text-sm">
          <li v-for="client in clients" :key="client.name" class="space-y-1">
            <p class="font-medium">
              {{ client.name }}
            </p>
            <p v-if="client.steps" class="text-muted-foreground">
              {{ client.steps }}
            </p>
            <InputGroup v-else-if="client.command">
              <InputGroupInput :model-value="client.command" readonly :aria-label="`${client.name} command`" class="font-mono text-xs" />
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" :aria-label="copied && copiedText === client.command ? 'Copied' : 'Copy the command'" @click="copy(client.command)">
                  <CheckIcon v-if="copied && copiedText === client.command" />
                  <CopyIcon v-else />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </li>
        </ul>
      </CardContent>
    </Card>
  </main>
</template>
