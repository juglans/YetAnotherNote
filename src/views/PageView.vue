<script setup lang="ts">
import { onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';

import * as notesApi from '@/api/notes';
import NoteEditor from '@/components/NoteEditor.vue';
import { usePageEditor } from '@/composables/usePageEditor';
import { useSaveQueue } from '@/composables/useSaveQueue';
import { usePageContextStore } from '@/stores/pageContext';
import type { BlockOperationResponse } from '@shared/types';

const props = defineProps<{
  pageId: string;
}>();

const router = useRouter();
const pageContext = usePageContextStore();
const pageEditor = usePageEditor();
const saveQueue = useSaveQueue();

async function loadPage() {
  await pageEditor.loadPage(props.pageId);
  if (pageEditor.pageData.value) {
    pageContext.setCurrentPageTitle(pageEditor.pageData.value.page.title);
  }
}

async function runBlockOperation(operation: () => Promise<BlockOperationResponse>) {
  const response = await operation();
  pageEditor.applyResponse(response.page, response.focusBlockId);
  pageContext.setCurrentPageTitle(response.page.page.title);
}

async function handleCreateAfter(blockId: string) {
  await runBlockOperation(() => notesApi.createBlockAfter(blockId));
}

async function handleIndent(blockId: string) {
  await runBlockOperation(() => notesApi.indentBlock(blockId));
}

async function handleOutdent(blockId: string) {
  await runBlockOperation(() => notesApi.outdentBlock(blockId));
}

async function handleRemoveEmpty(blockId: string) {
  await runBlockOperation(() => notesApi.deleteEmptyBlock(blockId));
}

async function handleToggleCollapse(blockId: string) {
  await runBlockOperation(() => notesApi.toggleBlockCollapse(blockId));
}

async function handleRefreshPage(pageId: string) {
  await pageEditor.refreshPage(pageId);
  if (pageEditor.pageData.value) {
    pageContext.setCurrentPageTitle(pageEditor.pageData.value.page.title);
  }
}

function handleFocus(blockId: string) {
  pageEditor.focusedBlockId.value = blockId;
}

function handleBlurBlock(blockId: string) {
  if (pageEditor.focusedBlockId.value === blockId) {
    pageEditor.focusedBlockId.value = null;
  }
}

async function handleOpenPage(pageId: string) {
  await router.push({ name: 'page', params: { pageId } });
}

function handleQueueSave(task: () => Promise<void>) {
  saveQueue.schedule(task);
}

onMounted(() => {
  void loadPage();
});

watch(
  () => props.pageId,
  () => {
    void loadPage();
  },
);
</script>

<template>
  <NoteEditor
    :page-data="pageEditor.pageData.value"
    :focused-block-id="pageEditor.focusedBlockId.value"
    :loading="pageEditor.loading.value"
    :error="pageEditor.error.value"
    :save-status="saveQueue.saveStatus.value"
    :save-error="saveQueue.saveError.value"
    @create-after="handleCreateAfter"
    @indent="handleIndent"
    @outdent="handleOutdent"
    @remove-empty="handleRemoveEmpty"
    @refresh-page="handleRefreshPage"
    @focus="handleFocus"
    @blur-block="handleBlurBlock"
    @toggle-collapse="handleToggleCollapse"
    @open-page="handleOpenPage"
    @queue-save="handleQueueSave"
  />
</template>
