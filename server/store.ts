import type {
  BlockNode,
  BlockOperationResponse,
  BlockRecord,
  BlockReferencePreview,
  CreateBlockAfterPayload,
  JournalsViewPayload,
  LinkedReference,
  LinkEdgeRecord,
  NoteDataStore,
  PageRecord,
  PageViewPayload,
  SearchBlockResult,
  SearchPageResult,
  SearchPayload,
  UpdateBlockPayload,
} from '@shared/types';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE_PATH = path.resolve(__dirname, '../data/store.json');

type RouteOperationResult = BlockOperationResponse;

const EMPTY_STORE: NoteDataStore = {
  pages: {},
  blocks: {},
  linkEdges: {},
};
const DATA_FILE_TEMP_PATH = `${DATA_FILE_PATH}.tmp`;

let storeOperationQueue: Promise<void> = Promise.resolve();

function runStoreOperation<T>(operation: () => Promise<T>) {
  const nextOperation = storeOperationQueue.then(() => operation(), () => operation());
  storeOperationQueue = nextOperation.then(
    () => undefined,
    () => undefined,
  );
  return nextOperation;
}

function withStore<T>(operation: (store: NoteDataStore) => Promise<T> | T) {
  return runStoreOperation(async () => {
    const store = await readStore();
    return operation(store);
  });
}

function nowIso() {
  return new Date().toISOString();
}

function createId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeTitle(title: string) {
  return title.trim().toLowerCase();
}

async function ensureDataFile() {
  try {
    await fs.access(DATA_FILE_PATH);
  } catch {
    await fs.writeFile(DATA_FILE_PATH, JSON.stringify(EMPTY_STORE, null, 2));
  }
}

export async function readStore(): Promise<NoteDataStore> {
  await ensureDataFile();
  const rawStore = await fs.readFile(DATA_FILE_PATH, 'utf8');
  return JSON.parse(rawStore) as NoteDataStore;
}

async function writeStore(store: NoteDataStore) {
  const serialized = JSON.stringify(store, null, 2);
  await fs.writeFile(DATA_FILE_TEMP_PATH, serialized);
  await fs.rename(DATA_FILE_TEMP_PATH, DATA_FILE_PATH);
}

function createPage(title: string, kind: PageRecord['kind'], dailyDate: string | null): PageRecord {
  const timestamp = nowIso();
  return {
    id: createId('page'),
    title,
    normalizedTitle: normalizeTitle(title),
    kind,
    dailyDate,
    rootBlockIds: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function createBlock(pageId: string, parentId: string | null, content = ''): BlockRecord {
  const timestamp = nowIso();
  return {
    id: createId('block'),
    pageId,
    parentId,
    childIds: [],
    content,
    collapsed: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function ensurePageStarterBlock(store: NoteDataStore, page: PageRecord) {
  if (page.rootBlockIds.length > 0) {
    return;
  }

  const block = createBlock(page.id, null);
  store.blocks[block.id] = block;
  page.rootBlockIds.push(block.id);
  page.updatedAt = nowIso();
}

function getPageByIdOrThrow(store: NoteDataStore, pageId: string) {
  const page = store.pages[pageId];
  if (!page) {
    throw new Error(`Page not found: ${pageId}`);
  }

  return page;
}

function getBlockByIdOrThrow(store: NoteDataStore, blockId: string) {
  const block = store.blocks[blockId];
  if (!block) {
    throw new Error(`Block not found: ${blockId}`);
  }

  return block;
}

function findPageByTitle(store: NoteDataStore, title: string) {
  const normalizedTitle = normalizeTitle(title);
  return Object.values(store.pages).find((page) => page.normalizedTitle === normalizedTitle) ?? null;
}

function ensurePageByTitle(store: NoteDataStore, title: string, kind: PageRecord['kind'] = 'page', dailyDate: string | null = null) {
  const trimmedTitle = title.trim();
  if (!trimmedTitle) {
    throw new Error('Page title cannot be empty');
  }

  const existingPage = findPageByTitle(store, trimmedTitle);
  if (existingPage) {
    if (kind === 'daily' && !existingPage.dailyDate) {
      existingPage.kind = 'daily';
      existingPage.dailyDate = dailyDate;
    }
    return existingPage;
  }

  const page = createPage(trimmedTitle, kind, dailyDate);
  store.pages[page.id] = page;
  ensurePageStarterBlock(store, page);
  return page;
}

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function listRecentDailyDates(days: number) {
  const dates: string[] = [];
  const today = new Date();

  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);
    dates.push(formatDate(date));
  }

  return dates;
}

function buildBlockNode(store: NoteDataStore, blockId: string): BlockNode {
  const block = getBlockByIdOrThrow(store, blockId);
  return {
    ...block,
    children: block.childIds.map((childId) => buildBlockNode(store, childId)),
  };
}

function listLinkedReferences(store: NoteDataStore, pageId: string): LinkedReference[] {
  return Object.values(store.linkEdges)
    .filter((edge) => edge.targetType === 'page' && edge.targetPageId === pageId)
    .map((edge) => {
      const sourceBlock = getBlockByIdOrThrow(store, edge.sourceBlockId);
      const sourcePage = getPageByIdOrThrow(store, edge.sourcePageId);
      return {
        sourceBlockId: sourceBlock.id,
        sourcePageId: sourcePage.id,
        sourcePageTitle: sourcePage.title,
        content: sourceBlock.content,
      } satisfies LinkedReference;
    });
}

function listBlockReferencePreviews(store: NoteDataStore) {
  const previews: Record<string, BlockReferencePreview[]> = {};

  for (const edge of Object.values(store.linkEdges)) {
    if (edge.targetType !== 'block' || !edge.targetBlockId) {
      continue;
    }

    const sourceBlock = getBlockByIdOrThrow(store, edge.sourceBlockId);
    const targetBlock = getBlockByIdOrThrow(store, edge.targetBlockId);
    const targetPage = getPageByIdOrThrow(store, targetBlock.pageId);

    if (!previews[sourceBlock.id]) {
      previews[sourceBlock.id] = [];
    }

    previews[sourceBlock.id].push({
      sourceBlockId: sourceBlock.id,
      targetBlockId: targetBlock.id,
      targetPageId: targetPage.id,
      targetPageTitle: targetPage.title,
      content: targetBlock.content,
    });
  }

  return previews;
}

function pageHasMeaningfulContent(blocks: BlockNode[]): boolean {
  return blocks.some((block) => block.content.trim().length > 0 || pageHasMeaningfulContent(block.children));
}

function buildPageView(store: NoteDataStore, pageId: string): PageViewPayload {
  const page = getPageByIdOrThrow(store, pageId);
  ensurePageStarterBlock(store, page);
  return {
    page,
    blocks: page.rootBlockIds.map((blockId) => buildBlockNode(store, blockId)),
    linkedReferences: listLinkedReferences(store, pageId),
    blockReferencePreviews: listBlockReferencePreviews(store),
  };
}

function listSiblings(store: NoteDataStore, block: BlockRecord) {
  if (block.parentId) {
    const parent = getBlockByIdOrThrow(store, block.parentId);
    return parent.childIds;
  }

  const page = getPageByIdOrThrow(store, block.pageId);
  return page.rootBlockIds;
}

function removeFromCurrentParent(store: NoteDataStore, block: BlockRecord) {
  const siblings = listSiblings(store, block);
  const currentIndex = siblings.indexOf(block.id);
  if (currentIndex >= 0) {
    siblings.splice(currentIndex, 1);
  }
}

function touchBlock(block: BlockRecord) {
  block.updatedAt = nowIso();
}

function touchPage(page: PageRecord) {
  page.updatedAt = nowIso();
}

function parsePageLinks(content: string) {
  return [...content.matchAll(/(?:\[\[([^\]]+)\]\]|【【([^】]+)】】)/g)]
    .map((match) => (match[1] ?? match[2] ?? '').trim())
    .filter(Boolean);
}

function parseTagLinks(content: string) {
  return [...content.matchAll(/(^|\s)#([^\s#()[\]]+)/g)].map((match) => match[2].trim()).filter(Boolean);
}

function parseBlockLinks(content: string) {
  return [...content.matchAll(/\(\(([A-Za-z0-9_-]+)\)\)/g)].map((match) => match[1]);
}

function pushEdge(store: NoteDataStore, edge: Omit<LinkEdgeRecord, 'id'>) {
  const id = createId('edge');
  store.linkEdges[id] = {
    id,
    ...edge,
  };
}

function reindexStore(store: NoteDataStore) {
  store.linkEdges = {};

  const pendingPageTitles = new Set<string>();
  for (const block of Object.values(store.blocks)) {
    for (const title of parsePageLinks(block.content)) {
      pendingPageTitles.add(title);
    }
    for (const title of parseTagLinks(block.content)) {
      pendingPageTitles.add(title);
    }
  }

  for (const title of pendingPageTitles) {
    ensurePageByTitle(store, title);
  }

  for (const block of Object.values(store.blocks)) {
    const pageLinks = parsePageLinks(block.content);
    const tagLinks = parseTagLinks(block.content);
    const blockLinks = parseBlockLinks(block.content);

    for (const title of pageLinks) {
      const targetPage = ensurePageByTitle(store, title);
      pushEdge(store, {
        sourceBlockId: block.id,
        sourcePageId: block.pageId,
        targetType: 'page',
        targetPageId: targetPage.id,
        targetBlockId: null,
        displayType: 'page_ref',
        label: title,
      });
    }

    for (const title of tagLinks) {
      const targetPage = ensurePageByTitle(store, title);
      pushEdge(store, {
        sourceBlockId: block.id,
        sourcePageId: block.pageId,
        targetType: 'page',
        targetPageId: targetPage.id,
        targetBlockId: null,
        displayType: 'tag_ref',
        label: title,
      });
    }

    for (const targetBlockId of blockLinks) {
      if (!store.blocks[targetBlockId]) {
        continue;
      }

      pushEdge(store, {
        sourceBlockId: block.id,
        sourcePageId: block.pageId,
        targetType: 'block',
        targetPageId: null,
        targetBlockId,
        displayType: 'block_ref',
        label: targetBlockId,
      });
    }
  }
}

async function persistAndRespond(store: NoteDataStore, pageId: string, focusBlockId: string | null): Promise<RouteOperationResult> {
  reindexStore(store);
  await writeStore(store);
  return {
    page: buildPageView(store, pageId),
    focusBlockId,
  };
}

export async function getTodayPage() {
  return withStore(async (store) => {
    const date = formatDate(new Date());
    const page = ensurePageByTitle(store, date, 'daily', date);
    reindexStore(store);
    await writeStore(store);
    return buildPageView(store, page.id);
  });
}

export async function getJournalsPage(): Promise<JournalsViewPayload> {
  return withStore(async (store) => {
    const [todayDate, ...historyDates] = listRecentDailyDates(14);
    const todayPage = ensurePageByTitle(store, todayDate, 'daily', todayDate);

    reindexStore(store);
    await writeStore(store);

    const historyDays = historyDates
      .map((date) => findPageByTitle(store, date))
      .filter((page): page is PageRecord => page !== null)
      .map((page) => buildPageView(store, page.id))
      .filter((day) => pageHasMeaningfulContent(day.blocks));

    return {
      days: [buildPageView(store, todayPage.id), ...historyDays],
    };
  });
}

export async function getPage(pageId: string) {
  return withStore(async (store) => {
    reindexStore(store);
    await writeStore(store);
    return buildPageView(store, pageId);
  });
}

export async function searchWorkspace(query: string): Promise<SearchPayload> {
  const store = await readStore();
  const normalizedQuery = query.trim().toLowerCase();

  if (!normalizedQuery) {
    const pages: SearchPageResult[] = Object.values(store.pages)
      .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt))
      .slice(0, 8)
      .map((page) => ({
        id: page.id,
        title: page.title,
        kind: page.kind,
        dailyDate: page.dailyDate,
      }));

    return {
      pages,
      blocks: [],
    };
  }

  const pages: SearchPageResult[] = Object.values(store.pages)
    .filter((page) => page.title.toLowerCase().includes(normalizedQuery))
    .slice(0, 8)
    .map((page) => ({
      id: page.id,
      title: page.title,
      kind: page.kind,
      dailyDate: page.dailyDate,
    }));

  const blocks: SearchBlockResult[] = Object.values(store.blocks)
    .filter((block) => block.content.toLowerCase().includes(normalizedQuery))
    .slice(0, 8)
    .map((block) => ({
      id: block.id,
      pageId: block.pageId,
      pageTitle: getPageByIdOrThrow(store, block.pageId).title,
      content: block.content,
    }));

  return { pages, blocks };
}

export async function resolvePageByTitle(title: string) {
  return withStore(async (store) => {
    const page = ensurePageByTitle(store, title);
    reindexStore(store);
    await writeStore(store);
    return buildPageView(store, page.id);
  });
}

export async function createBlockAfter(payload: CreateBlockAfterPayload) {
  return withStore(async (store) => {
    const currentBlock = getBlockByIdOrThrow(store, payload.blockId);
    const siblings = listSiblings(store, currentBlock);
    const currentIndex = siblings.indexOf(currentBlock.id);
    const newBlock = createBlock(currentBlock.pageId, currentBlock.parentId);

    store.blocks[newBlock.id] = newBlock;
    siblings.splice(currentIndex + 1, 0, newBlock.id);
    touchBlock(currentBlock);
    touchPage(getPageByIdOrThrow(store, currentBlock.pageId));

    return persistAndRespond(store, currentBlock.pageId, newBlock.id);
  });
}

export async function updateBlock(blockId: string, payload: UpdateBlockPayload) {
  return withStore(async (store) => {
    const block = getBlockByIdOrThrow(store, blockId);

    if (typeof payload.content === 'string') {
      block.content = payload.content;
    }

    if (typeof payload.collapsed === 'boolean') {
      block.collapsed = payload.collapsed;
    }

    touchBlock(block);
    touchPage(getPageByIdOrThrow(store, block.pageId));
    return persistAndRespond(store, block.pageId, block.id);
  });
}

export async function indentBlock(blockId: string) {
  return withStore(async (store) => {
    const block = getBlockByIdOrThrow(store, blockId);
    const siblings = listSiblings(store, block);
    const currentIndex = siblings.indexOf(block.id);
    const previousSiblingId = siblings[currentIndex - 1];

    if (!previousSiblingId) {
      return persistAndRespond(store, block.pageId, block.id);
    }

    const previousSibling = getBlockByIdOrThrow(store, previousSiblingId);
    siblings.splice(currentIndex, 1);
    previousSibling.childIds.push(block.id);
    block.parentId = previousSibling.id;

    touchBlock(block);
    touchBlock(previousSibling);
    touchPage(getPageByIdOrThrow(store, block.pageId));
    return persistAndRespond(store, block.pageId, block.id);
  });
}

export async function outdentBlock(blockId: string) {
  return withStore(async (store) => {
    const block = getBlockByIdOrThrow(store, blockId);

    if (!block.parentId) {
      return persistAndRespond(store, block.pageId, block.id);
    }

    const parent = getBlockByIdOrThrow(store, block.parentId);
    const parentSiblings = listSiblings(store, parent);
    const parentIndex = parentSiblings.indexOf(parent.id);
    const childIndex = parent.childIds.indexOf(block.id);

    if (childIndex >= 0) {
      parent.childIds.splice(childIndex, 1);
    }

    parentSiblings.splice(parentIndex + 1, 0, block.id);
    block.parentId = parent.parentId;

    touchBlock(block);
    touchBlock(parent);
    touchPage(getPageByIdOrThrow(store, block.pageId));
    return persistAndRespond(store, block.pageId, block.id);
  });
}

function findPreviousVisibleBlockId(store: NoteDataStore, blockId: string): string | null {
  const block = getBlockByIdOrThrow(store, blockId);
  const siblings = listSiblings(store, block);
  const currentIndex = siblings.indexOf(block.id);

  if (currentIndex > 0) {
    let previousId = siblings[currentIndex - 1];
    while (true) {
      const previousBlock = getBlockByIdOrThrow(store, previousId);
      if (previousBlock.childIds.length === 0 || previousBlock.collapsed) {
        return previousId;
      }
      previousId = previousBlock.childIds[previousBlock.childIds.length - 1];
    }
  }

  return block.parentId;
}

export async function deleteEmptyBlock(blockId: string) {
  return withStore(async (store) => {
    const block = getBlockByIdOrThrow(store, blockId);
    const page = getPageByIdOrThrow(store, block.pageId);

    if (block.content.trim() || block.childIds.length > 0) {
      return persistAndRespond(store, block.pageId, block.id);
    }

    const fallbackFocusId = findPreviousVisibleBlockId(store, block.id);
    removeFromCurrentParent(store, block);
    delete store.blocks[block.id];

    if (page.rootBlockIds.length === 0) {
      ensurePageStarterBlock(store, page);
    }

    touchPage(page);
    return persistAndRespond(store, block.pageId, fallbackFocusId ?? page.rootBlockIds[0] ?? null);
  });
}

export async function toggleBlockCollapse(blockId: string) {
  return withStore(async (store) => {
    const block = getBlockByIdOrThrow(store, blockId);
    block.collapsed = !block.collapsed;
    touchBlock(block);
    touchPage(getPageByIdOrThrow(store, block.pageId));
    return persistAndRespond(store, block.pageId, block.id);
  });
}
