import { defineStore } from 'pinia';

const STORAGE_KEY = 'yan-app-shell';

export type ThemePreference = 'dark' | 'light' | 'system';

type ShellState = {
  sidebarVisible: boolean;
  themePreference: ThemePreference;
};

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'dark' || value === 'light' || value === 'system';
}

export function getStoredShellState(): Partial<ShellState> {
  if (typeof window === 'undefined') {
    return {};
  }

  const rawState = window.localStorage.getItem(STORAGE_KEY);
  if (!rawState) {
    return {};
  }

  try {
    return JSON.parse(rawState) as Partial<ShellState>;
  } catch {
    return {};
  }
}

export function resolveTheme(preference: ThemePreference): 'dark' | 'light' {
  if (preference !== 'system') {
    return preference;
  }

  if (typeof window === 'undefined') {
    return 'dark';
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export const useAppShellStore = defineStore('appShell', {
  state: (): ShellState => ({
    sidebarVisible: true,
    themePreference: 'system',
  }),
  actions: {
    initializeFromStorage() {
      const parsedState = getStoredShellState();
      this.sidebarVisible = parsedState.sidebarVisible ?? this.sidebarVisible;
      this.themePreference = isThemePreference(parsedState.themePreference) ? parsedState.themePreference : this.themePreference;
    },
    toggleSidebar() {
      this.sidebarVisible = !this.sidebarVisible;
      this.persist();
    },
    cycleThemePreference() {
      const nextPreference: Record<ThemePreference, ThemePreference> = {
        system: 'dark',
        dark: 'light',
        light: 'system',
      };
      this.themePreference = nextPreference[this.themePreference];
      this.persist();
    },
    persist() {
      if (typeof window === 'undefined') {
        return;
      }

      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          sidebarVisible: this.sidebarVisible,
          themePreference: this.themePreference,
        }),
      );
    },
  },
});
