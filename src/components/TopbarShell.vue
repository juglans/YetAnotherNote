<script setup lang="ts">
const props = defineProps<{
  pageLabel: string;
}>();
</script>

<template>
  <header class="topbar-shell">
    <div class="topbar-shell__brand">YetAnotherNote</div>
    <div class="topbar-shell__page">{{ props.pageLabel }}</div>
  </header>
</template>
