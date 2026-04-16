## 为什么

当前应用把所有页面、block 和链接索引集中存储在 `data/store.json` 中，虽然便于原型验证，但不利于用户直接查看、备份、同步或用其他 Markdown 工具编辑笔记内容。改用接近 Logseq 的 Markdown 文件存储方式，可以让每个页面/日记成为可读、可迁移的标准文本文件，同时保留现有 block-first 编辑体验。

## 变更内容

- **BREAKING**: 将本地持久化主存储从单一 JSON 文件迁移为 Markdown 文件目录，不再把 `data/store.json` 作为运行时权威数据源。
- 使用类似 Logseq 的文件组织方式保存页面和日记，例如普通页面保存为 Markdown 页面文件，Daily Notes 保存为按日期命名的 Markdown 文件。
- 使用 Markdown 列表缩进表达 block 层级，保留 `[[page]]`、`#tag`、`((block))` 等文本语法。
- 在读写 Markdown 时维护 block 的稳定标识、折叠状态和必要元数据，确保现有编辑、缩进、折叠、引用预览和 Journals 行为继续可用。
- 提供从现有 JSON 数据到 Markdown 文件的迁移路径；迁移后应用优先读取 Markdown 文件。

## 功能 (Capabilities)

### 新增功能
- `markdown-persistence`: 定义基于 Markdown 文件的本地持久化、文件组织、block 序列化、元数据保存和 JSON 迁移行为。

### 修改功能
- `outline-editor`: 将“本地持久化稳定性”从 JSON 文件稳定性调整为 Markdown 文件稳定性，同时保持 block-first 编辑语义。
- `daily-notes`: 将 Daily Notes 的保存位置调整为 Markdown 日记文件，并保持日期页面自动创建与独立展示行为。
- `knowledge-linking`: 要求页面链接、标签和块引用从 Markdown 内容中解析，并在 Markdown 存储模式下继续生成 linked references 与块引用预览。

## 影响

- `server/store.ts` 的存储读写、索引重建、页面/block 操作需要从 JSON store 改为 Markdown 文件读写与解析。
- `shared/types.ts` 的运行时数据结构可继续服务 API，但其来源将改为 Markdown 解析结果。
- 需要新增或改造本地数据目录结构，例如 `data/pages/`、`data/journals/` 或等价布局。
- 需要实现从旧 `data/store.json` 到 Markdown 文件的迁移逻辑，并避免迁移时覆盖已有 Markdown 文件。
- 前端 API 合约应尽量保持稳定，避免 UI 层大规模改动。
