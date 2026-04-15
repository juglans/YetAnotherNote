<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import * as notesApi from '@/api/notes';
import type { BlockNode, BlockReferencePreview } from '@shared/types';

type DisplaySegment = {
  key: string;
  type: 'text' | 'page' | 'tag' | 'block';
  text: string;
  target?: string;
};

type SuggestionItem = {
  id: string;
  title: string;
  insertText: string;
  helperText?: string;
  emphasisText?: string;
};

const props = defineProps<{
  block: BlockNode;
  depth?: number;
  focusedBlockId: string | null;
  saveStatus: 'synced' | 'saving' | 'error';
  saveError: string | null;
  blockReferencePreviews: Record<string, BlockReferencePreview[]>;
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
  queueSave: [task: () => Promise<void>];
}>();

const router = useRouter();
const content = ref(props.block.content);
const editorRef = ref<HTMLTextAreaElement | null>(null);
const pageSuggestions = ref<SuggestionItem[]>([]);
const selectedSuggestionIndex = ref(0);
const showSuggestions = ref(false);
const suggestionMode = ref<'page' | 'tag' | 'block' | null>(null);
const triggerQuery = ref('');
const triggerRange = ref<{ start: number; end: number } | null>(null);

watch(
  () => props.block.content,
  (nextContent) => {
    if (nextContent !== content.value) {
      content.value = nextContent;
    }
  },
);

watch(
  () => props.focusedBlockId,
  async (focusedBlockId) => {
    if (focusedBlockId === props.block.id) {
      await nextTick();
      editorRef.value?.focus();
      editorRef.value?.setSelectionRange(content.value.length, content.value.length);
    }
  },
  { immediate: true },
);

const hasChildren = computed(() => props.block.children.length > 0);
const depthStyle = computed(() => ({
  '--depth': String(props.depth ?? 0),
}));
const isEditing = computed(() => props.focusedBlockId === props.block.id);
const blockReferencePreview = computed(() => props.blockReferencePreviews[props.block.id] ?? []);
const displaySegments = computed(() => parseDisplaySegments(content.value));

function parseDisplaySegments(rawContent: string): DisplaySegment[] {
  const regex = /(\[\[[^\]]+\]\]|【【[^】]+】】|\(\([A-Za-z0-9_-]+\)\)|#[^\s#()[\]]+)/g;
  const segments: DisplaySegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null = regex.exec(rawContent);

  while (match) {
    if (match.index > lastIndex) {
      segments.push({
        key: `text-${lastIndex}`,
        type: 'text',
        text: rawContent.slice(lastIndex, match.index),
      });
    }

    const token = match[0];
    if (token.startsWith('[[') || token.startsWith('【【')) {
      const title = token.slice(2, -2).trim();
      segments.push({
        key: `page-${match.index}`,
        type: 'page',
        text: token,
        target: title,
      });
    } else if (token.startsWith('#')) {
      segments.push({
        key: `tag-${match.index}`,
        type: 'tag',
        text: token,
        target: token.slice(1),
      });
    } else if (token.startsWith('((')) {
      segments.push({
        key: `block-${match.index}`,
        type: 'block',
        text: token,
        target: token.slice(2, -2),
      });
    }

    lastIndex = match.index + token.length;
    match = regex.exec(rawContent);
  }

  if (lastIndex < rawContent.length) {
    segments.push({
      key: `text-${lastIndex}`,
      type: 'text',
      text: rawContent.slice(lastIndex),
    });
  }

  return segments;
}

function buildPageSuggestions(insertTextForPage: (title: string) => string, pages: SuggestionItem[], rawQuery: string) {
  if (pages.length > 0) {
    return pages;
  }

  const normalizedQuery = rawQuery.trim();
  if (!normalizedQuery) {
    return pages;
  }

  return [
    {
      id: `create-${normalizedQuery}`,
      title: normalizedQuery,
      insertText: insertTextForPage(normalizedQuery),
      helperText: '使用',
      emphasisText: `${normalizedQuery}`,
    },
  ];
}

function clearSuggestions() {
  showSuggestions.value = false;
  selectedSuggestionIndex.value = 0;
  suggestionMode.value = null;
  triggerQuery.value = '';
  triggerRange.value = null;
}

function updateSuggestions() {
  const editor = editorRef.value;
  if (!editor) {
    return;
  }

  const cursor = editor.selectionStart ?? content.value.length;
  const beforeCursor = content.value.slice(0, cursor);
  const pageLinkMatch = beforeCursor.match(/(\[\[|【【)([^\]】]*)$/);
  const tagMatch = beforeCursor.match(/(^|\s)#([^\s#()[\]]*)$/);
  const blockRefMatch = beforeCursor.match(/\(\(([A-Za-z0-9_-]*)$/);

  if (pageLinkMatch) {
    const pageTrigger = pageLinkMatch[1];
    triggerQuery.value = pageLinkMatch[2];
    triggerRange.value = {
      start: beforeCursor.lastIndexOf(pageTrigger),
      end: cursor,
    };
    suggestionMode.value = 'page';
    void notesApi.searchWorkspace(triggerQuery.value).then((result) => {
      pageSuggestions.value = buildPageSuggestions(
        (title) => `[[${title}]]`,
        result.pages.map((page) => ({
          id: page.id,
          title: page.title,
          insertText: `[[${page.title}]]`,
        })),
        triggerQuery.value,
      );
      selectedSuggestionIndex.value = 0;
      showSuggestions.value = pageSuggestions.value.length > 0;
    });
    return;
  }

  if (tagMatch) {
    triggerQuery.value = tagMatch[2];
    triggerRange.value = {
      start: cursor - triggerQuery.value.length - 1,
      end: cursor,
    };
    suggestionMode.value = 'tag';
    void notesApi.searchWorkspace(triggerQuery.value).then((result) => {
      pageSuggestions.value = buildPageSuggestions(
        (title) => `#${title}`,
        result.pages.map((page) => ({
          id: page.id,
          title: page.title,
          insertText: `#${page.title}`,
        })),
        triggerQuery.value,
      );
      selectedSuggestionIndex.value = 0;
      showSuggestions.value = pageSuggestions.value.length > 0;
    });
    return;
  }

  if (blockRefMatch) {
    triggerQuery.value = blockRefMatch[1];
    triggerRange.value = {
      start: beforeCursor.lastIndexOf('(('),
      end: cursor,
    };
    suggestionMode.value = 'block';
    void notesApi.searchWorkspace(triggerQuery.value).then((result) => {
      pageSuggestions.value = result.blocks.map((block) => ({
        id: block.id,
        title: `${block.pageTitle}: ${block.content || '(empty block)'}`,
        insertText: `((${block.id}))`,
      }));
      selectedSuggestionIndex.value = 0;
      showSuggestions.value = pageSuggestions.value.length > 0;
    });
    return;
  }

  clearSuggestions();
}

function commitSuggestion(insertText: string) {
  const range = triggerRange.value;
  const editor = editorRef.value;
  if (!range || !editor) {
    return;
  }

  const nextContent = `${content.value.slice(0, range.start)}${insertText}${content.value.slice(range.end)}`;
  content.value = nextContent;
  clearSuggestions();

  emit('queueSave', async () => {
    const response = await notesApi.updateBlock(props.block.id, { content: nextContent });
    emit('refreshPage', response.page.page.id);
  });

  void nextTick(() => {
    const caret = range.start + insertText.length;
    editor.focus();
    editor.setSelectionRange(caret, caret);
  });
}

function commitSelectedSuggestion() {
  const suggestion = pageSuggestions.value[selectedSuggestionIndex.value];
  if (!suggestion) {
    return;
  }

  commitSuggestion(suggestion.insertText);
}

function handleInput() {
  emit('focus', props.block.id);
  emit('queueSave', async () => {
    const response = await notesApi.updateBlock(props.block.id, { content: content.value });
    emit('refreshPage', response.page.page.id);
  });
  updateSuggestions();
}

function handleKeyup(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Home' || event.key === 'End') {
    updateSuggestions();
  }
}

function handleFocus() {
  emit('focus', props.block.id);
}

function handleBlur() {
  clearSuggestions();
  window.setTimeout(() => {
    emit('blurBlock', props.block.id);
  }, 0);
}

function focusBlock() {
  emit('focus', props.block.id);
}

async function openPageReference(title: string) {
  const page = await notesApi.resolvePageByTitle(title);
  await router.push({ name: 'page', params: { pageId: page.page.id } });
}

async function openBlockReference(targetBlockId: string) {
  const preview = blockReferencePreview.value.find((item) => item.targetBlockId === targetBlockId);
  if (!preview) {
    return;
  }

  await router.push({ name: 'page', params: { pageId: preview.targetPageId } });
}

function handleKeydown(event: KeyboardEvent) {
  if (showSuggestions.value && event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    commitSelectedSuggestion();
    return;
  }

  if (showSuggestions.value && event.key === 'ArrowDown') {
    event.preventDefault();
    selectedSuggestionIndex.value = Math.min(selectedSuggestionIndex.value + 1, pageSuggestions.value.length - 1);
    return;
  }

  if (showSuggestions.value && event.key === 'ArrowUp') {
    event.preventDefault();
    selectedSuggestionIndex.value = Math.max(selectedSuggestionIndex.value - 1, 0);
    return;
  }

  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    if (!content.value.trim() && (props.depth ?? 0) > 0) {
      emit('outdent', props.block.id);
      return;
    }
    emit('createAfter', props.block.id);
    return;
  }

  if (event.key === 'Tab' && !event.shiftKey) {
    event.preventDefault();
    emit('indent', props.block.id);
    return;
  }

  if (event.key === 'Tab' && event.shiftKey) {
    event.preventDefault();
    emit('outdent', props.block.id);
    return;
  }

  if (event.key === 'Backspace') {
    const editor = editorRef.value;
    const caretAtStart = !!editor && editor.selectionStart === 0 && editor.selectionEnd === 0;
    if (caretAtStart && !content.value.trim() && !hasChildren.value) {
      event.preventDefault();
      emit('removeEmpty', props.block.id);
    }
  }

  if (event.key === 'Escape' && showSuggestions.value) {
    clearSuggestions();
  }
}
</script>

<template>
  <div class="block-node" :style="depthStyle">
    <div class="block-node__row">
      <button
        class="block-node__toggle"
        :class="{
          'block-node__toggle--has-children': hasChildren,
          'is-collapsed': hasChildren && props.block.collapsed,
          'is-expanded': hasChildren && !props.block.collapsed,
        }"
        type="button"
        :disabled="!hasChildren"
        @click="emit('toggleCollapse', props.block.id)"
      >
        <span class="block-node__bullet" aria-hidden="true"></span>
      </button>
      <div class="block-node__editor-wrap">
        <textarea
          v-if="isEditing"
          :id="props.block.id"
          ref="editorRef"
          v-model="content"
          class="block-node__editor"
          rows="1"
          spellcheck="false"
          @focus="handleFocus"
          @blur="handleBlur"
          @input="handleInput"
          @keydown="handleKeydown"
          @keyup="handleKeyup"
        />
        <div
          v-else
          class="block-node__display"
          tabindex="0"
          @click="focusBlock"
          @keydown.enter.prevent="focusBlock"
          @keydown.space.prevent="focusBlock"
        >
          <template v-if="displaySegments.length > 0">
            <template v-for="segment in displaySegments" :key="segment.key">
              <span v-if="segment.type === 'text'">{{ segment.text }}</span>
              <button v-else-if="segment.type === 'page'" class="inline-ref" type="button" @click.stop="openPageReference(segment.target ?? '')">
                {{ segment.text }}
              </button>
              <button
                v-else-if="segment.type === 'tag'"
                class="inline-ref inline-ref--tag"
                type="button"
                @click.stop="openPageReference(segment.target ?? '')"
              >
                {{ segment.text }}
              </button>
              <button
                v-else
                class="inline-ref inline-ref--block"
                type="button"
                @click.stop="openBlockReference(segment.target ?? '')"
              >
                {{ segment.text }}
              </button>
            </template>
          </template>
          <span v-else class="block-node__placeholder">Empty block</span>
        </div>
        <div v-if="showSuggestions && pageSuggestions.length > 0" class="page-suggestions">
          <button
            v-for="(suggestion, index) in pageSuggestions"
            :key="suggestion.id"
            class="page-suggestions__item"
            :class="{ 'is-active': index === selectedSuggestionIndex }"
            type="button"
            @mousedown.prevent="commitSuggestion(suggestion.insertText)"
          >
            <template v-if="suggestion.helperText && suggestion.emphasisText">
              <span class="page-suggestions__helper">{{ suggestion.helperText }}</span>
              <span class="page-suggestions__emphasis">{{ suggestion.emphasisText }}</span>
              <span class="page-suggestions__helper">新建页面</span>
            </template>
            <template v-else>
              {{ suggestion.insertText }}
            </template>
          </button>
        </div>
        <div v-if="blockReferencePreview.length > 0" class="block-reference-preview">
          <button
            v-for="preview in blockReferencePreview"
            :key="preview.targetBlockId"
            class="block-reference-preview__item"
            type="button"
            @click="openBlockReference(preview.targetBlockId)"
          >
            <span class="block-reference-preview__page">{{ preview.targetPageTitle }}</span>
            <span class="block-reference-preview__content">{{ preview.content || '(empty block)' }}</span>
          </button>
        </div>
      </div>
    </div>

    <div v-if="!props.block.collapsed && props.block.children.length > 0" class="block-node__children">
      <BlockNode
        v-for="child in props.block.children"
        :key="child.id"
        :block="child"
        :depth="1"
        :focused-block-id="props.focusedBlockId"
        :save-status="props.saveStatus"
        :save-error="props.saveError"
        :block-reference-previews="props.blockReferencePreviews"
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
  </div>
</template>
