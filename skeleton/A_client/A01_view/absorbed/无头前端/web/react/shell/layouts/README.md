# foundation/frontends/web/react/shell/layouts/ — 多套布局模板并存（React 壳）

| 布局 | 说明 |
|---|---|
| `console/` | 五区控制台（左栏/顶栏/标签行/内容/底栏），数字读当前外壳契约 |
| `dashboard/` | 五区外壳（rail/topbar/content/right） |
| `landing/` | 落地页单列（居中阅读列） |
| `workbench/` | 工作台 |

切换：`shell.config.ts` 的 `design.layout`（值即目录名）。增加新布局 = 新增一个目录 + 默认导出的 `Layout.tsx`，`mount.tsx` 用 `import.meta.glob` 自动注册，原有布局不动（R8）。

布局只做"分区与留白"（消费 --hs-* 令牌与契约数字），业务内容由项目模块视图（`projects/`）提供，组件从 `../../ui/` 取，壳零件在 `../frame/`。
