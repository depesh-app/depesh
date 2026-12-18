<script setup lang="ts">
import { computed } from 'vue'
import { renderMessage } from '@/lib/markdown'

const props = defineProps<{ body: string }>()

const html = computed(() => renderMessage(props.body, 'Image'))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- renderMessage escapes raw HTML and keeps only http(s) and mailto links -->
  <div class="message-body" v-html="html" />
</template>
