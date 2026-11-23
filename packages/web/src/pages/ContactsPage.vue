<script setup lang="ts">
import { CheckIcon, CopyIcon, EllipsisIcon } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useClipboard } from '@vueuse/core'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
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
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { EXAMPLE_NAME, firstName, formatDay, formatLongDay } from '@/i18n'
import { track } from '@/lib/analytics'
import { answerRequest, block, createGroup, createLink, deleteGroup, fetchContacts, inviteByEmail, removeContact, renameGroup, setGroupMembers, unblock, updateContact, withdraw } from '@/lib/contacts'

const { t } = useI18n()
const queryClient = useQueryClient()
const { data: book, error: loadError, isPending } = useQuery({ queryKey: ['contacts'], queryFn: fetchContacts })
const { copy, copied } = useClipboard()

const refresh = () => queryClient.invalidateQueries({ queryKey: ['contacts'] })
const notice = ref<string | null>(null)

/** The name the user gave first, then the contact's own, then the address. */
function displayName(person: { name: string, email: string, alias?: string | null }): string {
  return person.alias || person.name || person.email
}

function label(person: { name: string, email: string }): string {
  return person.name ? `${person.name} (${person.email})` : person.email
}

// Adding someone: by email (a request mail) or with a single-use link to hand over.
const email = ref('')
const sendInvite = useMutation({
  mutationFn: inviteByEmail,
  onSuccess: (result) => {
    track('invite', { by: 'email' })
    notice.value = t(`contacts.outcome.${result.outcome}`, { email: result.email })
    email.value = ''
    void refresh()
  },
})
const link = ref<{ url: string, expiresAt: string } | null>(null)
const makeLink = useMutation({
  mutationFn: createLink,
  onSuccess: (result) => {
    track('invite', { by: 'link' })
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
    | { kind: 'delete-group', id: string, who: string }
// Kept apart from the dialog's open state: the dialog closes before its action's click handler runs.
const confirming = ref<Confirmation | null>(null)
const dialogOpen = ref(false)

function ask(confirmation: Confirmation): void {
  confirming.value = confirmation
  dialogOpen.value = true
}

const confirmationKeys = { 'remove': 'remove', 'block': 'block', 'block-request': 'blockRequest', 'delete-group': 'deleteGroup' } as const

// Editing keeps its dialog open until saved, so an error (a name already used) shows next to the fields.
const editing = ref<{ id: string, name: string, current: string, alias: string, note: string } | null>(null)
const editOpen = ref(false)
const alias = ref('')
const note = ref('')
const save = useMutation({
  mutationFn: () => updateContact(editing.value!.id, { alias: alias.value.trim() || null, note: note.value.trim() || null }),
  onSuccess: () => {
    if (alias.value.trim() !== editing.value!.alias)
      track('rename')
    if (note.value.trim() !== editing.value!.note)
      track('note')
    editOpen.value = false
    void refresh()
  },
})

function startEdit(person: { id: string, name: string, email: string, alias: string | null, note: string | null }): void {
  editing.value = { id: person.id, name: person.name || person.email, current: displayName(person), alias: person.alias ?? '', note: person.note ?? '' }
  alias.value = person.alias ?? ''
  note.value = person.note ?? ''
  save.reset()
  editOpen.value = true
}

// One dialog creates or edits a group: its name and its members, saved together.
const GROUP_MAX = 20
const groupDraft = ref<{ id: string | null, name: string, original: string, members: string[] } | null>(null)
const groupOpen = ref(false)
const saveGroup = useMutation({
  mutationFn: async () => {
    const draft = groupDraft.value!
    const name = draft.name.trim()
    let id = draft.id
    if (!id) {
      id = (await createGroup(name)).id
      track('create-group')
    }
    else if (name !== draft.original) {
      await renameGroup(id, name)
    }
    // A group just created stays, even if its members fail to save: the dialog shows the error and saves again.
    draft.id = id
    draft.original = name
    await setGroupMembers(id, draft.members)
  },
  onSuccess: () => {
    groupOpen.value = false
    void refresh()
  },
  onError: () => void refresh(),
})

function startGroup(group?: { id: string, name: string, members: { id: string }[] }): void {
  groupDraft.value = group
    ? { id: group.id, name: group.name, original: group.name, members: group.members.map(m => m.id) }
    : { id: null, name: '', original: '', members: [] }
  saveGroup.reset()
  groupOpen.value = true
}

function toggleMember(id: string, checked: boolean): void {
  const draft = groupDraft.value!
  draft.members = checked ? [...new Set([...draft.members, id])] : draft.members.filter(m => m !== id)
}

function acceptRequest(id: string): void {
  act.mutate(async () => {
    await answerRequest(id, 'accept')
    track('accept-request')
  })
}

function confirmAction(): void {
  const pending = confirming.value
  if (!pending)
    return
  act.mutate(() => {
    if (pending.kind === 'remove')
      return removeContact(pending.id)
    if (pending.kind === 'block' || pending.kind === 'block-request')
      track('block')
    if (pending.kind === 'block')
      return block(pending.id)
    if (pending.kind === 'delete-group')
      return deleteGroup(pending.id)
    return answerRequest(pending.id, 'block')
  })
}
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-10 space-y-6">
    <AppHeader />

    <Card>
      <CardHeader>
        <CardTitle>{{ t('contacts.addTitle') }}</CardTitle>
        <CardDescription>{{ t('contacts.addDescription') }}</CardDescription>
      </CardHeader>
      <CardContent class="space-y-4">
        <form class="flex gap-2" @submit.prevent="sendInvite.mutate(email)">
          <Input v-model="email" type="email" :placeholder="`${EXAMPLE_NAME.toLowerCase()}@example.com`" :aria-label="t('contacts.emailLabel')" required class="flex-1" />
          <Button type="submit" :disabled="sendInvite.isPending.value">
            {{ t('contacts.sendRequest') }}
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
            {{ t('contacts.createLink') }}
          </Button>
          <template v-if="link">
            <InputGroup>
              <InputGroupInput :model-value="link.url" readonly :aria-label="t('contacts.linkLabel')" class="font-mono text-xs" />
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" :aria-label="copied ? t('common.copied') : t('contacts.copyLink')" @click="copy(link.url)">
                  <CheckIcon v-if="copied" />
                  <CopyIcon v-else />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <p class="text-xs text-muted-foreground">
              {{ t('contacts.linkHelp', { day: formatLongDay(link.expiresAt) }) }}
            </p>
          </template>
          <p v-if="makeLink.error.value" class="text-sm text-destructive">
            {{ makeLink.error.value.message }}
          </p>
        </div>
      </CardContent>
    </Card>

    <p v-if="isPending" class="text-sm text-muted-foreground">
      {{ t('common.loading') }}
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
          <CardTitle>{{ t('contacts.receivedTitle') }}</CardTitle>
          <CardDescription>{{ t('contacts.receivedDescription') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul class="divide-y">
            <li v-for="request in book.received" :key="request.id" class="space-y-2 py-3 first:pt-0 last:pb-0">
              <p class="text-sm">
                <strong>{{ label(request.from) }}</strong>
                <span class="text-muted-foreground"> · {{ formatDay(request.createdAt) }}</span>
              </p>
              <p v-if="request.subjects.length" class="text-sm text-muted-foreground break-words">
                {{ t('contacts.waiting', { subjects: request.subjects.map(subject => `"${subject}"`).join(', ') }) }}
              </p>
              <div class="flex gap-2">
                <Button size="sm" :disabled="act.isPending.value" @click="acceptRequest(request.id)">
                  {{ t('contacts.accept') }}
                </Button>
                <Button size="sm" variant="outline" :disabled="act.isPending.value" @click="act.mutate(() => answerRequest(request.id, 'decline'))">
                  {{ t('contacts.decline') }}
                </Button>
                <Button size="sm" variant="ghost" class="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/20" :disabled="act.isPending.value" @click="ask({ kind: 'block-request', id: request.id, who: request.from.name || request.from.email })">
                  {{ t('contacts.block') }}
                </Button>
              </div>
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{{ t('contacts.contactsTitle') }}</CardTitle>
          <CardDescription>{{ t('contacts.contactsDescription', { first: firstName(book.contacts[0] && displayName(book.contacts[0])) }) }}</CardDescription>
        </CardHeader>
        <CardContent>
          <p v-if="!book.contacts.length" class="text-sm text-muted-foreground">
            {{ t('contacts.empty') }}
          </p>
          <ul v-else class="divide-y">
            <li v-for="person in book.contacts" :key="person.id" class="py-3 first:pt-0 last:pb-0">
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0 text-sm">
                  <p class="truncate font-medium">
                    {{ displayName(person) }}
                  </p>
                  <p class="truncate text-muted-foreground">
                    {{ t(person.fromTeam ? 'contacts.sinceTeam' : 'contacts.since', { email: person.alias && person.name ? `${person.name} · ${person.email}` : person.email, day: formatDay(person.since) }) }}
                  </p>
                  <p v-if="!person.alias && person.renamedFrom" class="mt-1 text-xs text-amber-700 dark:text-amber-400">
                    {{ t('common.formerly', { name: person.renamedFrom.name, day: formatDay(person.renamedFrom.at) }) }}
                  </p>
                  <p v-if="person.note" class="mt-1 line-clamp-2 text-xs text-muted-foreground italic break-words" :title="person.note">
                    {{ person.note }}
                  </p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger as-child>
                    <Button variant="ghost" size="icon" :aria-label="t('contacts.actionsFor', { name: displayName(person) })">
                      <EllipsisIcon />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem @select="startEdit(person)">
                      {{ t('contacts.edit') }}
                    </DropdownMenuItem>
                    <DropdownMenuItem @select="ask({ kind: 'remove', id: person.id, who: displayName(person) })">
                      {{ t('contacts.remove') }}
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" @select="ask({ kind: 'block', id: person.id, who: displayName(person) })">
                      {{ t('contacts.block') }}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card v-if="book.contacts.length || book.groups.length">
        <CardHeader>
          <CardTitle>{{ t('contacts.groupsTitle') }}</CardTitle>
          <CardDescription>{{ t('contacts.groupsDescription', { group: book.groups[0]?.name ?? t('contacts.groupExample') }) }}</CardDescription>
        </CardHeader>
        <CardContent class="space-y-3">
          <ul v-if="book.groups.length" class="divide-y">
            <li v-for="group in book.groups" :key="group.id" class="flex items-center justify-between gap-2 py-3 first:pt-0">
              <div class="min-w-0 text-sm">
                <p class="truncate font-medium">
                  {{ group.name }}
                </p>
                <p class="text-muted-foreground break-words">
                  {{ group.members.length ? group.members.map(displayName).join(', ') : t('contacts.groupEmpty') }}
                </p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger as-child>
                  <Button variant="ghost" size="icon" :aria-label="t('contacts.actionsFor', { name: group.name })">
                    <EllipsisIcon />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem @select="startGroup(group)">
                    {{ t('contacts.edit') }}
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" @select="ask({ kind: 'delete-group', id: group.id, who: group.name })">
                    {{ t('contacts.deleteGroup') }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          </ul>
          <Button variant="outline" size="sm" :disabled="!book.contacts.length" @click="startGroup()">
            {{ t('contacts.newGroup') }}
          </Button>
        </CardContent>
      </Card>

      <Card v-if="book.sent.length || book.links.length">
        <CardHeader>
          <CardTitle>{{ t('contacts.sentTitle') }}</CardTitle>
          <CardDescription>{{ t('contacts.sentDescription') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul class="divide-y">
            <li v-for="request in book.sent" :key="request.id" class="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
              <div class="min-w-0 text-sm">
                <p class="truncate font-medium">
                  {{ request.email }}
                </p>
                <p class="text-muted-foreground">
                  {{ t('contacts.sentLine', { sent: formatDay(request.createdAt), expires: formatDay(request.expiresAt) }) }}<template v-if="request.waiting">
                    · {{ t('contacts.waitingCount', request.waiting) }}
                  </template>
                </p>
              </div>
              <Button size="sm" variant="outline" :disabled="act.isPending.value" @click="act.mutate(() => withdraw(request.id))">
                {{ t('contacts.withdraw') }}
              </Button>
            </li>
            <li v-for="item in book.links" :key="item.id" class="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
              <div class="text-sm">
                <p class="font-medium">
                  {{ t('contacts.linkItem') }}
                </p>
                <p class="text-muted-foreground">
                  {{ t('contacts.linkLine', { created: formatDay(item.createdAt), expires: formatDay(item.expiresAt) }) }}
                </p>
              </div>
              <Button size="sm" variant="outline" :disabled="act.isPending.value" @click="act.mutate(() => withdraw(item.id))">
                {{ t('contacts.revoke') }}
              </Button>
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card v-if="book.blocked.length">
        <CardHeader>
          <CardTitle>{{ t('contacts.blockedTitle') }}</CardTitle>
          <CardDescription>{{ t('contacts.blockedDescription') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul class="divide-y">
            <li v-for="person in book.blocked" :key="person.email" class="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
              <p class="min-w-0 truncate text-sm">
                {{ label(person) }}
              </p>
              <Button size="sm" variant="outline" :disabled="act.isPending.value" @click="act.mutate(() => unblock(person.email))">
                {{ t('contacts.unblock') }}
              </Button>
            </li>
          </ul>
        </CardContent>
      </Card>
    </template>

    <AlertDialog v-model:open="editOpen">
      <AlertDialogContent v-if="editing">
        <form class="space-y-4" @submit.prevent="save.mutate()">
          <AlertDialogHeader>
            <AlertDialogTitle>{{ t('contacts.editTitle', { name: editing.current }) }}</AlertDialogTitle>
          </AlertDialogHeader>
          <div class="space-y-2">
            <Label for="contact-alias">{{ t('contacts.aliasLabel') }}</Label>
            <Input id="contact-alias" v-model="alias" :placeholder="editing.name" maxlength="80" autofocus />
            <p class="text-xs text-muted-foreground">
              {{ t('contacts.renameDescription', { first: firstName(alias || editing.name) }) }}
              {{ t('contacts.ownName', { name: editing.name }) }}
            </p>
          </div>
          <div class="space-y-2">
            <Label for="contact-note">{{ t('contacts.noteLabel') }}</Label>
            <Textarea id="contact-note" v-model="note" :placeholder="t('contacts.notePlaceholder')" maxlength="500" rows="3" />
            <p class="text-xs text-muted-foreground">
              {{ t('contacts.noteHelp') }}
            </p>
          </div>
          <p v-if="save.error.value" class="text-sm text-destructive">
            {{ save.error.value.message }}
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">
              {{ t('common.cancel') }}
            </AlertDialogCancel>
            <Button type="submit" :disabled="save.isPending.value">
              {{ t('common.save') }}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog v-model:open="groupOpen">
      <AlertDialogContent v-if="groupDraft && book">
        <form class="space-y-4" @submit.prevent="saveGroup.mutate()">
          <AlertDialogHeader>
            <AlertDialogTitle>{{ groupDraft.id ? t('contacts.editGroupTitle', { name: groupDraft.original }) : t('contacts.newGroup') }}</AlertDialogTitle>
            <AlertDialogDescription>{{ t('contacts.groupPrivate') }}</AlertDialogDescription>
          </AlertDialogHeader>
          <div class="space-y-2">
            <Label for="group-name">{{ t('contacts.groupNameLabel') }}</Label>
            <Input id="group-name" v-model="groupDraft.name" :placeholder="t('contacts.groupExample')" maxlength="80" required autofocus />
          </div>
          <fieldset class="space-y-2">
            <legend class="flex w-full items-center justify-between text-sm font-medium">
              <span>{{ t('contacts.groupMembers') }}</span>
              <span class="text-xs font-normal text-muted-foreground tabular-nums">{{ groupDraft.members.length }}/{{ GROUP_MAX }}</span>
            </legend>
            <ul class="max-h-64 space-y-1 overflow-y-auto rounded-md border p-2">
              <li v-for="person in book.contacts" :key="person.id">
                <Label class="flex cursor-pointer items-center gap-2 rounded px-1 py-1.5 font-normal hover:bg-accent/50">
                  <Checkbox
                    :model-value="groupDraft.members.includes(person.id)"
                    :disabled="!groupDraft.members.includes(person.id) && groupDraft.members.length >= GROUP_MAX"
                    @update:model-value="(checked) => toggleMember(person.id, checked === true)"
                  />
                  <span class="min-w-0 truncate">{{ displayName(person) }}</span>
                  <span class="min-w-0 truncate text-xs text-muted-foreground">{{ person.email }}</span>
                </Label>
              </li>
            </ul>
          </fieldset>
          <p v-if="saveGroup.error.value" class="text-sm text-destructive">
            {{ saveGroup.error.value.message }}
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">
              {{ t('common.cancel') }}
            </AlertDialogCancel>
            <Button type="submit" :disabled="saveGroup.isPending.value">
              {{ t('common.save') }}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog v-model:open="dialogOpen">
      <AlertDialogContent v-if="confirming">
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t(`contacts.confirm.${confirmationKeys[confirming.kind]}.title`, { who: confirming.who }) }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t(`contacts.confirm.${confirmationKeys[confirming.kind]}.text`) }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t('common.cancel') }}</AlertDialogCancel>
          <AlertDialogAction :class="buttonVariants({ variant: 'destructive' })" @click="confirmAction">
            {{ t(`contacts.confirm.${confirmationKeys[confirming.kind]}.action`) }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </main>
</template>
