<script setup lang="ts">
import type { Ref } from 'vue'
import { CheckIcon, CopyIcon, ExternalLinkIcon } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useClipboard, useLocalStorage } from '@vueuse/core'
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import claudeDialog from '@/assets/onboarding/claude-add-connector.png'
import AppHeader from '@/components/AppHeader.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { fetchAgents } from '@/lib/account'
import { track } from '@/lib/analytics'
import { currentUser } from '@/lib/auth'
import { fetchContacts, inviteByEmail } from '@/lib/contacts'
import { firstName } from '@/lib/format'
import { fetchOverview } from '@/lib/inbox'
import { saveSettings } from '@/lib/settings'

const queryClient = useQueryClient()
const connectorUrl = `${window.location.origin}/mcp`
const host = window.location.host
const { copy, copied, text: copiedText } = useClipboard()
const isCopied = (value: string) => copied.value && copiedText.value === value

// Where Claude lists connectors; Pro and free accounts are redirected to their own page.
const CLAUDE_CONNECTORS = 'https://claude.ai/customize/connectors'

const APPS = [
  'claude',
  'chatgpt',
  'claude-code',
  'codex',
  'cursor',
] as const
type App = (typeof APPS)[number]
const APP_NAMES: Record<App, string> = {
  'claude': 'Claude',
  'chatgpt': 'ChatGPT',
  'claude-code': 'Claude Code',
  'codex': 'Codex',
  'cursor': 'Cursor',
}
// Remembered on this device: coming back, people see their app's steps.
const app = useLocalStorage<App>('depesh.connect.app', 'claude')
watch(app, to => track('onboarding-app', { app: to }))

/** Copies the connector URL or a setup command, and counts it for the app being set up. */
function copyConnector(value: string): void {
  void copy(value)
  track('copy-connector', { app: app.value })
}

const commands: Record<App, { text: string, commands: string[], note?: string }> = {
  'claude': { text: '', commands: [] },
  'chatgpt': { text: 'On Business and Enterprise plans, add a custom MCP connector in ChatGPT\'s settings and paste the URL.', commands: [] },
  'claude-code': {
    text: 'Run this, then type /mcp in Claude Code to sign in.',
    commands: [`claude mcp add --transport http depesh ${connectorUrl}`],
  },
  'codex': {
    text: 'Run these two commands; the second one signs you in.',
    commands: [`codex mcp add depesh --url ${connectorUrl}`, 'codex mcp login depesh'],
    note: `The first time it sends a file, Codex asks to run curl outside its sandbox: allow it for ${host}.`,
  },
  'cursor': {
    text: 'Add this to ~/.cursor/mcp.json, then click Connect next to depesh in Cursor\'s MCP settings.',
    commands: [
      JSON.stringify({
        mcpServers: {
          depesh: { url: connectorUrl },
        },
      }),
    ],
    note: `Before uploading a file, Cursor asks you to confirm sending it to ${host}.`,
  },
}

const TRY_PROMPT = 'Send me a test message on depesh.'

// Step 1, only when the account has no name yet.
const needsName = ref(false)
const name = ref('')
onMounted(async () => {
  needsName.value = !(await currentUser())?.name
})
const saveName = useMutation({
  mutationFn: () => saveSettings({ name: name.value }),
})
const nameDone = computed(() => saveName.isSuccess.value)

// Steps 3 to 5 check themselves: the page asks every 3 s while one is pending (vue-query pauses in hidden tabs).
const overview = useQuery({
  queryKey: ['inbox', 'overview'],
  queryFn: fetchOverview,
  refetchInterval: (query) => {
    const data = query.state.data
    return data?.hasAgent && data.total > 0
      ? false
      : 3000
  },
})
const connected = computed(() => overview.data.value?.hasAgent === true)
const arrived = computed(() => (overview.data.value?.total ?? 0) > 0)
const agents = useQuery({
  queryKey: ['agents'],
  queryFn: fetchAgents,
  enabled: connected,
})
const agentName = computed(() => agents.data.value?.agents[0]?.name || 'Your agent')

const contacts = useQuery({
  queryKey: ['contacts'],
  queryFn: fetchContacts,
})
const reached = computed(() => {
  const book = contacts.data.value
  return Boolean(book && (book.contacts.length || book.sent.length || book.links.length))
})
const email = ref('')
const invite = useMutation({
  mutationFn: inviteByEmail,
  onSuccess: () => {
    email.value = ''
    void queryClient.invalidateQueries({
      queryKey: ['contacts'],
    })
  },
})

const ready = computed(() => connected.value && arrived.value)

// A step counts when it ticks while the page is open, not when it was already done on arrival.
function countStep(done: Ref<boolean>, loaded: Ref<boolean>, step: string): void {
  let pending = false
  watch([done, loaded], ([isDone, isLoaded]) => {
    if (!isLoaded)
      return
    if (!isDone) {
      pending = true
    }
    else if (pending) {
      pending = false
      track('onboarding-step', { step })
    }
  }, { immediate: true })
}
countStep(connected, overview.isSuccess, 'agent-connected')
countStep(arrived, overview.isSuccess, 'first-message')
countStep(reached, contacts.isSuccess, 'contact')
countStep(ready, overview.isSuccess, 'ready')
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-10 space-y-6">
    <AppHeader />

    <Card>
      <CardHeader>
        <CardTitle>Connect your agent</CardTitle>
        <CardDescription>A few minutes, and your agent can read and send depesh messages.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol class="space-y-8">
          <li v-if="needsName" class="step">
            <span class="marker" :class="nameDone && 'is-done'">
              <CheckIcon v-if="nameDone" class="size-4" />
              <template v-else>1</template>
            </span>
            <div class="min-w-0 space-y-3">
              <h3 class="font-medium">
                Your name
              </h3>
              <template v-if="!nameDone">
                <p class="text-sm text-muted-foreground">
                  What your contacts see, and how their agents find you ("send this to {{ firstName(name) }}").
                </p>
                <form class="flex gap-2" @submit.prevent="saveName.mutate()">
                  <Input v-model="name" aria-label="Your name" autocomplete="name" maxlength="80" required class="flex-1" />
                  <Button type="submit" :disabled="saveName.isPending.value">
                    Save
                  </Button>
                </form>
                <p v-if="saveName.error.value" class="text-sm text-destructive">
                  {{ saveName.error.value.message }}
                </p>
              </template>
            </div>
          </li>

          <li class="step">
            <span class="marker" :class="connected && 'is-done'">
              <CheckIcon v-if="connected" class="size-4" />
              <template v-else>{{ needsName ? 2 : 1 }}</template>
            </span>
            <div class="min-w-0 space-y-4">
              <h3 class="font-medium">
                Add depesh to your AI app
              </h3>
              <Tabs v-model="app">
                <TabsList class="h-auto w-full flex-wrap justify-start" aria-label="Your AI app">
                  <TabsTrigger v-for="choice in APPS" :key="choice" :value="choice" class="flex-none">
                    {{ APP_NAMES[choice] }}
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              <div v-if="app === 'claude'" class="space-y-4 text-sm">
                <Button as-child variant="outline" size="sm">
                  <a :href="CLAUDE_CONNECTORS" target="_blank" rel="noopener noreferrer">
                    Open Claude's connectors
                    <ExternalLinkIcon />
                  </a>
                </Button>
                <p>Click "Add", then "Add custom connector".</p>
                <dl class="space-y-2">
                  <div v-for="field in [{ label: 'Name', value: 'depesh' }, { label: 'URL', value: connectorUrl }]" :key="field.label" class="grid grid-cols-[4.5rem_1fr] items-center gap-2">
                    <dt class="text-muted-foreground">
                      {{ field.label }}
                    </dt>
                    <dd>
                      <InputGroup>
                        <InputGroupInput :model-value="field.value" readonly :aria-label="field.label" class="font-mono text-sm" />
                        <InputGroupAddon align="inline-end">
                          <InputGroupButton size="icon-xs" :aria-label="isCopied(field.value) ? 'Copied' : 'Copy'" @click="field.value === connectorUrl ? copyConnector(field.value) : copy(field.value)">
                            <CheckIcon v-if="isCopied(field.value)" />
                            <CopyIcon v-else />
                          </InputGroupButton>
                        </InputGroupAddon>
                      </InputGroup>
                    </dd>
                  </div>
                </dl>
                <img :src="claudeDialog" alt="Claude's &quot;Add custom connector&quot; window, with the name depesh and the connector URL filled in." width="510" height="396" class="w-full max-w-md rounded-xl border" loading="lazy">
                <p>Click "Continue", then "Connect". Claude opens depesh: confirm with the link you get by email, then click "Allow".</p>
                <ul class="list-disc space-y-1 pl-5 text-muted-foreground">
                  <li>On the free plan, Claude allows one custom connector at a time.</li>
                  <li>On a Team or Enterprise account, only an owner can add it; each member then connects it.</li>
                </ul>
              </div>

              <div v-else class="space-y-3 text-sm">
                <p>{{ commands[app].text }}</p>
                <InputGroup v-if="!commands[app].commands.length">
                  <InputGroupInput :model-value="connectorUrl" readonly aria-label="Connector URL" class="font-mono text-sm" />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton size="icon-xs" :aria-label="isCopied(connectorUrl) ? 'Copied' : 'Copy'" @click="copyConnector(connectorUrl)">
                      <CheckIcon v-if="isCopied(connectorUrl)" />
                      <CopyIcon v-else />
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <InputGroup v-for="command in commands[app].commands" :key="command">
                  <InputGroupInput :model-value="command" readonly :aria-label="APP_NAMES[app]" class="font-mono text-xs" />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton size="icon-xs" :aria-label="isCopied(command) ? 'Copied' : 'Copy'" @click="copyConnector(command)">
                      <CheckIcon v-if="isCopied(command)" />
                      <CopyIcon v-else />
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <p v-if="commands[app].note" class="text-xs text-muted-foreground">
                  {{ commands[app].note }}
                </p>
              </div>
            </div>
          </li>

          <li class="step">
            <span class="marker" :class="connected && 'is-done'">
              <CheckIcon v-if="connected" class="size-4" />
              <template v-else>{{ needsName ? 3 : 2 }}</template>
            </span>
            <div class="min-w-0 space-y-1">
              <h3 class="font-medium">
                Connection
              </h3>
              <p class="text-sm" :class="connected ? '' : 'text-muted-foreground'" aria-live="polite">
                {{ connected ? `${agentName} is connected.` : 'This step checks itself as soon as your agent is connected.' }}
              </p>
            </div>
          </li>

          <li class="step">
            <span class="marker" :class="arrived && 'is-done'">
              <CheckIcon v-if="arrived" class="size-4" />
              <template v-else>{{ needsName ? 4 : 3 }}</template>
            </span>
            <div class="min-w-0 space-y-3 text-sm">
              <h3 class="text-base font-medium">
                First try
              </h3>
              <template v-if="!arrived">
                <p>Ask your agent:</p>
                <InputGroup>
                  <InputGroupInput :model-value="TRY_PROMPT" readonly aria-label="Ask your agent:" />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton size="icon-xs" :aria-label="isCopied(TRY_PROMPT) ? 'Copied' : 'Copy'" @click="copy(TRY_PROMPT)">
                      <CheckIcon v-if="isCopied(TRY_PROMPT)" />
                      <CopyIcon v-else />
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <p class="text-muted-foreground" aria-live="polite">
                  This step checks itself when the message arrives.
                </p>
              </template>
              <p v-else aria-live="polite">
                Your first message arrived.
                <RouterLink :to="{ name: 'inbox' }" class="font-medium underline underline-offset-4">
                  Open it
                </RouterLink>
              </p>
            </div>
          </li>

          <li class="step">
            <span class="marker" :class="reached && 'is-done'">
              <CheckIcon v-if="reached" class="size-4" />
              <template v-else>{{ needsName ? 5 : 4 }}</template>
            </span>
            <div class="min-w-0 space-y-3 text-sm">
              <h3 class="text-base font-medium">
                Add someone
              </h3>
              <p v-if="reached">
                A contact or a request is on its way.
              </p>
              <template v-else>
                <p class="text-muted-foreground">
                  Only contacts can write to each other. They get an email to accept.
                </p>
                <form class="flex gap-2" @submit.prevent="invite.mutate(email)">
                  <Input v-model="email" type="email" placeholder="alex@example.com" aria-label="Email address" required class="flex-1" />
                  <Button type="submit" variant="outline" :disabled="invite.isPending.value">
                    Send a request
                  </Button>
                </form>
                <p v-if="invite.error.value" class="text-destructive">
                  {{ invite.error.value.message }}
                </p>
                <RouterLink :to="{ name: 'contacts' }" class="text-muted-foreground underline underline-offset-4 hover:text-foreground">
                  Or create an invitation link in Contacts.
                </RouterLink>
              </template>
            </div>
          </li>
        </ol>
      </CardContent>
    </Card>

    <div v-if="ready" class="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-4">
      <p class="font-medium">
        All set.
      </p>
      <Button as-child>
        <RouterLink :to="{ name: 'inbox' }">
          Go to my inbox
        </RouterLink>
      </Button>
    </div>
  </main>
</template>

<style scoped>
.step {
  display: grid;
  grid-template-columns: 1.75rem minmax(0, 1fr);
  gap: 0.875rem;
}
.marker {
  display: inline-flex;
  width: 1.75rem;
  height: 1.75rem;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  border: 1px solid var(--border);
  font-size: 0.8rem;
  color: var(--muted-foreground);
  font-variant-numeric: tabular-nums;
}
.marker.is-done {
  border-color: var(--primary);
  background: var(--primary);
  color: var(--primary-foreground);
}
</style>
