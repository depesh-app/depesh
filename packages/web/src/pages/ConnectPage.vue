<script setup lang="ts">
import { CheckIcon, CopyIcon } from '@lucide/vue'
import { useClipboard } from '@vueuse/core'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { currentUser } from '@/lib/auth'

const { t } = useI18n()
const connectorUrl = `${window.location.origin}/mcp`
const host = window.location.host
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
const clients = computed<Client[]>(() => [
  { name: 'Claude', steps: t('connect.claude') },
  { name: 'Claude Code', steps: t('connect.claudeCode'), commands: [`claude mcp add --transport http depesh ${connectorUrl}`] },
  {
    name: 'Codex',
    steps: t('connect.codex'),
    commands: [`codex mcp add depesh --url ${connectorUrl}`, 'codex mcp login depesh'],
    note: t('connect.codexNote', { host }),
  },
  {
    name: 'Cursor',
    steps: t('connect.cursor'),
    commands: [JSON.stringify({ mcpServers: { depesh: { url: connectorUrl } } })],
    note: t('connect.cursorNote', { host }),
  },
  { name: 'ChatGPT (Business, Enterprise)', steps: t('connect.chatgpt') },
])
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-10 space-y-6">
    <AppHeader />

    <i18n-t v-if="!hasName" keypath="connect.addName" tag="p" class="rounded-md border px-4 py-3 text-sm">
      <template #settings>
        <RouterLink :to="{ name: 'settings' }" class="underline underline-offset-4">
          {{ t('connect.settingsLink') }}
        </RouterLink>
      </template>
    </i18n-t>

    <Card>
      <CardHeader>
        <CardTitle>{{ t('connect.title') }}</CardTitle>
        <CardDescription>{{ t('connect.description') }}</CardDescription>
      </CardHeader>
      <CardContent class="space-y-6">
        <InputGroup>
          <InputGroupInput :model-value="connectorUrl" readonly :aria-label="t('connect.urlLabel')" class="font-mono text-sm" />
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-xs" :aria-label="copied && copiedText === connectorUrl ? t('common.copied') : t('common.copy')" @click="copy(connectorUrl)">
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
              <InputGroupInput :model-value="command" readonly :aria-label="client.name" class="font-mono text-xs" />
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" :aria-label="copied && copiedText === command ? t('common.copied') : t('common.copy')" @click="copy(command)">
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
