<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeader from '@/components/AppHeader.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { currentLocale, firstName, LOCALES, setLocale } from '@/i18n'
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
  setLocale(locale)
  save.mutate({ locale })
}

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
              @update:model-value="(value: boolean) => save.mutate({ emailNotifications: value })"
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
    </template>
  </main>
</template>
