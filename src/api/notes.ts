import type {
  BlockOperationResponse,
  JournalsViewPayload,
  PageViewPayload,
  SearchPayload,
  UpdateBlockPayload,
} from '@shared/types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4173';

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || `Request failed: ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export function getJournalsPage() {
  return requestJson<JournalsViewPayload>('/api/journals');
}

export function getPage(pageId: string) {
  return requestJson<PageViewPayload>(`/api/pages/${pageId}`);
}

export function resolvePageByTitle(title: string) {
  return requestJson<PageViewPayload>('/api/pages/resolve', {
    method: 'POST',
    body: JSON.stringify({ title }),
  });
}

export function createBlockAfter(blockId: string) {
  return requestJson<BlockOperationResponse>('/api/blocks/after', {
    method: 'POST',
    body: JSON.stringify({ blockId }),
  });
}

export function updateBlock(blockId: string, payload: UpdateBlockPayload) {
  return requestJson<BlockOperationResponse>(`/api/blocks/${blockId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteEmptyBlock(blockId: string) {
  return requestJson<BlockOperationResponse>(`/api/blocks/${blockId}`, {
    method: 'DELETE',
  });
}

export function indentBlock(blockId: string) {
  return requestJson<BlockOperationResponse>(`/api/blocks/${blockId}/indent`, {
    method: 'POST',
  });
}

export function outdentBlock(blockId: string) {
  return requestJson<BlockOperationResponse>(`/api/blocks/${blockId}/outdent`, {
    method: 'POST',
  });
}

export function toggleBlockCollapse(blockId: string) {
  return requestJson<BlockOperationResponse>(`/api/blocks/${blockId}/toggle-collapse`, {
    method: 'POST',
  });
}

export function searchWorkspace(query: string) {
  return requestJson<SearchPayload>(`/api/search?q=${encodeURIComponent(query)}`);
}
