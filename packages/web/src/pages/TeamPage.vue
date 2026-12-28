<script setup lang="ts">
import type { TeamView } from '@/lib/team'
import { EllipsisIcon } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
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
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { track } from '@/lib/analytics'
import { fetchBilling } from '@/lib/billing'
import { EXAMPLE_NAME, formatDay, formatLongDay } from '@/lib/format'
import { cancelInvitation, createTeam, deleteTeam, fetchTeam, inviteToTeam, leaveTeam, removeMember, renameTeam } from '@/lib/team'

const queryClient = useQueryClient()
const { data: team, error: loadError, isPending } = useQuery({
  queryKey: ['team'],
  queryFn: fetchTeam,
})

// The team changes who is a contact: the contacts page reloads too.
function refresh(): void {
  void queryClient.invalidateQueries({
    queryKey: ['team'],
  })
  void queryClient.invalidateQueries({
    queryKey: ['contacts'],
  })
}

const isOwner = computed(() => team.value?.role === 'owner')
const { data: billing } = useQuery({
  queryKey: ['billing'],
  queryFn: fetchBilling,
})
const liveSubscription = computed(() => ['active', 'trialing'].includes(billing.value?.subscription?.status ?? ''))
const owner = computed(() => team.value?.members.find(m => m.role === 'owner'))

function label(person: { name: string, email: string }): string {
  return person.name || person.email
}

const newName = ref('')
const create = useMutation({
  mutationFn: () => createTeam(newName.value.trim()),
  onSuccess: () => {
    track('create-team')
    newName.value = ''
    refresh()
  },
})

const email = ref('')
const notice = ref<string | null>(null)
const invite = useMutation({
  mutationFn: () => inviteToTeam(email.value.trim()),
  onSuccess: (result) => {
    track('team-invite')
    notice.value = `Invitation sent to ${result.email}. It expires on ${formatLongDay(result.expiresAt)}.`
    email.value = ''
    refresh()
  },
})

const act = useMutation({
  mutationFn: (run: () => Promise<unknown>) => run(),
  onSuccess: refresh,
})

// Renaming keeps its dialog open until saved, so an error shows next to the field.
const renameOpen = ref(false)
const draftName = ref('')
const rename = useMutation({
  mutationFn: () => renameTeam(draftName.value.trim()),
  onSuccess: () => {
    renameOpen.value = false
    refresh()
  },
})

function startRename(current: TeamView): void {
  draftName.value = current.name
  rename.reset()
  renameOpen.value = true
}

type Confirmation
  = | { kind: 'remove', id: string, who: string }
    | { kind: 'leave', who: string }
    | { kind: 'delete', who: string }
const CONFIRMATIONS: Record<Confirmation['kind'], { title: (who: string) => string, text: string, action: string }> = {
  remove: {
    title: who => `Remove ${who} from the team?`,
    text: 'They stop being a contact of the team members they only knew through it. Messages already exchanged stay.',
    action: 'Remove',
  },
  leave: {
    title: who => `Leave ${who}?`,
    text: 'You stop being a contact of the team members you only knew through it. Messages already exchanged stay. Joining again takes a new invitation.',
    action: 'Leave',
  },
  delete: {
    title: who => `Delete ${who}?`,
    text: 'Everyone leaves the team, and the contacts it made end. Messages already exchanged stay. This cannot be undone.',
    action: 'Delete',
  },
}

// Kept apart from the dialog's open state: the dialog closes before its action's click handler runs.
const confirming = ref<Confirmation | null>(null)
const dialogOpen = ref(false)

function ask(confirmation: Confirmation): void {
  confirming.value = confirmation
  dialogOpen.value = true
}

function confirmAction(): void {
  const pending = confirming.value
  if (!pending)
    return
  act.mutate(() => {
    if (pending.kind === 'remove')
      return removeMember(pending.id)
    if (pending.kind === 'leave')
      return leaveTeam()
    return deleteTeam()
  })
}
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-10 space-y-6">
    <AppHeader />

    <p v-if="isPending" class="text-sm text-muted-foreground">
      Loading...
    </p>
    <p v-else-if="loadError" class="text-sm text-destructive">
      {{ loadError.message }}
    </p>

    <Card v-else-if="!team">
      <CardHeader>
        <CardTitle>Create a team</CardTitle>
        <CardDescription>Everyone in a team becomes a contact of everyone else, and your agents can write to the whole team by its name. You can be in one team at a time.</CardDescription>
      </CardHeader>
      <CardContent class="space-y-4">
        <form class="flex gap-2" @submit.prevent="create.mutate()">
          <Input v-model="newName" placeholder="Acme studio" aria-label="Team name" maxlength="80" required class="flex-1" />
          <Button type="submit" :disabled="create.isPending.value">
            Create team
          </Button>
        </form>
        <p v-if="create.error.value" class="text-sm text-destructive">
          {{ create.error.value.message }}
        </p>
        <p class="text-sm text-muted-foreground">
          Invited to a team? Open the link in the invitation mail.
        </p>
      </CardContent>
    </Card>

    <template v-else>
      <p v-if="act.error.value" class="text-sm text-destructive">
        {{ act.error.value.message }}
      </p>

      <Card>
        <CardHeader>
          <CardTitle class="break-words">
            {{ team.name }}
          </CardTitle>
          <CardDescription>
            {{ isOwner ? 'You own this team.' : `${owner ? label(owner) : ''} owns this team.` }}
            Everyone in it is a contact of everyone else, and agents write to all of them by its name, "{{ team.name }}".
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul class="divide-y">
            <li v-for="person in team.members" :key="person.id" class="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
              <div class="min-w-0 text-sm">
                <p class="flex items-center gap-2">
                  <span class="truncate font-medium">{{ label(person) }}</span>
                  <Badge v-if="person.role === 'owner'" variant="secondary">
                    Owner
                  </Badge>
                </p>
                <p class="truncate text-muted-foreground">
                  {{ person.name ? `${person.email} · since ${formatDay(person.since)}` : `Since ${formatDay(person.since)}` }}
                </p>
              </div>
              <DropdownMenu v-if="isOwner && person.role !== 'owner'">
                <DropdownMenuTrigger as-child>
                  <Button variant="ghost" size="icon" :aria-label="`Actions for ${label(person)}`">
                    <EllipsisIcon />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem variant="destructive" @select="ask({ kind: 'remove', id: person.id, who: label(person) })">
                    Remove from team
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card v-if="isOwner">
        <CardHeader>
          <CardTitle>Invite to the team</CardTitle>
          <CardDescription>We email them a link to join. Once they accept, they become a contact of everyone in the team.</CardDescription>
        </CardHeader>
        <CardContent class="space-y-4">
          <form class="flex gap-2" @submit.prevent="invite.mutate()">
            <Input v-model="email" type="email" :placeholder="`${EXAMPLE_NAME.toLowerCase()}@example.com`" aria-label="Email address" required class="flex-1" />
            <Button type="submit" :disabled="invite.isPending.value">
              Invite
            </Button>
          </form>
          <p v-if="billing && liveSubscription" class="text-sm text-muted-foreground">
            Seats used: {{ billing.members + billing.pendingInvitations }} of {{ billing.subscription!.seats }}, counting pending invitations.
            <RouterLink :to="{ name: 'settings', hash: '#subscription' }" class="underline underline-offset-4">
              Add seats
            </RouterLink>
          </p>
          <p v-else-if="billing?.enabled && !billing.exempt" class="text-sm text-muted-foreground">
            Inviting people takes a subscription, with a seat for each.
            <RouterLink :to="{ name: 'settings', hash: '#subscription' }" class="underline underline-offset-4">
              See the subscription
            </RouterLink>
          </p>
          <p v-if="invite.error.value" class="text-sm text-destructive">
            {{ invite.error.value.message }}
          </p>
          <p v-else-if="notice" class="text-sm text-muted-foreground">
            {{ notice }}
          </p>
          <ul v-if="team.invitations.length" class="divide-y border-t">
            <li v-for="item in team.invitations" :key="item.id" class="flex items-center justify-between gap-2 py-3 last:pb-0">
              <div class="min-w-0 text-sm">
                <p class="truncate font-medium">
                  {{ item.email }}
                </p>
                <p class="text-muted-foreground">
                  Invited {{ formatDay(item.createdAt) }} · expires {{ formatDay(item.expiresAt) }}
                </p>
              </div>
              <Button size="sm" variant="outline" :disabled="act.isPending.value" @click="act.mutate(() => cancelInvitation(item.id))">
                Cancel
              </Button>
            </li>
          </ul>
        </CardContent>
      </Card>

      <div class="flex flex-wrap gap-2">
        <template v-if="isOwner">
          <Button variant="outline" size="sm" @click="startRename(team)">
            Rename team
          </Button>
          <Button variant="ghost" size="sm" class="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/20" @click="ask({ kind: 'delete', who: team.name })">
            Delete team
          </Button>
        </template>
        <Button v-else variant="outline" size="sm" @click="ask({ kind: 'leave', who: team.name })">
          Leave team
        </Button>
      </div>
    </template>

    <AlertDialog v-model:open="renameOpen">
      <AlertDialogContent>
        <form class="space-y-4" @submit.prevent="rename.mutate()">
          <AlertDialogHeader>
            <AlertDialogTitle>Rename the team</AlertDialogTitle>
            <AlertDialogDescription>Everyone in the team sees the new name, and agents write to the team by it.</AlertDialogDescription>
          </AlertDialogHeader>
          <div class="space-y-2">
            <Label for="team-name">Team name</Label>
            <Input id="team-name" v-model="draftName" maxlength="80" required autofocus />
          </div>
          <p v-if="rename.error.value" class="text-sm text-destructive">
            {{ rename.error.value.message }}
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">
              Cancel
            </AlertDialogCancel>
            <Button type="submit" :disabled="rename.isPending.value">
              Save
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog v-model:open="dialogOpen">
      <AlertDialogContent v-if="confirming">
        <AlertDialogHeader>
          <AlertDialogTitle>{{ CONFIRMATIONS[confirming.kind].title(confirming.who) }}</AlertDialogTitle>
          <AlertDialogDescription>{{ CONFIRMATIONS[confirming.kind].text }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction :class="buttonVariants({ variant: 'destructive' })" @click="confirmAction">
            {{ CONFIRMATIONS[confirming.kind].action }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </main>
</template>
