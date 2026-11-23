<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import SubscriptionCard from '@/components/SubscriptionCard.vue'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { currentLocale, firstName, formatDateTime, formatDay, LOCALES, setLocale } from '@/i18n'
import { fetchAgents, requestDeletion, revokeAgent } from '@/lib/account'
import { track } from '@/lib/analytics'
import { fetchSettings, saveSettings } from '@/lib/settings'

const { t } = useI18n()
const queryClient = useQueryClient()
const { data: settings, error: loadError } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings })
const name = ref('')
const saved = ref(false)

watch(settings, (value) => {
  if (value)
    name.value = value.name
}, { immediate: true })

const save = useMutation({
  mutationFn: saveSettings,
  onSuccess: value => queryClient.setQueryData(['settings'], value),
})

// Shown at once; saved on the account so that mails follow.
function chooseLocale(locale: (typeof LOCALES)[number]): void {
  track('language', { to: locale })
  setLocale(locale)
  save.mutate({ locale })
}

const { data: agents, error: agentsError } = useQuery({ queryKey: ['agents'], queryFn: fetchAgents })

// Kept apart from the dialog's open state: the dialog closes before its action's click handler runs.
const revoking = ref<{ clientId: string, name: string } | null>(null)
const revokeOpen = ref(false)
const revoke = useMutation({
  mutationFn: (clientId: string) => revokeAgent(clientId),
  onSuccess: () => track('revoke-agent'),
  onSettled: () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['agents'] }),
    queryClient.invalidateQueries({ queryKey: ['inbox', 'overview'] }),
  ]),
})

function askRevoke(agent: { clientId: string, name: string }): void {
  revoking.value = agent
  revokeOpen.value = true
}

const deletion = useMutation({ mutationFn: requestDeletion, onSuccess: () => track('delete-account-request') })

// "Saved." is about the name only: the switch and the language buttons show their own state.
function saveName(): void {
  saved.value = false
  save.mutate({ name: name.value }, {
    onSuccess: () => {
      saved.value = true
    },
  })
}
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-10 space-y-6">
    <AppHeader />

    <p v-if="loadError" class="text-sm text-destructive">
      {{ loadError.message }}
    </p>

    <template v-else-if="settings">
      <Card>
        <CardHeader>
          <CardTitle>{{ t('settings.nameTitle') }}</CardTitle>
          <CardDescription>
            {{ t('settings.nameDescription', { first: firstName(settings.name) }) }}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form class="flex gap-2" @submit.prevent="saveName">
            <Input v-model="name" :aria-label="t('settings.nameLabel')" autocomplete="name" maxlength="80" required class="flex-1" @input="saved = false" />
            <Button type="submit" :disabled="save.isPending.value || name.trim() === settings.name">
              {{ t('common.save') }}
            </Button>
          </form>
          <p v-if="save.error.value" class="mt-2 text-sm text-destructive">
            {{ save.error.value.message }}
          </p>
          <p v-else-if="saved" class="mt-2 text-sm text-muted-foreground">
            {{ t('common.saved') }}
          </p>
        </CardContent>
      </Card>

      <SubscriptionCard />

      <Card>
        <CardHeader>
          <CardTitle>{{ t('settings.notificationsTitle') }}</CardTitle>
          <CardDescription>{{ t('settings.notificationsDescription', { email: settings.email }) }}</CardDescription>
        </CardHeader>
        <CardContent>
          <div class="flex items-center justify-between gap-4">
            <Label for="email-notifications" class="font-normal">
              {{ t('settings.notificationsToggle') }}
            </Label>
            <Switch
              id="email-notifications"
              :model-value="settings.emailNotifications"
              :disabled="save.isPending.value"
              @update:model-value="(value: boolean) => { track('notifications', { to: value ? 'on' : 'off' }); save.mutate({ emailNotifications: value }) }"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{{ t('settings.languageTitle') }}</CardTitle>
          <CardDescription>{{ t('settings.languageDescription') }}</CardDescription>
        </CardHeader>
        <CardContent class="flex gap-2">
          <Button
            v-for="locale in LOCALES"
            :key="locale"
            size="sm"
            :variant="currentLocale() === locale ? 'default' : 'outline'"
            :aria-pressed="currentLocale() === locale"
            :disabled="save.isPending.value"
            @click="chooseLocale(locale)"
          >
            {{ t(`language.${locale}`) }}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{{ t('settings.agentsTitle') }}</CardTitle>
          <CardDescription>{{ t('settings.agentsDescription') }}</CardDescription>
        </CardHeader>
        <CardContent class="space-y-3">
          <p v-if="agentsError" class="text-sm text-destructive">
            {{ agentsError.message }}
          </p>
          <p v-else-if="agents && !agents.agents.length" class="text-sm text-muted-foreground">
            {{ t('settings.agentsEmpty') }}
            <RouterLink :to="{ name: 'connect' }" class="font-medium text-foreground underline underline-offset-4">
              {{ t('nav.connect') }}
            </RouterLink>
          </p>
          <ul v-else-if="agents" class="divide-y rounded-md border">
            <li v-for="agent in agents.agents" :key="agent.clientId" class="flex items-center gap-3 px-3 py-2.5 text-sm">
              <div class="min-w-0 flex-1 space-y-0.5">
                <p class="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span class="font-medium break-words">{{ agent.name }}</span>
                  <span v-if="agent.domain !== agent.name" class="text-muted-foreground [overflow-wrap:anywhere]">{{ agent.domain }}</span>
                  <Badge v-if="!agent.verified" variant="outline" class="text-muted-foreground">
                    {{ t('settings.unverified') }}
                  </Badge>
                </p>
                <p class="text-xs text-muted-foreground">
                  {{ t('settings.agentLine', { connected: formatDay(agent.connectedAt) }) }}<template v-if="agent.lastActiveAt">
                    · {{ t('settings.agentActive', { active: formatDateTime(agent.lastActiveAt) }) }}
                  </template>
                </p>
                <p v-if="!agent.verified" class="text-xs text-muted-foreground">
                  {{ t('settings.unverifiedHelp') }}
                </p>
              </div>
              <Button variant="outline" size="sm" :disabled="revoke.isPending.value" @click="askRevoke(agent)">
                {{ t('settings.revoke') }}
              </Button>
            </li>
          </ul>
          <p v-if="revoke.error.value" class="text-sm text-destructive">
            {{ revoke.error.value.message }}
          </p>
        </CardContent>
      </Card>

      <Card class="border-destructive/40">
        <CardHeader>
          <CardTitle>{{ t('settings.deleteTitle') }}</CardTitle>
          <CardDescription>{{ t('settings.deleteDescription') }}</CardDescription>
        </CardHeader>
        <CardContent class="space-y-2">
          <p v-if="deletion.data.value" class="text-sm">
            {{ t('settings.deleteSent', { email: deletion.data.value.email }) }}
          </p>
          <Button v-else variant="destructive" :disabled="deletion.isPending.value" @click="deletion.mutate()">
            {{ t('settings.deleteButton') }}
          </Button>
          <p v-if="deletion.error.value" class="text-sm text-destructive">
            {{ deletion.error.value.message }}
          </p>
        </CardContent>
      </Card>
    </template>

    <AlertDialog v-model:open="revokeOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t('settings.revokeTitle', { name: revoking?.name ?? '' }) }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t('settings.revokeText') }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t('common.cancel') }}</AlertDialogCancel>
          <AlertDialogAction :class="buttonVariants({ variant: 'destructive' })" @click="revoking && revoke.mutate(revoking.clientId)">
            {{ t('settings.revoke') }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </main>
</template>
