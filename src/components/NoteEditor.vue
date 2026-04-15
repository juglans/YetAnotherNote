<script setup lang="ts">
import type { LinkedReference, PageViewPayload } from '@shared/types';

import BlockNode from '@/components/BlockNode.vue';

const props = defineProps<{
  pageData: PageViewPayload | null;
  focusedBlockId: string | null;
  loading: boolean;
  error: string | null;
  saveStatus: 'synced' | 'saving' | 'error';
  saveError: string | null;
}>();

const emit = defineEmits<{
  createAfter: [blockId: string];
  indent: [blockId: string];
  outdent: [blockId: string];
  removeEmpty: [blockId: string];
  refreshPage: [pageId: string];
  focus: [blockId: string];
  blurBlock: [blockId: string];
  toggleCollapse: [blockId: string];
  openPage: [pageId: string];
  queueSave: [task: () => Promise<void>];
}>();

function formatReferenceTitle(reference: LinkedReference) {
  return reference.sourcePageTitle;
}
</script>

<template>
  <section class="note-editor">
    <div v-if="loading" class="note-editor__state">Loading...</div>
    <div v-else-if="error" class="note-editor__state note-editor__state--error">{{ error }}</div>
    <template v-else-if="props.pageData">
      <header class="note-editor__header">
        <div>
          <nav class="note-editor__breadcrumb" aria-label="Breadcrumb">
            <RouterLink class="note-editor__breadcrumb-home" to="/">
              <span class="note-editor__logo" aria-hidden="true">Y</span>
              <span>主页</span>
            </RouterLink>
            <span class="note-editor__breadcrumb-separator" aria-hidden="true">/</span>
            <span class="note-editor__breadcrumb-current">{{ props.pageData.page.title }}</span>
          </nav>
          <p class="note-editor__eyebrow">{{ props.pageData.page.kind === 'daily' ? 'Daily Notes' : 'Page' }}</p>
          <h1 class="note-editor__title">{{ props.pageData.page.title }}</h1>
        </div>
        <div class="note-editor__save-status" :class="`is-${props.saveStatus}`">
          <span v-if="props.saveStatus === 'saving'">Saving...</span>
          <span v-else-if="props.saveStatus === 'error'">{{ props.saveError ?? 'Save failed' }}</span>
          <span v-else>Synced</span>
        </div>
      </header>

      <div class="note-editor__surface">
        <div class="note-editor__blocks">
          <BlockNode
            v-for="block in props.pageData.blocks"
            :key="block.id"
            :block="block"
            :depth="0"
            :focused-block-id="props.focusedBlockId"
            :save-status="props.saveStatus"
            :save-error="props.saveError"
            :block-reference-previews="props.pageData.blockReferencePreviews"
            @create-after="emit('createAfter', $event)"
            @indent="emit('indent', $event)"
            @outdent="emit('outdent', $event)"
            @remove-empty="emit('removeEmpty', $event)"
            @refresh-page="emit('refreshPage', $event)"
            @focus="emit('focus', $event)"
            @blur-block="emit('blurBlock', $event)"
            @toggle-collapse="emit('toggleCollapse', $event)"
            @queue-save="emit('queueSave', $event)"
          />
        </div>

        <section class="linked-references">
          <h2>Linked References</h2>
          <p v-if="props.pageData.linkedReferences.length === 0" class="linked-references__empty">
            No linked references yet.
          </p>
          <div v-else class="linked-references__list">
            <button
              v-for="reference in props.pageData.linkedReferences"
              :key="reference.sourceBlockId"
              class="linked-references__item"
              type="button"
              @click="emit('openPage', reference.sourcePageId)"
            >
              <span class="linked-references__page">{{ formatReferenceTitle(reference) }}</span>
              <span class="linked-references__content">{{ reference.content || '(empty block)' }}</span>
            </button>
          </div>
        </section>
      </div>
    </template>
  </section>
</template>
