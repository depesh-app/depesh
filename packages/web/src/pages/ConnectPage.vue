<script setup lang="ts">
import { CheckIcon, CopyIcon } from '@lucide/vue'
import { useClipboard } from '@vueuse/core'
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { currentUser } from '@/lib/auth'

const connectorUrl = `${window.location.origin}/mcp`
const { copy, copied, text: copiedText } = useClipboard()
const hasName = ref(true)

onMounted(async () => {
  hasName.value = Boolean((await currentUser())?.name)
})

interface Client {
  name: string
  steps: string
  commands?: string[]
  note?: string
}

// Claude, Claude Code, Codex and Cursor were checked end to end in production on 2026-11-23; ChatGPT was not.
const clients: Client[] = [
  { name: 'Claude', steps: 'In Claude\'s settings, add a custom connector with this URL, then click Connect and sign in.' },
  {
    name: 'Claude Code',
    steps: 'Run this, then type /mcp in Claude Code to sign in.',
    commands: [`claude mcp add --transport http depesh ${connectorUrl}`],
  },
  {
    name: 'Codex',
    steps: 'Run these two commands; the second one signs you in.',
    commands: [`codex mcp add depesh --url ${connectorUrl}`, 'codex mcp login depesh'],
    note: `The first time it sends a file, Codex asks to run curl outside its sandbox: allow it for ${window.location.host}.`,
  },
  {
    name: 'Cursor',
    steps: 'Add this to ~/.cursor/mcp.json, then click Connect next to depesh in Cursor\'s MCP settings.',
    commands: [JSON.stringify({ mcpServers: { depesh: { url: connectorUrl } } })],
    note: `Before uploading a file, Cursor asks you to confirm sending it to ${window.location.host}.`,
  },
  { name: 'ChatGPT (Business, Enterprise)', steps: 'Add a custom MCP connector in ChatGPT\'s settings and paste the URL.' },
]
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-10 space-y-6">
    <AppHeader />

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
        <ul class="space-y-5 text-sm">
          <li v-for="client in clients" :key="client.name" class="space-y-2">
            <p class="font-medium">
              {{ client.name }}
            </p>
            <p class="text-muted-foreground">
              {{ client.steps }}
            </p>
            <InputGroup v-for="command in client.commands ?? []" :key="command">
              <InputGroupInput :model-value="command" readonly :aria-label="`${client.name} command`" class="font-mono text-xs" />
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" :aria-label="copied && copiedText === command ? 'Copied' : 'Copy'" @click="copy(command)">
                  <CheckIcon v-if="copied && copiedText === command" />
                  <CopyIcon v-else />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <p v-if="client.note" class="text-xs text-muted-foreground">
              {{ client.note }}
            </p>
          </li>
        </ul>
      </CardContent>
    </Card>
  </main>
</template>
