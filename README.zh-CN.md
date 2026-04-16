# YetAnotherNote

[English README](README.md)

YetAnotherNote 是一个受 Logseq 工作流启发的极简 block-first 笔记原型。它由 Vue 3 + Vite 前端和一个小型 Node HTTP API 组成，笔记数据以本地 Markdown 文件形式保存在 `data/pages/` 和 `data/journals/` 下。

## 功能特性

- 基于 block 的编辑器，支持嵌套大纲结构
- 支持 Enter、Tab、Shift+Tab、Backspace 等 block 编辑流程
- 支持父节点折叠与展开
- Daily Notes 自动创建当天页面
- Journals 视图会把当天笔记固定显示在最前面
- 支持 `[[page]]` 页面链接，以及映射到同一页面模型的 `#tag` 简写
- 支持 `((block))` 块引用及其预览卡片
- 支持页面反向链接面板
- 极简界面，支持侧边栏显示/隐藏和浅色/深色/跟随系统主题

## 技术栈

- Vue 3
- Vite
- TypeScript
- Pinia
- Vue Router
- Node.js HTTP 服务

## 环境要求

- Node.js 20+
- npm

## 快速开始

安装依赖：

```bash
npm install
```

同时启动前端和 API：

```bash
npm run dev
```

默认本地地址：

- Web：`http://localhost:5173`
- API：`http://localhost:4173`

如果 `5173` 端口已被占用，Vite 可能会自动切换到其他端口。

## 可用脚本

- `npm run dev` - 以 watch 模式同时启动前端和 API
- `npm run dev:web` - 仅启动 Vite 前端
- `npm run dev:api` - 仅启动 Node API
- `npm run build` - 执行类型检查并构建生产包
- `npm run preview` - 预览构建后的前端产物
- `npm run typecheck` - 仅执行 `vue-tsc` 类型检查

## 项目结构

```text
src/                 Vue 应用、视图、组件、状态和样式
server/              Node HTTP API 与 Markdown 持久化逻辑
shared/              前后端共用的 TypeScript 类型
data/pages/          普通页面的 Markdown 文件（已加入 .gitignore）
data/journals/       Daily Notes 的 Markdown 文件（已加入 .gitignore）
data/store.json      仅用于一次性迁移的旧 JSON 数据源
openspec/            产品规格与变更归档
```

## 说明

- 应用数据以 Markdown 文件形式持久化在 `data/pages/` 和 `data/journals/` 下。
- 完成这次迁移后的首次启动时，如果 Markdown 目录仍为空，服务端会把旧 `data/store.json` 的内容导入为 Markdown 文件。
- 如果迁移目标文件已存在，导入副本会写入 `data/migration-conflicts/`，而不是覆盖现有 Markdown 笔记。
- `#tag` 与 `[[tag]]` 有意解析到同一个页面模型。
- 当前代码库以原型验证为主，暂时没有数据库、认证或冲突处理机制。

## 构建

执行下面的命令生成生产构建：

```bash
npm run build
```
