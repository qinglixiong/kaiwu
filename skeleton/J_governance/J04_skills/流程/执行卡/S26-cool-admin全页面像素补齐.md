---
card: S26
title: cool-admin 全页面像素补齐（14 页基准＋交互冒烟）
level: card
status: done
date: 2026-12-21
deciders: 用户（「肯定是像素级啊」「不是有源码为什么靠截图」「按内化方式做到达标不要停」）＋治理 AI
supersedes_note: 承接 S25 外观套；把 S25 未覆盖的 11 个模块与占位细节按源模板/SCSS/computedStyle 补齐
---

# S26 · cool-admin 全页面像素补齐

## 开工必读（先于第 0 步）
先读根 `AGENTS.md` → `J_governance/J09_control_plane/加载协议.md` → 本卡 → 内化技能 → A10 README。第一回合只输出归口回执四行（归口层/触达技能/边界/验收）；用户已连续自主授权，回执后按 取证→校正→冒烟→门禁→登记→提交 推进。

## 用户拍板
S25 三页基准不够，实测「各种效果相差非常远」；确认目标仍是 cool-admin 像素级，并要求以源码为准而非截图。总目标：全模块覆盖、明早打开即用。

## 取证
- 基准 14 页 `example/absorb-cooladmin/evidence/baseline/`（1440×900@2x，show.cool-admin.com）。
- 读源仓库 `/tmp/cooladmin-src/cool-admin-vue-a2d4ee9…`：login/index.vue、main/components/{slider,bmenu,process,topbar,views}.vue、helper/views/plugins.vue、space/components/space-inner.vue、base/views/{param,user/index}.vue 等；浏览器 computedStyle 采样侧栏/表格/卡片像素值。
- 工具：`run/scripts/shot.mjs`（Playwright-core＋本机 Chromium）自动登录→13 页截图→新增/删除/折叠/下拉/退出冒烟，输出 `evidence/actual/shot-report.json`。

## 方案
1. demo 前端重写为无依赖 SPA `run/public/app.js`（约 1700 行）＋`index.html` 依次引入 A10 tokens/themes/shell/组件 look.css；13 个页面全部带真实增删改查弹窗与 `/admin-api` 闭环。
2. 壳/组件按源 SCSS 校正：目录圆章图标、展开行不加深、插件卡 200 高/logo 40/搜索 240×39、文件卡 `calc(12.5% - 10px)`、任务卡白底 28 圆钮、表头与单元格居中、text 按钮主色蓝边、禁用钮半色白字、头像深灰占位。
3. 数据种子对齐基准：文件 `5.jpg`/`1.jpg`、字典 COOL=`cool`、应用用户日期；参数页/日志/回收站/插件/CRUD 全量。
4. 令牌刻度：`space.inset.control→{space.16}`、`field→{space.12}`（源 15/11，差 1px 登记），重建 tokens/themes/view/figma。
5. J10 扫描把 `tokens/generated/{tokens,themes}.css`、`令牌对照表.md` 纳入视图投影源，保 R-CN-18 单页 <4MiB。
6. 登记：表现契约 S26 节、映射方案状态、内化登记 note、案例 §12、ADR-0009 补记、TD-0003 进展。

## 边界
- 不搬 Vue/Midway 码；不新增未登记令牌变量；不改 D09 内核；不改壳原有交互与侧栏展开方式。
- 已知差异非缺陷：演示数据、弧形 SVG 等价、仪表盘手写 SVG、跨平台字体亚像素差、1px 内边距刻度差。

## 验收
- `node scripts/shot.mjs`：13 页截图齐全、shot-report errors=[]、afterAdd/afterDel/folded/popVisible/loggedOut 全通过。
- `node --test tests/permission.test.mjs` 5/5；`检查全部.mjs` 76/76；J10 单页 3.33MiB < 4MiB。
- commit `[card:S26]` push CI 绿。
