import { ref } from 'vue';

import * as notesApi from '@/api/notes';
import { mapBlockTree } from '@/utils/blockTree';
import type { BlockNode, PageViewPayload } from '@shared/types';

export function usePageEditor() {
  const pageData = ref<PageViewPayload | null>(null);
  const focusedBlockId = ref<string | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);

  function applyResponse(payload: PageViewPayload, focusBlockId: string | null = null) {
    pageData.value = payload;
    focusedBlockId.value = focusBlockId;
  }

  async function loadPage(pageId: string) {
    loading.value = true;
    error.value = null;
    try {
      const payload = await notesApi.getPage(pageId);
      applyResponse(payload, payload.blocks[0]?.id ?? null);
    } catch (loadError) {
      error.value = loadError instanceof Error ? loadError.message : 'Failed to load page';
    } finally {
      loading.value = false;
    }
  }

  function updateLocalBlock(blockId: string, updater: (block: BlockNode) => BlockNode) {
    if (!pageData.value) {
      return;
    }

    pageData.value = {
      ...pageData.value,
      blocks: mapBlockTree(pageData.value.blocks, blockId, updater),
    };
  }

  async function refreshPage(pageId: string) {
    const payload = await notesApi.getPage(pageId);
    applyResponse(payload, focusedBlockId.value);
  }

  return {
    pageData,
    focusedBlockId,
    loading,
    error,
    applyResponse,
    loadPage,
    updateLocalBlock,
    refreshPage,
  };
}
