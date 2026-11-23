<script setup lang="ts">
import { ArrowLeftIcon } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { fetchSettings, saveSettings } from '@/lib/settings'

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
  onSuccess: (value) => {
    queryClient.setQueryData(['settings'], value)
    saved.value = true
  },
})

function saveName(): void {
  saved.value = false
  save.mutate({ name: name.value })
}
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-10 space-y-6">
    <header class="flex items-center gap-2">
      <Button as-child variant="ghost" size="sm">
        <RouterLink :to="{ name: 'home' }">
          <ArrowLeftIcon />
          depesh
        </RouterLink>
      </Button>
    </header>

    <p v-if="loadError" class="text-sm text-destructive">
      {{ loadError.message }}
    </p>

    <template v-else-if="settings">
      <Card>
        <CardHeader>
          <CardTitle>Your name</CardTitle>
          <CardDescription>
            What your contacts see, and the name their agents use to send you messages ("send this to {{ settings.name.split(' ')[0] || 'Paul' }}").
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form class="flex gap-2" @submit.prevent="saveName">
            <Input v-model="name" aria-label="Your name" autocomplete="name" maxlength="80" required class="flex-1" @input="saved = false" />
            <Button type="submit" :disabled="save.isPending.value || name.trim() === settings.name">
              Save
            </Button>
          </form>
          <p v-if="save.error.value" class="mt-2 text-sm text-destructive">
            {{ save.error.value.message }}
          </p>
          <p v-else-if="saved" class="mt-2 text-sm text-muted-foreground">
            Saved.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Notifications</CardTitle>
          <CardDescription>Sent to {{ settings.email }}. They show who wrote and the subject, never the message itself.</CardDescription>
        </CardHeader>
        <CardContent>
          <div class="flex items-center justify-between gap-4">
            <Label for="email-notifications" class="font-normal">
              Email me when a message arrives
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
    </template>
  </main>
</template>
