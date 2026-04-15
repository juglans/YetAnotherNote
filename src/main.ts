import { createApp } from 'vue';
import { createPinia } from 'pinia';

import App from './App.vue';
import { router } from './router';
import { getStoredShellState, resolveTheme, type ThemePreference } from './stores/appShell';
import './style.css';

const storedShellState = getStoredShellState();
const initialThemePreference = storedShellState.themePreference as ThemePreference | undefined;
const initialTheme = resolveTheme(initialThemePreference === 'dark' || initialThemePreference === 'light' || initialThemePreference === 'system' ? initialThemePreference : 'system');
document.documentElement.dataset.theme = initialTheme;

const app = createApp(App);

app.use(createPinia());
app.use(router);
app.mount('#app');
