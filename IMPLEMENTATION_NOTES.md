# YetAnotherNote Implementation Notes

This repository now contains a minimal online note app prototype built around a block-first model.

## Current stack

- Vue 3 + Vite frontend
- Pinia for lightweight app state
- Vue Router for `Today` and page routes
- A small Node HTTP API backed by `data/store.json`

## Implemented behavior

- Daily Notes auto-create the current date page through `GET /api/today`
- Pages load through `GET /api/pages/:pageId`
- Blocks support create-after, update, indent, outdent, delete-empty, and collapse toggle operations
- `[[page]]` creates page link edges and shows linked references on the target page
- `#tag` is parsed as a page link shorthand and aggregates into the same page context as `[[tag]]`
- `((block))` creates block reference edges and shows a reference preview under the referencing block
- The shell keeps a minimalist layout with toggleable sidebar and topbar state

## Known limitations

- Data persistence currently uses a local JSON file and is intended only for early prototyping
- The save queue is page-level in the view layer, but there is no offline retry or version conflict handling yet
- Block references render as preview cards, not full transclusion or inline rich embeds
- Search is substring-based over in-memory store contents, not a dedicated index
- UI behavior was validated through API/build checks in this session; browser-level interaction should still be manually smoke-tested

## Suggested next steps

- Add browser smoke tests for sidebar/topbar toggles and editor keyboard flows
- Replace JSON-file storage with a real database-backed API
- Add richer block focus/navigation behavior for block references
- Introduce stronger query/search indexing once the data model stabilizes
