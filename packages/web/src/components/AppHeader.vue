<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { currentUser, signOut } from '@/lib/auth'

const router = useRouter()
const { t } = useI18n()
const email = ref('')

onMounted(async () => {
  email.value = (await currentUser())?.email ?? ''
})

const links = [
  { name: 'home', label: 'nav.connect' },
  { name: 'contacts', label: 'nav.contacts' },
  { name: 'settings', label: 'nav.settings' },
] as const

async function leave(): Promise<void> {
  await signOut()
  await router.push({ name: 'sign-in' })
}
</script>

<template>
  <header class="flex flex-wrap items-center justify-between gap-2">
    <nav class="flex items-center gap-1">
      <RouterLink :to="{ name: 'home' }" class="mr-2 font-semibold tracking-tight">
        depesh
      </RouterLink>
      <Button v-for="link in links" :key="link.name" as-child variant="ghost" size="sm">
        <RouterLink :to="{ name: link.name }" active-class="bg-accent text-accent-foreground">
          {{ t(link.label) }}
        </RouterLink>
      </Button>
    </nav>
    <div class="flex items-center gap-2 text-sm text-muted-foreground">
      <span class="truncate">{{ email }}</span>
      <Button variant="ghost" size="sm" @click="leave">
        {{ t('common.signOut') }}
      </Button>
    </div>
  </header>
</template>
