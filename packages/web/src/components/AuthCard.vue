<script setup lang="ts">
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

defineProps<{ title: string, description?: string }>()
</script>

<template>
  <main class="min-h-dvh flex items-center justify-center px-4 py-10">
    <Card class="w-full max-w-sm">
      <CardHeader>
        <p class="text-sm font-semibold tracking-tight text-muted-foreground">
          depesh
        </p>
        <CardTitle class="text-xl">
          {{ title }}
        </CardTitle>
        <CardDescription v-if="description">
          {{ description }}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <slot />
      </CardContent>
    </Card>
  </main>
</template>
