<script setup lang="ts">
import type { ThreadMessage } from '@/lib/inbox'
import { ArrowLeftIcon, FileIcon } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, nextTick, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import MessageBody from '@/components/MessageBody.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateTime, formatDay, formatSize } from '@/i18n'
import { track } from '@/lib/analytics'
import { ApiError } from '@/lib/api'
import { displayName, fetchThread, fileUrl, identity, markDone, markThreadRead, reopen } from '@/lib/inbox'

const { t } = useI18n()
const route = useRoute()
const queryClient = useQueryClient()

const id = computed(() => String(route.params.id))
const thread = useQuery({
  queryKey: computed(() => ['inbox', 'thread', id.value]),
  queryFn: () => fetchThread(id.value),
  // A missing or expired message stays missing.
  retry: (count, err) => !(err instanceof ApiError && err.code) && count < 1,
})

const messages = computed(() => thread.data.value?.messages ?? [])
const target = computed(() => messages.value.find(message => message.id === id.value))
const done = computed(() => Boolean(target.value?.received?.doneAt))

function refreshLists() {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['inbox', 'list'] }),
    queryClient.invalidateQueries({ queryKey: ['inbox', 'overview'] }),
  ])
}

// Reading on the web counts as reading: the whole thread is on screen. Then bring the opened message into view.
// Counted once per message: refetches after marking it done do not open it again.
const counted = new Set<string>()
watch(() => thread.data.value, async (data) => {
  if (!data)
    return
  if (!counted.has(data.id)) {
    counted.add(data.id)
    track('open-message')
  }
  if (data.messages.some(message => message.received && !message.received.readAt)) {
    await markThreadRead(data.id).catch(() => {})
    void refreshLists()
  }
  if (data.messages.length > 1) {
    await nextTick()
    document.getElementById(data.id)?.scrollIntoView({ block: 'start' })
  }
}, { immediate: true })

const toggleDone = useMutation({
  mutationFn: async () => {
    const wasDone = done.value
    await (wasDone ? reopen(id.value) : markDone(id.value))
    return wasDone
  },
  onSuccess: (wasDone) => {
    track(wasDone ? 'reopen' : 'mark-done')
    return Promise.all([refreshLists(), queryClient.invalidateQueries({ queryKey: ['inbox', 'thread', id.value] })])
  },
})

/** A subject without its reply prefixes, so replies do not repeat the thread's subject. */
function baseSubject(subject: string): string {
  return subject.replace(/^(?:re:\s*)+/i, '').trim()
}

function recipientLabel(recipient: ThreadMessage['recipients'][number]): string {
  if (recipient.isMe)
    return t('message.youRecipient')
  const name = displayName(recipient)
  return recipient.state === 'pending_contact' ? `${name} (${t('message.waiting')})` : name
}
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-10 space-y-6">
    <AppHeader />

    <Button as-child variant="ghost" size="sm" class="-ml-2">
      <RouterLink :to="{ name: 'inbox' }">
        <ArrowLeftIcon />
        {{ t('message.back') }}
      </RouterLink>
    </Button>

    <div v-if="thread.isPending.value" class="space-y-3">
      <Skeleton class="h-8 w-2/3" />
      <Skeleton class="h-40 w-full" />
    </div>
    <p v-else-if="thread.error.value" class="rounded-md border px-4 py-3 text-sm">
      {{ thread.error.value.message }}
    </p>
    <template v-else-if="target">
      <div class="space-y-2">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <h1 class="min-w-0 text-xl font-semibold tracking-tight break-words">
            {{ target.subject }}
          </h1>
          <div v-if="target.received" class="flex shrink-0 items-center gap-2">
            <Badge v-if="done" variant="secondary">
              {{ t('message.doneBadge') }}
            </Badge>
            <Button :variant="done ? 'outline' : 'default'" size="sm" :disabled="toggleDone.isPending.value" @click="toggleDone.mutate()">
              {{ done ? t('message.reopen') : t('message.markDone') }}
            </Button>
          </div>
        </div>
        <p v-if="toggleDone.error.value" class="text-sm text-destructive">
          {{ toggleDone.error.value.message }}
        </p>
        <p class="text-xs text-muted-foreground">
          {{ t('message.untrusted') }}
        </p>
      </div>

      <article
        v-for="message in messages"
        :id="message.id"
        :key="message.id"
        class="scroll-mt-6 space-y-4 rounded-xl border bg-card p-4 text-card-foreground"
        :class="messages.length > 1 && message.id === target.id && 'ring-2 ring-ring/50'"
      >
        <header class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <div class="min-w-0 space-y-0.5">
            <p class="text-sm break-words">
              <span class="font-semibold">{{ message.fromMe ? t('message.you') : displayName(message.sender) }}</span>
              <span v-if="!message.fromMe && identity(message.sender)" class="ml-1.5 text-muted-foreground">{{ identity(message.sender) }}</span>
            </p>
            <p v-if="!message.fromMe && !message.sender.alias && message.sender.renamedFrom" class="text-xs text-amber-700 dark:text-amber-400">
              {{ t('common.formerly', { name: message.sender.renamedFrom.name, day: formatDay(message.sender.renamedFrom.at) }) }}
            </p>
            <p class="text-xs text-muted-foreground break-words">
              {{ t('message.to') }} {{ message.recipients.map(recipientLabel).join(', ') }}
            </p>
          </div>
          <time :datetime="message.createdAt" class="shrink-0 text-xs text-muted-foreground tabular-nums">
            {{ formatDateTime(message.createdAt) }}
          </time>
        </header>

        <p v-if="baseSubject(message.subject) !== baseSubject(target.subject)" class="text-sm font-medium break-words">
          {{ message.subject }}
        </p>
        <MessageBody :body="message.body" />

        <div v-if="message.files.length" class="space-y-2">
          <p class="text-xs font-medium text-muted-foreground">
            {{ t('message.filesTitle') }}
          </p>
          <ul class="divide-y rounded-md border">
            <li v-for="file in message.files" :key="file.id" class="flex items-start gap-3 px-3 py-2 text-sm">
              <FileIcon class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span class="[overflow-wrap:anywhere]">{{ file.path }}</span>
                  <span class="text-xs text-muted-foreground tabular-nums">{{ formatSize(file.size) }}</span>
                  <Badge v-if="file.sensitive" variant="outline" class="border-destructive/50 text-destructive">
                    {{ t('message.sensitive') }}
                  </Badge>
                </div>
                <p v-if="file.expired" class="text-xs text-muted-foreground">
                  {{ t('message.expired') }}
                </p>
                <p v-if="file.sensitive" class="text-xs text-muted-foreground">
                  {{ t('message.sensitiveHelp') }}
                </p>
              </div>
              <div v-if="!file.expired" class="-my-0.5 flex shrink-0 items-center">
                <Button v-if="file.viewable" as-child variant="ghost" size="sm" class="h-7">
                  <a :href="fileUrl(file.id)" target="_blank" rel="noopener noreferrer" @click="track('open-file', { kind: 'view' })">{{ t('message.openFile') }}</a>
                </Button>
                <Button as-child variant="ghost" size="sm" class="h-7">
                  <a :href="fileUrl(file.id)" download @click="track('open-file', { kind: 'download' })">{{ t('message.download') }}</a>
                </Button>
              </div>
            </li>
          </ul>
        </div>
      </article>
    </template>
  </main>
</template>
