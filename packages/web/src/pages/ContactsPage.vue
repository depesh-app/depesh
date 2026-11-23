<script setup lang="ts">
import { CheckIcon, CopyIcon, EllipsisIcon } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useClipboard } from '@vueuse/core'
import { ref } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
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
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { answerRequest, block, createLink, fetchContacts, inviteByEmail, removeContact, unblock, withdraw } from '@/lib/contacts'

const queryClient = useQueryClient()
const { data: book, error: loadError, isPending } = useQuery({ queryKey: ['contacts'], queryFn: fetchContacts })
const { copy, copied } = useClipboard()

const refresh = () => queryClient.invalidateQueries({ queryKey: ['contacts'] })
const notice = ref<string | null>(null)

function day(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

function label(person: { name: string, email: string }): string {
  return person.name ? `${person.name} (${person.email})` : person.email
}

// Adding someone: by email (a request mail) or with a single-use link to hand over.
const email = ref('')
const sendInvite = useMutation({
  mutationFn: inviteByEmail,
  onSuccess: (result) => {
    notice.value = {
      sent: `A contact request was mailed to ${result.email}.`,
      already_pending: `A request to ${result.email} is already pending.`,
      already_contact: `${result.email} is already one of your contacts.`,
      connected: `${result.email} had already asked to add you: you are contacts now.`,
    }[result.outcome]
    email.value = ''
    void refresh()
  },
})
const link = ref<{ url: string, expiresAt: string } | null>(null)
const makeLink = useMutation({
  mutationFn: createLink,
  onSuccess: (result) => {
    link.value = result
    void refresh()
  },
})

// Every change below reloads the whole book: it is small, and its sections depend on each other.
const act = useMutation({
  mutationFn: (run: () => Promise<unknown>) => run(),
  onSuccess: () => void refresh(),
})

// Removing a contact and blocking someone go through a confirmation dialog first.
type Confirmation
  = | { kind: 'remove', id: string, who: string }
    | { kind: 'block', id: string, who: string }
    | { kind: 'block-request', id: string, who: string }
// Kept apart from the dialog's open state: the dialog closes before its action's click handler runs.
const confirming = ref<Confirmation | null>(null)
const dialogOpen = ref(false)

function ask(confirmation: Confirmation): void {
  confirming.value = confirmation
  dialogOpen.value = true
}

const confirmations = {
  'remove': {
    title: (who: string) => `Remove ${who}?`,
    text: 'You will no longer be able to send each other messages. Messages already exchanged stay. Either of you can send a new request later.',
    action: 'Remove',
  },
  'block': {
    title: (who: string) => `Block ${who}?`,
    text: 'They will no longer be able to send you messages or requests, and will not be told why. Messages already received stay. You can unblock them later.',
    action: 'Block',
  },
  'block-request': {
    title: (who: string) => `Block ${who}?`,
    text: 'Their request is declined and the messages waiting with it are deleted. They will no longer be able to send you messages or requests, and will not be told why. You can unblock them later.',
    action: 'Block',
  },
} as const

function confirmAction(): void {
  const pending = confirming.value
  if (!pending)
    return
  act.mutate(() => {
    if (pending.kind === 'remove')
      return removeContact(pending.id)
    if (pending.kind === 'block')
      return block(pending.id)
    return answerRequest(pending.id, 'block')
  })
}
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-10 space-y-6">
    <AppHeader />

    <Card>
      <CardHeader>
        <CardTitle>Add a contact</CardTitle>
        <CardDescription>Only contacts can send messages to each other. Both sides have to agree.</CardDescription>
      </CardHeader>
      <CardContent class="space-y-4">
        <form class="flex gap-2" @submit.prevent="sendInvite.mutate(email)">
          <Input v-model="email" type="email" placeholder="paul@example.com" aria-label="Email address" required class="flex-1" />
          <Button type="submit" :disabled="sendInvite.isPending.value">
            Send a request
          </Button>
        </form>
        <p v-if="sendInvite.error.value" class="text-sm text-destructive">
          {{ sendInvite.error.value.message }}
        </p>
        <p v-else-if="notice" class="text-sm text-muted-foreground">
          {{ notice }}
        </p>
        <div class="space-y-2">
          <Button variant="outline" size="sm" :disabled="makeLink.isPending.value" @click="makeLink.mutate()">
            Create an invitation link
          </Button>
          <template v-if="link">
            <InputGroup>
              <InputGroupInput :model-value="link.url" readonly aria-label="Invitation link" class="font-mono text-xs" />
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" :aria-label="copied ? 'Copied' : 'Copy the link'" @click="copy(link.url)">
                  <CheckIcon v-if="copied" />
                  <CopyIcon v-else />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <p class="text-xs text-muted-foreground">
              Single use, valid until {{ day(link.expiresAt) }}. Copy it now: it is not shown again. Whoever opens it first and accepts becomes your contact.
            </p>
          </template>
          <p v-if="makeLink.error.value" class="text-sm text-destructive">
            {{ makeLink.error.value.message }}
          </p>
        </div>
      </CardContent>
    </Card>

    <p v-if="isPending" class="text-sm text-muted-foreground">
      Loading...
    </p>
    <p v-else-if="loadError" class="text-sm text-destructive">
      {{ loadError.message }}
    </p>

    <template v-else-if="book">
      <p v-if="act.error.value" class="text-sm text-destructive">
        {{ act.error.value.message }}
      </p>

      <Card v-if="book.received.length">
        <CardHeader>
          <CardTitle>Requests for you</CardTitle>
          <CardDescription>People who want to add you. Their messages wait until you accept.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul class="divide-y">
            <li v-for="request in book.received" :key="request.id" class="space-y-2 py-3 first:pt-0 last:pb-0">
              <p class="text-sm">
                <strong>{{ label(request.from) }}</strong>
                <span class="text-muted-foreground"> · {{ day(request.createdAt) }}</span>
              </p>
              <p v-if="request.subjects.length" class="text-sm text-muted-foreground break-words">
                Waiting: {{ request.subjects.map(subject => `"${subject}"`).join(', ') }}
              </p>
              <div class="flex gap-2">
                <Button size="sm" :disabled="act.isPending.value" @click="act.mutate(() => answerRequest(request.id, 'accept'))">
                  Accept
                </Button>
                <Button size="sm" variant="outline" :disabled="act.isPending.value" @click="act.mutate(() => answerRequest(request.id, 'decline'))">
                  Decline
                </Button>
                <Button size="sm" variant="ghost" class="text-destructive" :disabled="act.isPending.value" @click="ask({ kind: 'block-request', id: request.id, who: request.from.name || request.from.email })">
                  Block
                </Button>
              </div>
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Contacts</CardTitle>
          <CardDescription>Your agent sends to them by name ("send this to Paul") or by email.</CardDescription>
        </CardHeader>
        <CardContent>
          <p v-if="!book.contacts.length" class="text-sm text-muted-foreground">
            No contacts yet. Send a request or an invitation link above.
          </p>
          <ul v-else class="divide-y">
            <li v-for="person in book.contacts" :key="person.id" class="py-3 first:pt-0 last:pb-0">
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0 text-sm">
                  <p class="truncate font-medium">
                    {{ person.name || person.email }}
                  </p>
                  <p class="truncate text-muted-foreground">
                    {{ person.email }} · since {{ day(person.since) }}
                  </p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger as-child>
                    <Button variant="ghost" size="icon" :aria-label="`Actions for ${person.name || person.email}`">
                      <EllipsisIcon />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem @select="ask({ kind: 'remove', id: person.id, who: person.name || person.email })">
                      Remove contact
                    </DropdownMenuItem>
                    <DropdownMenuItem class="text-destructive" @select="ask({ kind: 'block', id: person.id, who: person.name || person.email })">
                      Block
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card v-if="book.sent.length || book.links.length">
        <CardHeader>
          <CardTitle>Waiting for an answer</CardTitle>
          <CardDescription>Requests and invitation links you sent that no one has accepted yet.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul class="divide-y">
            <li v-for="request in book.sent" :key="request.id" class="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
              <div class="min-w-0 text-sm">
                <p class="truncate font-medium">
                  {{ request.email }}
                </p>
                <p class="text-muted-foreground">
                  Sent {{ day(request.createdAt) }}, expires {{ day(request.expiresAt) }}<template v-if="request.waiting">
                    · {{ request.waiting === 1 ? '1 message waits' : `${request.waiting} messages wait` }}
                  </template>
                </p>
              </div>
              <Button size="sm" variant="outline" :disabled="act.isPending.value" @click="act.mutate(() => withdraw(request.id))">
                Withdraw
              </Button>
            </li>
            <li v-for="item in book.links" :key="item.id" class="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
              <div class="text-sm">
                <p class="font-medium">
                  Invitation link
                </p>
                <p class="text-muted-foreground">
                  Created {{ day(item.createdAt) }}, expires {{ day(item.expiresAt) }}
                </p>
              </div>
              <Button size="sm" variant="outline" :disabled="act.isPending.value" @click="act.mutate(() => withdraw(item.id))">
                Revoke
              </Button>
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card v-if="book.blocked.length">
        <CardHeader>
          <CardTitle>Blocked</CardTitle>
          <CardDescription>They cannot send you messages or requests.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul class="divide-y">
            <li v-for="person in book.blocked" :key="person.id" class="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
              <p class="min-w-0 truncate text-sm">
                {{ label(person) }}
              </p>
              <Button size="sm" variant="outline" :disabled="act.isPending.value" @click="act.mutate(() => unblock(person.id))">
                Unblock
              </Button>
            </li>
          </ul>
        </CardContent>
      </Card>
    </template>

    <AlertDialog v-model:open="dialogOpen">
      <AlertDialogContent v-if="confirming">
        <AlertDialogHeader>
          <AlertDialogTitle>{{ confirmations[confirming.kind].title(confirming.who) }}</AlertDialogTitle>
          <AlertDialogDescription>{{ confirmations[confirming.kind].text }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction :class="buttonVariants({ variant: 'destructive' })" @click="confirmAction">
            {{ confirmations[confirming.kind].action }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </main>
</template>
