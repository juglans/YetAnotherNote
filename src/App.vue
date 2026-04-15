<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { RouterView, useRoute } from 'vue-router';

import SidebarShell from '@/components/SidebarShell.vue';
import { resolveTheme, useAppShellStore } from '@/stores/appShell';

const route = useRoute();
const appShell = useAppShellStore();

const isJournalsRoute = computed(() => route.name === 'journals');
const themeButtonLabel = computed(() => {
  switch (appShell.themePreference) {
    case 'dark':
      return '深色';
    case 'light':
      return '浅色';
    default:
      return '系统';
  }
});

let mediaQueryList: MediaQueryList | null = null;
let mediaQueryListener: (() => void) | null = null;

function applyTheme() {
  document.documentElement.dataset.theme = resolveTheme(appShell.themePreference);
}

function bindSystemThemeListener() {
  if (typeof window === 'undefined') {
    return;
  }

  if (mediaQueryList && mediaQueryListener) {
    mediaQueryList.removeEventListener('change', mediaQueryListener);
  }

  mediaQueryList = null;
  mediaQueryListener = null;

  if (appShell.themePreference !== 'system') {
    return;
  }

  mediaQueryList = window.matchMedia('(prefers-color-scheme: dark)');
  mediaQueryListener = () => {
    applyTheme();
  };
  mediaQueryList.addEventListener('change', mediaQueryListener);
}

function handleCycleTheme() {
  appShell.cycleThemePreference();
  applyTheme();
  bindSystemThemeListener();
}

onMounted(() => {
  appShell.initializeFromStorage();
  applyTheme();
  bindSystemThemeListener();
});

onBeforeUnmount(() => {
  if (mediaQueryList && mediaQueryListener) {
    mediaQueryList.removeEventListener('change', mediaQueryListener);
  }
});
</script>

<template>
  <div class="app-shell">
    <div class="app-shell__body" :class="{ 'has-sidebar': appShell.sidebarVisible }">
      <div class="shell-controls">
        <button class="sidebar-float-toggle" type="button" :aria-label="appShell.sidebarVisible ? 'Hide sidebar' : 'Show sidebar'" @click="appShell.toggleSidebar()">
          <span></span>
          <span></span>
          <span></span>
        </button>
        <button class="theme-float-toggle" type="button" :aria-label="`切换主题，当前为${themeButtonLabel}`" @click="handleCycleTheme()">
          主题 · {{ themeButtonLabel }}
        </button>
      </div>
      <SidebarShell v-if="appShell.sidebarVisible" />
      <main class="app-shell__main" :class="{ 'is-sidebar-hidden': !appShell.sidebarVisible, 'is-journals-view': isJournalsRoute }">
        <RouterView />
      </main>
    </div>
  </div>
</template>
