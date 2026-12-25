# component-workbench · 组件展台生成器

- 输入：`design-system/A10_design_system/components/*/*/manifest.json`（组件唯一清单）与 A01/A08 声明式渲染源码。
- 页面形态：**单个文档主区 + 组件路由 + 按需数据**（成熟组件库文档站主从形态）。**导航树不由展台自带**：组件树（组件总览 → 分类 → 有清单的组件）归验收台统一侧栏，内容区禁止再嵌第二套侧栏/导航（门禁 R-CN-26 校验）。
  - 组件画廊（总览）：按分类展示真实组件小样卡片（中文名/英文名/一句话用途），顶部提供前端搜索过滤（支持中英文/组件名/分类），不展示参数统计数字，不铺 manifest 机器字段；底部仅列「筹备中」组件（若存在）。
  - 组件文档页（`#component=<component>/<recipe>` 懒加载详情分片）：精简页眉 + 粘性页内目录 + 单一交互体验舞台（仅放真实有效的控件轴，CSS 伪类态不做假下拉；舞台与生成代码联动，可复制）+ 精选场景示例（每例真实预览 + 可复制调用代码）+ API 属性表 + 简短使用与无障碍说明 + 默认折叠的「质量与来源」（能力矩阵、令牌、解剖/槽位、版本来源、测试路径）。宽内容在舞台内横向滚动，不溢出。
  - 分类与中文名唯一源：`design-system/A10_design_system/registry/component-taxonomy.json`（`a10/component-taxonomy@1`），不在护照或清单重复登记。
- 输出：`design-system/A10_design_system/dist/workbench/` 是可选独立导出（`dist/` 不入库，由 `build-all.mjs` 重建）：
  - `index.html`：唯一入口（单壳 + 路由表）；
  - `assets/workbench.css`、`assets/workbench.js`：全展台共享样式与路由运行时；
  - `data/chunks/c-<hash>.js`：每个组件一段详情数据分片，格式与 J10 `out/chunks` 同源。
- 验收台：delivery/I01_build/generators/derived-project/slices/component-workbench.mjs（已删除 · ADR-0066） 直接调用 `renderWorkbenchProjection()`，把正文注入「组件展台」导航片的 `~组件展台` 视图，并把「组件总览 + 分类目录 + 组件虚拟入口」节点挂进验收台侧栏（入口节点带 `h: 'component=<component>/<recipe>'`，壳层按祖先内容键复用正文并注入 `window.__ENTRY_HASH__`）；组件详情由 I01 产出为隐藏懒加载分片，不读 `dist/`。
- 源码结构：`render.mjs` 纯渲染投影（含分类登记表读取与文档页/TOC 组装）、`runtime.mjs` 客户端路由（`#component=` ↔ 画廊、分片加载、画廊搜索过滤、IntersectionObserver 目录高亮；无自带侧栏）、`chunks.mjs` 分片协议、`build.mjs` 独立导出与 `--check`。
- 用法：`node delivery/I01_build/generators/component-workbench/build.mjs [--check]`。
- 门禁：`governance/J03_rules/门禁/检查组件清单.mjs`（R-CN-25）、`检查组件消费与展台.mjs`（R-CN-26，校验单壳视图/侧栏入口/每组件详情分片存在且旧独立视图清零，含按钮/表格手写域基线）与 `检查表格内化.mjs`（R-CN-27 表格清洁室边界）；一致性测试 `quality/I03_test/tests/components/{button,table}.conformance.test.mjs`；标准见 `governance/J02_docs/设计系统与组件标准.md`。
