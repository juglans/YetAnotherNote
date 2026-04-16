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
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');
const LEGACY_DATA_FILE_PATH = path.join(DATA_DIR, 'store.json');
const PAGES_DIR = path.join(DATA_DIR, 'pages');
const JOURNALS_DIR = path.join(DATA_DIR, 'journals');
const MIGRATION_CONFLICTS_DIR = path.join(DATA_DIR, 'migration-conflicts');
const BLOCK_META_REGEX = /\s*<!--\s*yan-block\s+(\{.*\})\s*-->\s*$/;

const EMPTY_STORE: NoteDataStore = {
  pages: {},
  blocks: {},
  linkEdges: {},
};

type RouteOperationResult = BlockOperationResponse;
type MarkdownPageMeta = Pick<PageRecord, 'id' | 'title' | 'kind' | 'dailyDate' | 'createdAt' | 'updatedAt'>;
type MarkdownBlockMeta = Pick<BlockRecord, 'id' | 'collapsed' | 'createdAt' | 'updatedAt'>;
type PageWritePlan = {
  page: PageRecord;
  filePath: string;
  content: string;
};
type ParsedFrontmatter = {
  meta: Partial<MarkdownPageMeta>;
  body: string;
};
type ParsedBlockTree = {
  records: Record<string, BlockRecord>;
  rootBlockIds: string[];
};
type WriteStoreOptions = {
  preserveConflicts?: boolean;
};

let storeOperationQueue: Promise<void> = Promise.resolve();

function cloneEmptyStore(): NoteDataStore {
  return {
    pages: {},
    blocks: {},
    linkEdges: {},
  };
}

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

function createStableId(prefix: string, input: string) {
  return `${prefix}_${createHash('sha1').update(input).digest('hex').slice(0, 8)}`;
}

function normalizeTitle(title: string) {
  return title.trim().toLowerCase();
}

function slugifyTitle(title: string) {
  return title
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '') || 'untitled';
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

function encodeFrontmatterValue(value: string | boolean | null) {
  return JSON.stringify(value);
}

function serializePageFrontmatter(page: PageRecord) {
  return [
    '---',
    `id: ${encodeFrontmatterValue(page.id)}`,
    `title: ${encodeFrontmatterValue(page.title)}`,
    `kind: ${encodeFrontmatterValue(page.kind)}`,
    `dailyDate: ${encodeFrontmatterValue(page.dailyDate)}`,
    `createdAt: ${encodeFrontmatterValue(page.createdAt)}`,
    `updatedAt: ${encodeFrontmatterValue(page.updatedAt)}`,
    '---',
  ].join('\n');
}

function parseFrontmatterValue(rawValue: string) {
  try {
    return JSON.parse(rawValue) as string | boolean | null;
  } catch {
    return rawValue;
  }
}

function parsePageFrontmatter(rawContent: string): ParsedFrontmatter {
  const normalizedContent = rawContent.replace(/\r\n/g, '\n');
  if (!normalizedContent.startsWith('---\n')) {
    return {
      meta: {},
      body: normalizedContent,
    };
  }

  const frontmatterEndIndex = normalizedContent.indexOf('\n---\n', 4);
  if (frontmatterEndIndex < 0) {
    return {
      meta: {},
      body: normalizedContent,
    };
  }

  const frontmatterBlock = normalizedContent.slice(4, frontmatterEndIndex);
  const meta: Partial<MarkdownPageMeta> = {};

  for (const line of frontmatterBlock.split('\n')) {
    const match = line.match(/^([A-Za-z][A-Za-z0-9]*):\s*(.+)$/);
    if (!match) {
      continue;
    }

    const [, key, rawValue] = match;
    (meta as Record<string, string | boolean | null>)[key] = parseFrontmatterValue(rawValue);
  }

  return {
    meta,
    body: normalizedContent.slice(frontmatterEndIndex + 5),
  };
}

function serializeBlockMeta(block: BlockRecord) {
  return `<!-- yan-block ${JSON.stringify({
    id: block.id,
    collapsed: block.collapsed,
    createdAt: block.createdAt,
    updatedAt: block.updatedAt,
  } satisfies MarkdownBlockMeta)} -->`;
}

function escapeContinuationLine(line: string) {
  if (line.startsWith('- ') || line.startsWith('\\')) {
    return `\\${line}`;
  }

  return line;
}

function unescapeContinuationLine(line: string) {
  if (line.startsWith('\\- ') || line.startsWith('\\\\')) {
    return line.slice(1);
  }

  return line;
}

function extractBlockMeta(rawLine: string) {
  const match = rawLine.match(BLOCK_META_REGEX);
  if (!match) {
    return {
      content: rawLine,
      meta: null as MarkdownBlockMeta | null,
    };
  }

  const rawMeta = match[1];
  let meta: MarkdownBlockMeta | null = null;
  try {
    meta = JSON.parse(rawMeta) as MarkdownBlockMeta;
  } catch {
    meta = null;
  }

  return {
    content: rawLine.slice(0, rawLine.length - match[0].length).replace(/\s+$/, ''),
    meta,
  };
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
    return false;
  }

  const block = createBlock(page.id, null);
  store.blocks[block.id] = block;
  page.rootBlockIds.push(block.id);
  page.updatedAt = nowIso();
  return true;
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
    if (kind === 'daily' && (!existingPage.dailyDate || existingPage.kind !== 'daily')) {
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
  const pageCountBefore = Object.keys(store.pages).length;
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

  return Object.keys(store.pages).length !== pageCountBefore;
}

function serializeBlockLines(store: NoteDataStore, blockId: string, indent: number): string[] {
  const block = getBlockByIdOrThrow(store, blockId);
  const indentPrefix = ' '.repeat(indent);
  const continuationPrefix = ' '.repeat(indent + 2);
  const contentLines = block.content.split('\n');
  const firstLine = contentLines[0] ?? '';
  const lines = [`${indentPrefix}- ${firstLine}${firstLine ? ' ' : ''}${serializeBlockMeta(block)}`];

  for (const continuationLine of contentLines.slice(1)) {
    lines.push(`${continuationPrefix}${escapeContinuationLine(continuationLine)}`);
  }

  for (const childId of block.childIds) {
    lines.push(...serializeBlockLines(store, childId, indent + 2));
  }

  return lines;
}

function serializePageToMarkdown(store: NoteDataStore, page: PageRecord) {
  ensurePageStarterBlock(store, page);
  const lines = [serializePageFrontmatter(page), ''];

  for (const rootBlockId of page.rootBlockIds) {
    lines.push(...serializeBlockLines(store, rootBlockId, 0));
  }

  return `${lines.join('\n').replace(/\n+$/u, '')}\n`;
}

function parseBlockTreeFromMarkdown(body: string, page: PageRecord, filePath: string): ParsedBlockTree {
  const normalizedBody = body.replace(/\r\n/g, '\n');
  const lines = normalizedBody.split('\n');
  const records: Record<string, BlockRecord> = {};
  const rootBlockIds: string[] = [];
  const stack: Array<{ indent: number; blockId: string }> = [];
  let currentBlockId: string | null = null;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const rawLine = lines[lineIndex];
    const blockMatch = rawLine.match(/^(\s*)-\s(.*)$/);

    if (blockMatch) {
      const indent = blockMatch[1].length;
      const { content, meta } = extractBlockMeta(blockMatch[2]);
      while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
        stack.pop();
      }

      const parentId = stack.length > 0 ? stack[stack.length - 1].blockId : null;
      const fallbackId = createStableId('block', `${path.relative(DATA_DIR, filePath)}:${lineIndex}`);
      const blockId = meta?.id && !records[meta.id] ? meta.id : fallbackId;
      const block: BlockRecord = {
        id: blockId,
        pageId: page.id,
        parentId,
        childIds: [],
        content,
        collapsed: meta?.collapsed ?? false,
        createdAt: meta?.createdAt ?? page.createdAt,
        updatedAt: meta?.updatedAt ?? page.updatedAt,
      };

      records[blockId] = block;
      if (parentId) {
        records[parentId].childIds.push(blockId);
      } else {
        rootBlockIds.push(blockId);
      }

      stack.push({ indent, blockId });
      currentBlockId = blockId;
      continue;
    }

    if (!currentBlockId || stack.length === 0) {
      continue;
    }

    const currentFrame = stack[stack.length - 1];
    if (rawLine.trim() === '') {
      if (rawLine.length >= currentFrame.indent + 2) {
        records[currentBlockId].content += '\n';
      }
      continue;
    }

    if (rawLine.length < currentFrame.indent + 2) {
      continue;
    }

    const continuationLine = rawLine.startsWith(' '.repeat(currentFrame.indent + 2))
      ? rawLine.slice(currentFrame.indent + 2)
      : rawLine.trimStart();
    const normalizedLine = unescapeContinuationLine(continuationLine);
    records[currentBlockId].content = records[currentBlockId].content
      ? `${records[currentBlockId].content}\n${normalizedLine}`
      : normalizedLine;
  }

  return {
    records,
    rootBlockIds,
  };
}

function parseMarkdownPageFile(filePath: string, rawContent: string) {
  const { meta, body } = parsePageFrontmatter(rawContent);
  const isDailyFile = path.dirname(filePath) === JOURNALS_DIR;
  const baseName = path.basename(filePath, '.md');
  const pageTitle = typeof meta.title === 'string' && meta.title.trim()
    ? meta.title.trim()
    : baseName;
  const kind: PageRecord['kind'] = meta.kind === 'daily' || isDailyFile ? 'daily' : 'page';
  const dailyDate = typeof meta.dailyDate === 'string'
    ? meta.dailyDate
    : kind === 'daily'
      ? baseName
      : null;
  const createdAt = typeof meta.createdAt === 'string' ? meta.createdAt : nowIso();
  const updatedAt = typeof meta.updatedAt === 'string' ? meta.updatedAt : createdAt;
  const pageId = typeof meta.id === 'string' && meta.id ? meta.id : createStableId('page', path.relative(DATA_DIR, filePath));
  const page: PageRecord = {
    id: pageId,
    title: pageTitle,
    normalizedTitle: normalizeTitle(pageTitle),
    kind,
    dailyDate,
    rootBlockIds: [],
    createdAt,
    updatedAt,
  };
  const parsedTree = parseBlockTreeFromMarkdown(body, page, filePath);
  page.rootBlockIds = parsedTree.rootBlockIds;

  return {
    page,
    blocks: parsedTree.records,
  };
}

async function fileExists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function ensureMarkdownStorageDirs() {
  await fs.mkdir(PAGES_DIR, { recursive: true });
  await fs.mkdir(JOURNALS_DIR, { recursive: true });
  await fs.mkdir(MIGRATION_CONFLICTS_DIR, { recursive: true });
}

async function listMarkdownFiles(directoryPath: string) {
  try {
    const entries = await fs.readdir(directoryPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .map((entry) => path.join(directoryPath, entry.name))
      .sort((first, second) => first.localeCompare(second));
  } catch {
    return [] as string[];
  }
}

async function listAllMarkdownFiles() {
  const [pageFiles, journalFiles] = await Promise.all([listMarkdownFiles(PAGES_DIR), listMarkdownFiles(JOURNALS_DIR)]);
  return [...pageFiles, ...journalFiles];
}

function buildPageWritePlans(store: NoteDataStore): PageWritePlan[] {
  const pages = Object.values(store.pages).sort((first, second) => first.title.localeCompare(second.title));
  const pageSlugCounts = new Map<string, number>();

  for (const page of pages) {
    if (page.kind === 'daily') {
      continue;
    }

    const baseSlug = slugifyTitle(page.title);
    pageSlugCounts.set(baseSlug, (pageSlugCounts.get(baseSlug) ?? 0) + 1);
  }

  return pages.map((page) => {
    let filePath: string;
    if (page.kind === 'daily') {
      const dailyFileName = page.dailyDate ?? formatDate(new Date(page.createdAt));
      filePath = path.join(JOURNALS_DIR, `${dailyFileName}.md`);
    } else {
      const baseSlug = slugifyTitle(page.title);
      const hasCollision = (pageSlugCounts.get(baseSlug) ?? 0) > 1;
      const fileName = hasCollision ? `${baseSlug}--${page.id}.md` : `${baseSlug}.md`;
      filePath = path.join(PAGES_DIR, fileName);
    }

    return {
      page,
      filePath,
      content: serializePageToMarkdown(store, page),
    };
  });
}

async function getMigrationConflictPath(targetFilePath: string) {
  const relativePath = path.relative(DATA_DIR, targetFilePath);
  const parsedPath = path.parse(relativePath);
  let nextPath = path.join(MIGRATION_CONFLICTS_DIR, parsedPath.dir, `${parsedPath.name}.md`);
  let suffix = 1;

  while (await fileExists(nextPath)) {
    nextPath = path.join(MIGRATION_CONFLICTS_DIR, parsedPath.dir, `${parsedPath.name}-${suffix}.md`);
    suffix += 1;
  }

  return nextPath;
}

async function writePageFile(filePath: string, content: string) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempFilePath = `${filePath}.tmp`;
  await fs.writeFile(tempFilePath, content, 'utf8');
  await fs.rename(tempFilePath, filePath);
}

async function writeStore(store: NoteDataStore, options: WriteStoreOptions = {}) {
  await ensureMarkdownStorageDirs();
  for (const page of Object.values(store.pages)) {
    ensurePageStarterBlock(store, page);
  }

  const pageWritePlans = buildPageWritePlans(store);
  for (const pageWritePlan of pageWritePlans) {
    const targetFilePath = options.preserveConflicts && await fileExists(pageWritePlan.filePath)
      ? await getMigrationConflictPath(pageWritePlan.filePath)
      : pageWritePlan.filePath;
    await writePageFile(targetFilePath, pageWritePlan.content);
  }
}

async function migrateLegacyJsonStore() {
  if (!await fileExists(LEGACY_DATA_FILE_PATH)) {
    return;
  }

  const rawLegacyStore = await fs.readFile(LEGACY_DATA_FILE_PATH, 'utf8');
  const legacyStore = JSON.parse(rawLegacyStore) as NoteDataStore;
  reindexStore(legacyStore);
  await writeStore(legacyStore, { preserveConflicts: true });
}

async function ensureMarkdownStorageReady() {
  await ensureMarkdownStorageDirs();
  const markdownFiles = await listAllMarkdownFiles();
  if (markdownFiles.length === 0) {
    await migrateLegacyJsonStore();
  }
}

async function loadMarkdownStore(): Promise<NoteDataStore> {
  const store = cloneEmptyStore();
  const markdownFiles = await listAllMarkdownFiles();

  for (const filePath of markdownFiles) {
    const rawContent = await fs.readFile(filePath, 'utf8');
    const { page, blocks } = parseMarkdownPageFile(filePath, rawContent);
    store.pages[page.id] = page;
    Object.assign(store.blocks, blocks);
  }

  return store;
}

export async function readStore(): Promise<NoteDataStore> {
  await ensureMarkdownStorageReady();
  const store = await loadMarkdownStore();
  let mutated = false;

  for (const page of Object.values(store.pages)) {
    if (ensurePageStarterBlock(store, page)) {
      mutated = true;
    }
  }

  if (reindexStore(store)) {
    mutated = true;
  }

  if (mutated) {
    await writeStore(store);
  }

  return store;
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
    const existingPage = findPageByTitle(store, date);
    const page = ensurePageByTitle(store, date, 'daily', date);
    const shouldPersist = !existingPage || existingPage.kind !== 'daily' || existingPage.dailyDate !== date || reindexStore(store);
    if (shouldPersist) {
      await writeStore(store);
    }
    return buildPageView(store, page.id);
  });
}

export async function getJournalsPage(): Promise<JournalsViewPayload> {
  return withStore(async (store) => {
    const [todayDate, ...historyDates] = listRecentDailyDates(14);
    const existingTodayPage = findPageByTitle(store, todayDate);
    const todayPage = ensurePageByTitle(store, todayDate, 'daily', todayDate);
    const shouldPersist = !existingTodayPage || existingTodayPage.kind !== 'daily' || existingTodayPage.dailyDate !== todayDate || reindexStore(store);

    if (shouldPersist) {
      await writeStore(store);
    }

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
    if (reindexStore(store)) {
      await writeStore(store);
    }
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
    const existingPage = findPageByTitle(store, title);
    const page = ensurePageByTitle(store, title);
    if (!existingPage || reindexStore(store)) {
      await writeStore(store);
    }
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
