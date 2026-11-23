<script setup lang="ts">
import type { Ref } from 'vue'
import { CheckIcon, CopyIcon, ExternalLinkIcon } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useClipboard, useLocalStorage } from '@vueuse/core'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import claudeDialogEn from '@/assets/onboarding/claude-add-connector-en.png'
import claudeDialogFr from '@/assets/onboarding/claude-add-connector-fr.png'
import AppHeader from '@/components/AppHeader.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { firstName } from '@/i18n'
import { fetchAgents } from '@/lib/account'
import { track } from '@/lib/analytics'
import { currentUser } from '@/lib/auth'
import { fetchContacts, inviteByEmail } from '@/lib/contacts'
import { fetchOverview } from '@/lib/inbox'
import { saveSettings } from '@/lib/settings'

const { t, locale } = useI18n()
const queryClient = useQueryClient()
const connectorUrl = `${window.location.origin}/mcp`
const host = window.location.host
const { copy, copied, text: copiedText } = useClipboard()
const isCopied = (value: string) => copied.value && copiedText.value === value

// Where Claude lists connectors; Pro and free accounts are redirected to their own page.
const CLAUDE_CONNECTORS = 'https://claude.ai/customize/connectors'
// Claude's "Add custom connector" window, in the language the page is shown in.
const claudeDialog = computed(() => locale.value === 'fr'
  ? { src: claudeDialogFr, width: 508, height: 444 }
  : { src: claudeDialogEn, width: 510, height: 396 })

const APPS = ['claude', 'chatgpt', 'claude-code', 'codex', 'cursor'] as const
type App = (typeof APPS)[number]
const APP_NAMES: Record<App, string> = { 'claude': 'Claude', 'chatgpt': 'ChatGPT', 'claude-code': 'Claude Code', 'codex': 'Codex', 'cursor': 'Cursor' }
// Remembered on this device: coming back, people see their app's steps.
const app = useLocalStorage<App>('depesh.connect.app', 'claude')
watch(app, to => track('onboarding-app', { app: to }))

/** Copies the connector URL or a setup command, and counts it for the app being set up. */
function copyConnector(value: string): void {
  void copy(value)
  track('copy-connector', { app: app.value })
}

const commands = computed<Record<App, { text: string, commands: string[], note?: string }>>(() => ({
  'claude': { text: '', commands: [] },
  'chatgpt': { text: t('connect.chatgpt'), commands: [] },
  'claude-code': { text: t('connect.claudeCode'), commands: [`claude mcp add --transport http depesh ${connectorUrl}`] },
  'codex': { text: t('connect.codex'), commands: [`codex mcp add depesh --url ${connectorUrl}`, 'codex mcp login depesh'], note: t('connect.codexNote', { host }) },
  'cursor': { text: t('connect.cursor'), commands: [JSON.stringify({ mcpServers: { depesh: { url: connectorUrl } } })], note: t('connect.cursorNote', { host }) },
}))

// Step 1, only when the account has no name yet.
const needsName = ref(false)
const name = ref('')
onMounted(async () => {
  needsName.value = !(await currentUser())?.name
})
const saveName = useMutation({ mutationFn: () => saveSettings({ name: name.value }) })
const nameDone = computed(() => saveName.isSuccess.value)

// Steps 3 to 5 check themselves: the page asks every 3 s while one is pending (vue-query pauses in hidden tabs).
const overview = useQuery({
  queryKey: ['inbox', 'overview'],
  queryFn: fetchOverview,
  refetchInterval: (query) => {
    const data = query.state.data
    return data?.hasAgent && data.total > 0 ? false : 3000
  },
})
const connected = computed(() => overview.data.value?.hasAgent === true)
const arrived = computed(() => (overview.data.value?.total ?? 0) > 0)
const agents = useQuery({ queryKey: ['agents'], queryFn: fetchAgents, enabled: connected })
const agentName = computed(() => agents.data.value?.agents[0]?.name || t('connect.connectedStep.anAgent'))

const contacts = useQuery({ queryKey: ['contacts'], queryFn: fetchContacts })
const reached = computed(() => {
  const book = contacts.data.value
  return Boolean(book && (book.contacts.length || book.sent.length || book.links.length))
})
const email = ref('')
const invite = useMutation({
  mutationFn: inviteByEmail,
  onSuccess: () => {
    email.value = ''
    void queryClient.invalidateQueries({ queryKey: ['contacts'] })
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
        <CardTitle>{{ t('connect.title') }}</CardTitle>
        <CardDescription>{{ t('connect.description') }}</CardDescription>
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
                {{ t('connect.nameStep.title') }}
              </h3>
              <template v-if="!nameDone">
                <p class="text-sm text-muted-foreground">
                  {{ t('connect.nameStep.help', { first: firstName(name) }) }}
                </p>
                <form class="flex gap-2" @submit.prevent="saveName.mutate()">
                  <Input v-model="name" :aria-label="t('connect.nameStep.label')" autocomplete="name" maxlength="80" required class="flex-1" />
                  <Button type="submit" :disabled="saveName.isPending.value">
                    {{ t('common.save') }}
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
                {{ t('connect.appStep.title') }}
              </h3>
              <Tabs v-model="app">
                <TabsList class="h-auto w-full flex-wrap justify-start" :aria-label="t('connect.appStep.label')">
                  <TabsTrigger v-for="choice in APPS" :key="choice" :value="choice" class="flex-none">
                    {{ APP_NAMES[choice] }}
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              <div v-if="app === 'claude'" class="space-y-4 text-sm">
                <Button as-child variant="outline" size="sm">
                  <a :href="CLAUDE_CONNECTORS" target="_blank" rel="noopener noreferrer">
                    {{ t('connect.claude.open') }}
                    <ExternalLinkIcon />
                  </a>
                </Button>
                <p>{{ t('connect.claude.menu') }}</p>
                <dl class="space-y-2">
                  <div v-for="field in [{ label: t('connect.claude.name'), value: 'depesh' }, { label: t('connect.claude.url'), value: connectorUrl }]" :key="field.label" class="grid grid-cols-[4.5rem_1fr] items-center gap-2">
                    <dt class="text-muted-foreground">
                      {{ field.label }}
                    </dt>
                    <dd>
                      <InputGroup>
                        <InputGroupInput :model-value="field.value" readonly :aria-label="field.label" class="font-mono text-sm" />
                        <InputGroupAddon align="inline-end">
                          <InputGroupButton size="icon-xs" :aria-label="isCopied(field.value) ? t('common.copied') : t('common.copy')" @click="field.value === connectorUrl ? copyConnector(field.value) : copy(field.value)">
                            <CheckIcon v-if="isCopied(field.value)" />
                            <CopyIcon v-else />
                          </InputGroupButton>
                        </InputGroupAddon>
                      </InputGroup>
                    </dd>
                  </div>
                </dl>
                <img :src="claudeDialog.src" :alt="t('connect.claude.imageAlt')" :width="claudeDialog.width" :height="claudeDialog.height" class="w-full max-w-md rounded-xl border" loading="lazy">
                <p>{{ t('connect.claude.after') }}</p>
                <ul class="list-disc space-y-1 pl-5 text-muted-foreground">
                  <li>{{ t('connect.claude.free') }}</li>
                  <li>{{ t('connect.claude.team') }}</li>
                </ul>
              </div>

              <div v-else class="space-y-3 text-sm">
                <p>{{ commands[app].text }}</p>
                <InputGroup v-if="!commands[app].commands.length">
                  <InputGroupInput :model-value="connectorUrl" readonly :aria-label="t('connect.urlLabel')" class="font-mono text-sm" />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton size="icon-xs" :aria-label="isCopied(connectorUrl) ? t('common.copied') : t('common.copy')" @click="copyConnector(connectorUrl)">
                      <CheckIcon v-if="isCopied(connectorUrl)" />
                      <CopyIcon v-else />
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <InputGroup v-for="command in commands[app].commands" :key="command">
                  <InputGroupInput :model-value="command" readonly :aria-label="APP_NAMES[app]" class="font-mono text-xs" />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton size="icon-xs" :aria-label="isCopied(command) ? t('common.copied') : t('common.copy')" @click="copyConnector(command)">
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
                {{ t('connect.connectedStep.title') }}
              </h3>
              <p class="text-sm" :class="connected ? '' : 'text-muted-foreground'" aria-live="polite">
                {{ connected ? t('connect.connectedStep.done', { name: agentName }) : t('connect.connectedStep.waiting') }}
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
                {{ t('connect.tryStep.title') }}
              </h3>
              <template v-if="!arrived">
                <p>{{ t('connect.tryStep.ask') }}</p>
                <InputGroup>
                  <InputGroupInput :model-value="t('connect.tryStep.prompt')" readonly :aria-label="t('connect.tryStep.ask')" />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton size="icon-xs" :aria-label="isCopied(t('connect.tryStep.prompt')) ? t('common.copied') : t('common.copy')" @click="copy(t('connect.tryStep.prompt'))">
                      <CheckIcon v-if="isCopied(t('connect.tryStep.prompt'))" />
                      <CopyIcon v-else />
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <p class="text-muted-foreground" aria-live="polite">
                  {{ t('connect.tryStep.waiting') }}
                </p>
              </template>
              <p v-else aria-live="polite">
                {{ t('connect.tryStep.done') }}
                <RouterLink :to="{ name: 'inbox' }" class="font-medium underline underline-offset-4">
                  {{ t('connect.tryStep.open') }}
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
                {{ t('connect.contactStep.title') }}
              </h3>
              <p v-if="reached">
                {{ t('connect.contactStep.done') }}
              </p>
              <template v-else>
                <p class="text-muted-foreground">
                  {{ t('connect.contactStep.help') }}
                </p>
                <form class="flex gap-2" @submit.prevent="invite.mutate(email)">
                  <Input v-model="email" type="email" placeholder="alex@example.com" :aria-label="t('contacts.emailLabel')" required class="flex-1" />
                  <Button type="submit" variant="outline" :disabled="invite.isPending.value">
                    {{ t('connect.contactStep.send') }}
                  </Button>
                </form>
                <p v-if="invite.error.value" class="text-destructive">
                  {{ invite.error.value.message }}
                </p>
                <RouterLink :to="{ name: 'contacts' }" class="text-muted-foreground underline underline-offset-4 hover:text-foreground">
                  {{ t('connect.contactStep.link') }}
                </RouterLink>
              </template>
            </div>
          </li>
        </ol>
      </CardContent>
    </Card>

    <div v-if="ready" class="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-4">
      <p class="font-medium">
        {{ t('connect.ready.title') }}
      </p>
      <Button as-child>
        <RouterLink :to="{ name: 'inbox' }">
          {{ t('connect.ready.cta') }}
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
