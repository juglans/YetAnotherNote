export type PageKind = 'page' | 'daily';

export type PageRecord = {
  id: string;
  title: string;
  normalizedTitle: string;
  kind: PageKind;
  dailyDate: string | null;
  rootBlockIds: string[];
  createdAt: string;
  updatedAt: string;
};

export type BlockRecord = {
  id: string;
  pageId: string;
  parentId: string | null;
  childIds: string[];
  content: string;
  collapsed: boolean;
  createdAt: string;
  updatedAt: string;
};

export type LinkTargetType = 'page' | 'block';
export type LinkDisplayType = 'page_ref' | 'tag_ref' | 'block_ref';

export type LinkEdgeRecord = {
  id: string;
  sourceBlockId: string;
  sourcePageId: string;
  targetType: LinkTargetType;
  targetPageId: string | null;
  targetBlockId: string | null;
  displayType: LinkDisplayType;
  label: string;
};

export type NoteDataStore = {
  pages: Record<string, PageRecord>;
  blocks: Record<string, BlockRecord>;
  linkEdges: Record<string, LinkEdgeRecord>;
};

export type BlockNode = BlockRecord & {
  children: BlockNode[];
};

export type LinkedReference = {
  sourceBlockId: string;
  sourcePageId: string;
  sourcePageTitle: string;
  content: string;
};

export type BlockReferencePreview = {
  sourceBlockId: string;
  targetBlockId: string;
  targetPageId: string;
  targetPageTitle: string;
  content: string;
};

export type PageViewPayload = {
  page: PageRecord;
  blocks: BlockNode[];
  linkedReferences: LinkedReference[];
  blockReferencePreviews: Record<string, BlockReferencePreview[]>;
};

export type JournalsViewPayload = {
  days: PageViewPayload[];
};

export type SearchPageResult = {
  id: string;
  title: string;
  kind: PageKind;
  dailyDate: string | null;
};

export type SearchBlockResult = {
  id: string;
  pageId: string;
  pageTitle: string;
  content: string;
};

export type SearchPayload = {
  pages: SearchPageResult[];
  blocks: SearchBlockResult[];
};

export type CreateBlockAfterPayload = {
  blockId: string;
};

export type UpdateBlockPayload = {
  content?: string;
  collapsed?: boolean;
};

export type BlockOperationResponse = {
  page: PageViewPayload;
  focusBlockId: string | null;
};
