<script setup lang="ts">
// The logo from brand/: the name on the yellow strip, the same on light and dark.
import logo from '../../../../brand/depesh-logo.svg?raw'
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- our own logo file, not user content -->
  <span class="inline-flex [&>svg]:h-full [&>svg]:w-auto" v-html="logo" />
</template>
