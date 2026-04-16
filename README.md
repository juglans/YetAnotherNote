# YetAnotherNote

[中文版说明](README.zh-CN.md)

YetAnotherNote is a minimal block-first note-taking prototype inspired by Logseq-style workflows. It combines a Vue 3 + Vite frontend with a small Node HTTP API and stores note data as local Markdown files under `data/pages/` and `data/journals/`.

## Features

- Block-based editor with nested outline structure
- Enter, Tab, Shift+Tab, and Backspace flows for block editing
- Collapse and expand for parent blocks
- Daily notes with automatic creation of today's page
- Journals view that keeps today's note at the top
- `[[page]]` page links and `#tag` shorthand mapped to the same page model
- `((block))` block references with preview cards
- Linked references panel for inbound page links
- Minimal shell with toggleable sidebar and light/dark/system theme support

## Tech Stack

- Vue 3
- Vite
- TypeScript
- Pinia
- Vue Router
- Node.js HTTP server

## Requirements

- Node.js 20+
- npm

## Getting Started

Install dependencies:

```bash
npm install
```

Start the frontend and API together:

```bash
npm run dev
```

Default local endpoints:

- Web: `http://localhost:5173`
- API: `http://localhost:4173`

If port `5173` is already in use, Vite may choose another port automatically.

## Available Scripts

- `npm run dev` - start frontend and API in watch mode
- `npm run dev:web` - start the Vite frontend only
- `npm run dev:api` - start the Node API only
- `npm run build` - run type checking and create a production build
- `npm run preview` - preview the built frontend
- `npm run typecheck` - run `vue-tsc` without building

## Project Structure

```text
src/                 Vue app, views, components, stores, and styles
server/              Node HTTP API and Markdown persistence logic
shared/              Shared TypeScript types used by frontend and backend
data/pages/          Markdown files for normal pages (gitignored)
data/journals/       Markdown files for daily notes (gitignored)
data/store.json      Legacy JSON source used only for one-time migration
openspec/            Product/spec artifacts and archived changes
```

## Notes

- App data is persisted as Markdown files under `data/pages/` and `data/journals/`.
- On first startup after this migration, the server imports legacy `data/store.json` content into Markdown files when the Markdown directories are still empty.
- If a migration target file already exists, the imported copy is written under `data/migration-conflicts/` instead of overwriting the existing Markdown note.
- `#tag` and `[[tag]]` intentionally resolve to the same page model.
- This is currently a prototype-oriented codebase; there is no database, auth, or conflict resolution layer yet.

## Build

Create a production build with:

```bash
npm run build
```
