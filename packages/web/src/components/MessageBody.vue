<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { renderMessage } from '@/lib/markdown'

const props = defineProps<{ body: string }>()
const { t } = useI18n()

const html = computed(() => renderMessage(props.body, t('message.image')))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- renderMessage escapes raw HTML and keeps only http(s) and mailto links -->
  <div class="message-body" v-html="html" />
</template>
