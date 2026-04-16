## 1. Markdown 存储模型

- [x] 1.1 定义页面文件与日记文件的目录布局、文件命名规则和 block 元数据写法
- [x] 1.2 实现 Markdown 页面解析逻辑，将列表结构恢复为运行时 page/block 树
- [x] 1.3 实现 Markdown 页面序列化逻辑，将运行时 page/block 树稳定写回 Markdown 文件

## 2. 服务端存储迁移

- [x] 2.1 将 `server/store.ts` 的读取入口改为基于 Markdown 文件扫描和索引构建
- [x] 2.2 将页面、block、折叠状态和引用相关写操作改为落盘到对应 Markdown 文件
- [x] 2.3 保持现有 API 返回结构稳定，并验证 Journals、页面加载、搜索和 linked references 继续可用

## 3. 迁移与兼容验证

- [x] 3.1 实现从 `data/store.json` 到 Markdown 文件的安全迁移逻辑，避免覆盖已有 Markdown 文件
- [x] 3.2 为普通页面、Daily Notes、`[[page]]`、`#tag`、`((block))` 和折叠状态补充迁移后验证
- [x] 3.3 更新项目文档，说明新的 Markdown 存储结构、迁移行为和本地数据目录约定
