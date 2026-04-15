<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import * as notesApi from '@/api/notes';
import BlockNode from '@/components/BlockNode.vue';
import { useSaveQueue } from '@/composables/useSaveQueue';
import { usePageContextStore } from '@/stores/pageContext';
import type { BlockNode as BlockNodeType, BlockOperationResponse, JournalsViewPayload, PageViewPayload } from '@shared/types';

const router = useRouter();
const pageContext = usePageContextStore();
const saveQueue = useSaveQueue();
const journals = ref<JournalsViewPayload | null>(null);
const focusedBlockId = ref<string | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);

function hasMeaningfulContent(blocks: BlockNodeType[]): boolean {
  return blocks.some((block) => block.content.trim().length > 0 || hasMeaningfulContent(block.children));
}

function applyDayPayload(payload: PageViewPayload) {
  if (!journals.value) {
    return;
  }

  const nextDays = [...journals.value.days];
  const existingIndex = nextDays.findIndex((day) => day.page.id === payload.page.id);

  if (!hasMeaningfulContent(payload.blocks)) {
    if (existingIndex >= 0) {
      nextDays.splice(existingIndex, 1);
      journals.value = { days: nextDays };
    }
    focusedBlockId.value = null;
    return;
  }

  if (existingIndex >= 0) {
    nextDays.splice(existingIndex, 1, payload);
  } else {
    nextDays.unshift(payload);
  }

  journals.value = { days: nextDays };
}

async function loadJournals() {
  loading.value = true;
  error.value = null;

  try {
    journals.value = await notesApi.getJournalsPage();
    pageContext.setCurrentPageTitle('Journals');
  } catch (loadError) {
    error.value = loadError instanceof Error ? loadError.message : 'Failed to load journals';
  } finally {
    loading.value = false;
  }
}

async function runBlockOperation(operation: () => Promise<BlockOperationResponse>) {
  const response = await operation();
  applyDayPayload(response.page);
  focusedBlockId.value = hasMeaningfulContent(response.page.blocks) ? response.focusBlockId : null;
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
  const payload = await notesApi.getPage(pageId);
  applyDayPayload(payload);
}

function handleFocus(blockId: string) {
  focusedBlockId.value = blockId;
}

function handleBlurBlock(blockId: string) {
  if (focusedBlockId.value === blockId) {
    focusedBlockId.value = null;
  }
}

function handleQueueSave(task: () => Promise<void>) {
  saveQueue.schedule(task);
}

async function openDay(pageId: string) {
  await router.push({ name: 'page', params: { pageId } });
}

onMounted(() => {
  void loadJournals();
});
</script>

<template>
  <section class="journals-view">
    <header class="journals-view__header">
      <h1 class="journals-view__title">Journals</h1>
    </header>

    <div v-if="loading" class="note-editor__state">Loading...</div>
    <div v-else-if="error" class="note-editor__state note-editor__state--error">{{ error }}</div>
    <div v-else-if="journals" class="journals-view__list">
      <article v-for="day in journals.days" :key="day.page.id" class="journals-day">
        <div class="journals-day__head">
          <button class="journals-day__open" type="button" @click="openDay(day.page.id)">
            {{ day.page.title }}
          </button>
          <span class="journals-day__meta">{{ day.blocks.length }} root blocks</span>
        </div>
        <div class="journals-day__content">
          <BlockNode
            v-for="block in day.blocks"
            :key="block.id"
            :block="block"
            :depth="0"
            :focused-block-id="focusedBlockId"
            :save-status="saveQueue.saveStatus.value"
            :save-error="saveQueue.saveError.value"
            :block-reference-previews="day.blockReferencePreviews"
            @create-after="handleCreateAfter"
            @indent="handleIndent"
            @outdent="handleOutdent"
            @remove-empty="handleRemoveEmpty"
            @refresh-page="handleRefreshPage"
            @focus="handleFocus"
            @blur-block="handleBlurBlock"
            @toggle-collapse="handleToggleCollapse"
            @queue-save="handleQueueSave"
          />
        </div>
      </article>
    </div>
  </section>
</template>
