import { ref } from 'vue';

const SAVE_DELAY_MS = 350;

export function useSaveQueue() {
  const pendingCount = ref(0);
  const saveStatus = ref<'synced' | 'saving' | 'error'>('synced');
  const saveError = ref<string | null>(null);
  let saveTimer: number | null = null;

  function clearPendingTimer() {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
  }

  function schedule(task: () => Promise<void>) {
    clearPendingTimer();
    pendingCount.value += 1;
    saveStatus.value = 'saving';
    saveError.value = null;

    saveTimer = window.setTimeout(async () => {
      try {
        await task();
        saveStatus.value = 'synced';
      } catch (error) {
        saveStatus.value = 'error';
        saveError.value = error instanceof Error ? error.message : 'Save failed';
      } finally {
        pendingCount.value = 0;
        saveTimer = null;
      }
    }, SAVE_DELAY_MS);
  }

  return {
    pendingCount,
    saveStatus,
    saveError,
    schedule,
  };
}
