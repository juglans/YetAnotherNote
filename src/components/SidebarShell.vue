<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';

const route = useRoute();

const currentPath = computed(() => route.path);
</script>

<template>
  <aside class="sidebar-shell">
    <nav class="sidebar-shell__nav">
      <RouterLink class="sidebar-shell__link" :class="{ 'is-active': currentPath === '/journals' }" to="/journals">
        Journals
      </RouterLink>
    </nav>
  </aside>
</template>
