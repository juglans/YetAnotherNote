## 1. Journal 数据调整

- [x] 1.1 调整 `server/store.ts` 的 `getJournalsPage()`，仅确保当天 daily note 存在，并保持其始终位于返回列表首位
- [x] 1.2 保持历史 journal 条目只返回有有效内容的页面，避免为非当天日期批量创建或展示空白页

## 2. 页面布局调整

- [x] 2.1 调整壳层或 journal 页面相关样式，去掉顶部多余留白，让顶栏贴顶显示
- [x] 2.2 验证 journal 页面标题和列表首屏布局，确保没有引入其他页面明显回归

## 3. 大纲节点交互优化

- [x] 3.1 调整 `src/components/BlockNode.vue`，让所有节点统一使用点状主标识，并为父节点补充展开/折叠状态类
- [x] 3.2 调整 `src/style.css`，让有子节点的项仅在 hover 时于点左侧显示状态指示标识，并区分展开与折叠状态
- [x] 3.3 验证 journal 页面和普通 page 页面中的块树交互，确保没有出现 hover 抖动或折叠回归

## 4. 导航与层级可读性优化

- [x] 4.1 调整 `src/components/NoteEditor.vue` 和 `src/components/SidebarShell.vue`，将面包屑移动到右侧编辑区左上角，并让左侧边栏仅保留导航
- [x] 4.2 调整 `src/style.css`，移除内联引用下划线，并细化大纲节点圆点、hover 指示和折叠态圆环样式
- [x] 4.3 调整 `src/style.css`，为同层级子节点区域增加浅色垂直辅助线，帮助识别同级结构
- [x] 4.4 验证编辑区面包屑、内联引用、大纲节点指示和同层级辅助线在页面中的显示效果
