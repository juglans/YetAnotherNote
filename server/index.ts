import http from 'node:http';
import { URL } from 'node:url';

import {
  createBlockAfter,
  deleteEmptyBlock,
  getJournalsPage,
  getPage,
  getTodayPage,
  indentBlock,
  outdentBlock,
  resolvePageByTitle,
  searchWorkspace,
  toggleBlockCollapse,
  updateBlock,
} from './store';

const PORT = Number(process.env.PORT ?? 4173);

async function readJsonBody<T>(request: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  const rawBody = Buffer.concat(chunks).toString('utf8');
  return rawBody ? (JSON.parse(rawBody) as T) : ({} as T);
}

function sendJson(response: http.ServerResponse, statusCode: number, payload: unknown) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  response.end(JSON.stringify(payload));
}

function sendNotFound(response: http.ServerResponse) {
  sendJson(response, 404, { error: 'Not found' });
}

async function routeRequest(request: http.IncomingMessage, response: http.ServerResponse) {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
  const method = request.method ?? 'GET';

  if (method === 'OPTIONS') {
    sendJson(response, 204, null);
    return;
  }

  if (method === 'GET' && url.pathname === '/api/today') {
    sendJson(response, 200, await getTodayPage());
    return;
  }

  if (method === 'GET' && url.pathname === '/api/journals') {
    sendJson(response, 200, await getJournalsPage());
    return;
  }

  if (method === 'GET' && url.pathname.startsWith('/api/pages/')) {
    const pageId = url.pathname.split('/').at(-1);
    if (!pageId) {
      sendNotFound(response);
      return;
    }
    sendJson(response, 200, await getPage(pageId));
    return;
  }

  if (method === 'GET' && url.pathname === '/api/search') {
    sendJson(response, 200, await searchWorkspace(url.searchParams.get('q') ?? ''));
    return;
  }

  if (method === 'POST' && url.pathname === '/api/pages/resolve') {
    const body = await readJsonBody<{ title: string }>(request);
    sendJson(response, 200, await resolvePageByTitle(body.title));
    return;
  }

  if (method === 'POST' && url.pathname === '/api/blocks/after') {
    const body = await readJsonBody<{ blockId: string }>(request);
    sendJson(response, 200, await createBlockAfter(body));
    return;
  }

  if (method === 'PATCH' && url.pathname.startsWith('/api/blocks/')) {
    const blockId = url.pathname.split('/').at(-1);
    if (!blockId) {
      sendNotFound(response);
      return;
    }
    const body = await readJsonBody<{ content?: string; collapsed?: boolean }>(request);
    sendJson(response, 200, await updateBlock(blockId, body));
    return;
  }

  if (method === 'POST' && url.pathname.match(/^\/api\/blocks\/[^/]+\/indent$/)) {
    const blockId = url.pathname.split('/').at(-2);
    if (!blockId) {
      sendNotFound(response);
      return;
    }
    sendJson(response, 200, await indentBlock(blockId));
    return;
  }

  if (method === 'POST' && url.pathname.match(/^\/api\/blocks\/[^/]+\/outdent$/)) {
    const blockId = url.pathname.split('/').at(-2);
    if (!blockId) {
      sendNotFound(response);
      return;
    }
    sendJson(response, 200, await outdentBlock(blockId));
    return;
  }

  if (method === 'POST' && url.pathname.match(/^\/api\/blocks\/[^/]+\/toggle-collapse$/)) {
    const blockId = url.pathname.split('/').at(-2);
    if (!blockId) {
      sendNotFound(response);
      return;
    }
    sendJson(response, 200, await toggleBlockCollapse(blockId));
    return;
  }

  if (method === 'DELETE' && url.pathname.startsWith('/api/blocks/')) {
    const blockId = url.pathname.split('/').at(-1);
    if (!blockId) {
      sendNotFound(response);
      return;
    }
    sendJson(response, 200, await deleteEmptyBlock(blockId));
    return;
  }

  sendNotFound(response);
}

const server = http.createServer((request, response) => {
  routeRequest(request, response).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown error';
    sendJson(response, 500, { error: message });
  });
});

server.listen(PORT, () => {
  console.log(`YetAnotherNote API listening on http://localhost:${PORT}`);
});
