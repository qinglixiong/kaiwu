# SHELL-00 事实审计与资产台账

> 工作包：SHELL-00（五区驾驶舱施工 DAG 起点） · 状态：已完成（审计与台账落档；SHELL-01~09 的契约与预览已在同一分支实现，施工状态与验证证据见第 4 节与交付报告）
> 审计日期：2026-12-27
> 审计对象：`qinglixiong/kaiwu` `main` @ `732bdd0f`（施工分支基线，含 PR #82 架构文档合入）、`qinglixiong/kaiwu-cockpit` `main` @ `365c1ff`（来源样板，只读克隆审计）
> 依据：`Kaiwu统一平台应用与五区前端体系总体架构.md`、`五区驾驶舱布局交互与前端资产完整设计规范.md`、ADR-0076、`platform/frontend/README.md`

---

## 1. 审计范围与方法

1. 逐文件读取 `platform/frontend/**`（共 148 个文件）中的 README、manifest、version、`.capability.json`、`contract.d.ts`、`src/**`、`appearance/**`、`data/**`、`tests/**`。
2. 运行既有契约测试与平台门禁：`console.test.ts` 4/4 通过；`check-all --fast` 4/4 通过（密钥、资产目录一致、能力准入、文档入口）。
3. 只读克隆 `kaiwu-cockpit`，对比 `assets/design-tokens`、`assets/table`、`assets/project-gate` 与平台对应资产；检查 `frontend/index.html` 是否为五区 Shell。
4. 把设计规范第 14.2 节列出的 9 条已知一致性问题逐条对照源码核实，并补充审计新发现。

---

## 2. 资产台账（platform/frontend 正式治理源）

| 资产 | 当前路径 | 版本 | 来源 | 当前状态 | 审计发现 | 目标状态 | 负责工作包 |
|---|---|---|---|---|---|---|---|
| console 五区布局 | `platform/frontend/layouts/console` | 0.1.2 | archive A10 `shells/console` | 纯函数几何 + CSS 外观，契约测试 4/4 | 见 G-01~G-06、G-09、G-16 | 五区 Shell 唯一契约：几何、区域、Overlay、导航/标签/状态纯逻辑与测试 | SHELL-01/02/03/04/05/06 |
| design-tokens | `platform/frontend/tokens/design-tokens` | 0.1.1 | archive A10 | DTCG 基础/语义令牌 + `appearance/tokens.css` | look.css 引用的语义变量在 tokens.css 全部存在（已核对）；生成注释仍指旧路径 `delivery/I01_build/...`（G-12） | 保持唯一语义令牌源，清理过期注释 | SHELL-07 |
| standard-theme | `platform/frontend/themes/standard-theme` | 0.1.1 | archive A10 `themes/standard` | light/dark 数据 + 纯函数 `selectModeFiles/mergeModeTokens` | 只有数据与合并函数，没有把 dark 值应用为 CSS 的运行路径（G-11） | 主题可切换且不改 Shell 几何 | SHELL-07 |
| button / dialog / input / select / table / toast | `platform/frontend/components/*` | 0.1.1 | archive A10 | VNode + 部分 controller/behavior + 测试 | 与 console Shell 无组合验收；未接入统一预览（G-10） | 在五区 Shell 中完成组合验证 | SHELL-08/09 |
| svg-icons | `platform/frontend/icons/svg-icons` | 0.1.1 | archive A10 | 8 个 SVG + 查询函数 | 导航所需图标（工作台/项目/AI/资产/部署/组织/设置/通知/搜索/帮助）不足 | 补导航与状态栏图标集 | SHELL-03/05 |
| view-bindings | `platform/frontend/bindings/view-bindings` | 0.1.1 | archive A10 | React/Vue/Web Component 绑定 | 无真实浏览器宿主验证 | 浏览器宿主验证 | SHELL-08 |

### 2.1 驾驶舱来源仓库对照（只读审计，不作为平台运行时依赖）

| cockpit 资产 | 与 platform 对比 | 结论 |
|---|---|---|
| `assets/design-tokens` | 与 `platform/frontend/tokens/design-tokens` 逐文件一致，仅多 `.provenance.json` | 平台副本即最新；provenance 文件可回填为来源凭证（SHELL-12） |
| `assets/table` | 与 `platform/frontend/components/table` 逐文件一致，仅多 `.provenance.json` | 同上 |
| `assets/project-gate` | 已显著分叉：平台版为 S03 薄消费者（`checks.ts`/`declaration.ts`/`model.ts`/`schema.ts`/`validate-v2.ts`/`MIGRATION.md`） | 平台版为正式源；cockpit 旧版不回流 |
| `frontend/index.html` | 顶部栏 + 左侧 170px 导航 + 主内容的两列简化页面，内联硬编码颜色（绿色品牌），非五区 | 仅作来源参照，**不是**五区 Shell 契约；不得据此推断五区结构 |

---

## 3. 差距清单（Gap List）

严重度：P0=阻断五区可信基线；P1=影响契约完整性/一致性；P2=治理与体验完善。

| ID | 差距（事实） | 严重度 | 处理 | 工作包 |
|---|---|---|---|---|
| G-01 | `src/geometry.ts` 头注释写 `src/geometry.mjs`，实际文件为 `.ts` | P1 | 修正注释 | SHELL-01 |
| G-02 | `appearance.json.geometrySource.file` 为 `src/geometry.mjs`（过期路径） | P1 | 改为 `src/geometry.ts` 并加测试断言文件存在 | SHELL-01 |
| G-03 | `look.css` 注释同样指 `geometry.mjs`；`.hs-skip`/`.hs-shell`/`.app-shell` 历史命名在 HTML 契约中无承载元素 | P1 | 统一注释；保留历史类名不批量重命名（兼容性未确认），在 README 标注 | SHELL-01/07 |
| G-04 | `appearance.anatomy` 含 `right-overlay`，而 `REGIONS` 只有五区，没有显式声明"覆盖槽位" | P0 | 契约新增 `OVERLAY_SLOTS = ['right-overlay']` 与 `isOverlaySlot`，测试断言 Overlay 不属于 `REGIONS` | SHELL-01 |
| G-05 | 几何三方一致性测试只校验 `geometry.ts ↔ appearance.json`，未校验 `look.css` 的 `--sh-*` 镜像值与媒体查询断点字面量 | P0 | 补三方一致性测试（含 CSS 变量与 768 断点字面量） | SHELL-02 |
| G-06 | Rail 收起宽为 0 且 `display:none`，规范建议 64–72px 图标 Rail；属破坏性契约变更 | P1 | 本阶段不暗中修改；保留 0 并登记为待 ADR 决策项 | SHELL-02（待裁决） |
| G-07 | topbar/tabstrip/bottom 统一 30px 行高，规范建议 52–60 / 38–44 / 30–36，需真实浏览器实测 | P1 | 本阶段不改数字；登记为浏览器实测后决策项 | SHELL-02（待实测） |
| G-08 | `capabilities.json` 声明 `notifications: unsupported`，而目标 Topbar 含通知入口 | P1 | 维持 `unsupported`（不虚报），导航/状态契约显式表达降级；实现通知后升级 | SHELL-03/05 |
| G-09 | `ShellState` 仅覆盖几何；无导航注册、上下文切换、Tab 状态、Overlay 状态、Bottom 状态聚合 | P0 | 新增纯函数契约模块：`navigation.ts`、`tabs.ts`、`overlay.ts`、`status.ts`，统一从 `contract.d.ts` 导出 | SHELL-03/04/05/06 |
| G-10 | 无任何可运行浏览器页面加载 `look.css`/`tokens.css`；无真实浏览器交互、视觉回归、无障碍证据 | P0 | 增加五区 Shell 浏览器预览页与真实截图；视觉回归/无障碍审计列为后续包 | SHELL-08/10/11 |
| G-11 | `standard-theme` 只有 light/dark 数据与合并函数，没有把主题应用为 CSS 变量的路径 | P1 | 预览页通过语义变量覆盖验证 Light/Dark，主题切换不改几何 | SHELL-07 |
| G-12 | `tokens.css` 生成注释仍指向已不存在的 `delivery/I01_build/generators/tokens/build.ts` | P2 | 修正为当前令牌源路径 | SHELL-07 |
| G-13 | 无前端资产可视化工作台/预览入口 | P1 | 预览页作为最小可视切片；完整工作台另立任务 | SHELL-08/11 |
| G-14 | 无 cockpit ↔ platform 文件级 provenance 账本（仅 README 文字列来源） | P1 | 台账落档于本文件；provenance 文件回填列入资产治理 | SHELL-12 |
| G-15 | 契约扩展后 manifest/version/README/资产版本清单/目录需同步 | P1 | console 升级至 0.2.0 并重新生成能力资产目录 | SHELL-12 |
| G-16 | 跳转主内容链接 `.hs-skip` 无对应结构契约；焦点环依赖未保证存在的 `.hs-shell/.app-shell` 类 | P1 | 预览页落地 skip link 与 `main` 焦点目标；无障碍审计列入 SHELL-10 | SHELL-10 |
| G-17 | 无统一 App composition root；内嵌 Studio（`platform/studio`）使用自有 HTML，未套五区 Shell | P1 | 记录为 Phase 2 装配项；本阶段不搬迁稳定代码 | SHELL-08/09 |
| G-18 | 导航图标集缺通知/搜索/工作台等图标 | P2 | 列入图标补齐项 | SHELL-03/05 |

---

## 4. 工作包拆分与并行派发

| 波次 | 工作包 | 交付物 | 写入范围 | 前置 | 本分支状态 |
|---|---|---|---|---|---|
| W1 | SHELL-01 | 五区契约核对：`OVERLAY_SLOTS`、过期路径修正、区域顺序冻结 | `layouts/console/src/geometry.ts`、`shell.ts`、`contract.d.ts`、`appearance.json` | SHELL-00 | 已实现 |
| W1 | SHELL-02 | 几何三方一致性测试（TS↔JSON↔CSS）、断点字面量、视口矩阵纯函数验证 | `layouts/console/tests/**` | SHELL-00 | 已实现 |
| W1 | SHELL-07 | 主题对齐：预览页 Light/Dark 语义变量切换、令牌注释修正 | `layouts/console/preview/**`、`tokens/design-tokens/appearance/tokens.css` | SHELL-00 | 已实现（预览验证） |
| W2 | SHELL-03 | 模块/导航注册表、权限与模式过滤、上下文切换守卫 | `layouts/console/src/navigation.ts` + 测试 | SHELL-01 | 已实现 |
| W2 | SHELL-04 | Tab 状态机：打开/激活/关闭/关闭其他/关闭右侧/固定/脏保护/溢出 | `layouts/console/src/tabs.ts` + 测试 | SHELL-03 | 已实现 |
| W2 | SHELL-05 | Bottom 状态聚合：Runtime/Sync/Task → 四级状态 + 图标/文案，非纯颜色 | `layouts/console/src/status.ts` + 测试 | SHELL-03 | 已实现 |
| W2 | SHELL-06 | Overlay Host 状态：面板类型策略、单主层+模态栈、Esc/遮罩/脏保护/焦点归还、宽度钳制 | `layouts/console/src/overlay.ts` + 测试 | SHELL-01 | 已实现 |
| W3 | SHELL-08 | 五区 Shell 可运行预览（浏览器加载真实 tokens + look.css + 状态模块） | `layouts/console/preview/**` | SHELL-03/04/05/06/07 | 已实现未充分验证：预览页已写入，浏览器截图/交互验证因本机会话沙箱不可用未执行 |
| W3 | SHELL-09 | 页面组合（工作台/项目列表/创建应用骨架）接入预览 | `preview/**` | SHELL-08 | 部分：工作台/项目列表/创建应用骨架已入预览；其余模块为占位；创建应用完整流程未做 |
| W3 | SHELL-10 | 无障碍与安全审计（键盘、ARIA、对比度、权限边界） | 审计记录 | SHELL-08 | 未开始（仅落地 skip link/aria-current/焦点归还契约） |
| W3 | SHELL-11 | 视觉回归基线与性能预算 | 截图基线 + 测量 | SHELL-09/10 | 未开始（本轮仅 1 张预览截图） |
| W3 | SHELL-12 | 资产版本与交付：0.2.0 版本、manifest、README、目录再生成 | 资产元数据 + 目录 | SHELL-11 | 部分：0.2.0 元数据与目录已同步；安装/升级/卸载复验随全量门禁执行 |

并行约束：共享文件（`geometry.ts`、`shell.ts`、`contract.d.ts`、`appearance.json`、`manifest.json`、`version.json`、资产版本清单、能力资产目录）在本分支由单一写入者（本施工会话）收敛，避免多分支互相覆盖；后续如需并行，W3 的 SHELL-10/11 各自独立文档目录，不触碰契约文件。

---

## 5. 审计结论

1. 五区布局资产 `layouts/console` 的几何与外观在 TS/JSON 两方一致，CSS 镜像一致但缺少自动化校验（本分支补上）。
2. `right-overlay` 未在契约中显式区分于五区，属结构性歧义（本分支以 `OVERLAY_SLOTS` 显式化）。
3. 规范列出的 9 条已知问题中：路径过期（#2）、Overlay 归属（#3）、notifications 降级（#4）、CSS 断点漂移风险（#6）、Rail 收起=0（#7）、30px 行高（#8）、Shell 仅几何（#9）全部属实；命名兼容（#5）确认不批量重命名；几何/README/JSON 描述一致（#1）在修正 `.mjs` 后成立。
4. 当前不存在任何浏览器可运行的五区 Shell 页面，也没有导航/标签/Overlay/Bottom 状态逻辑；本分支以纯函数契约 + 浏览器预览页补齐最小可信闭环。
5. `kaiwu-cockpit` 当前站点页面是两列简化页，不能作为五区基线；其 `design-tokens` 与 `table` 与平台一致，`project-gate` 已由平台 S03 薄消费者取代。

---

## 6. 本轮施工验证记录（SHELL-01~09 同分支实现）

| 验证项 | 命令 | 结果 |
|---|---|---|
| 布局契约与状态机测试 | `node --test platform/frontend/layouts/console/tests/*.test.ts` | 通过：7 个套件 / 39 个用例，0 失败（含既有 4 个几何用例 + 新增契约/Overlay/导航/Tab/状态用例） |
| 快速门禁 | `node platform/tools/check-all.ts --fast` | 通过：4/4（密钥不入库、能力资产目录一致、能力资产准入、文档入口与链接），在 console 0.2.0 版本升级与目录再生成之后执行 |
| 类型检查 | `node platform/tools/typecheck.ts` | 通过：第一方 TS strict + noEmit（修正 `tabs.ts` exactOptionalPropertyTypes 一处后通过） |
| L1 全量门禁 | `node platform/tools/check-all.ts` | 未取得可信结果：本机会话沙箱 broker 容量耗尽（`CODEBUDDY_BROKER_PROTOCOL_ERROR`），多个既有测试无法读取文件而失败，与本次改动无关；需在 CI 或新会话重跑 |
| 浏览器预览截图 | 预览页 `preview/index.html` | 未执行：文件预览面板调用被宿主 hook 拦截（`Document backup turn has ended`），且 shell 命令通道随后不可用；预览页尚未经过真实浏览器交互/视觉验证 |

**提交状态说明：** 分支 `feat/shell-00-five-zone-cockpit--workbuddy_deepseek-v4.1-flash--20261227-416c69` 已创建并完成 1 个提交（`eda42764`，合入 PR #82 架构文档基线）。SHELL-01~09 的代码、测试、元数据与本文档改动位于该分支工作区，因会话沙箱命令通道失效尚未提交/推送；恢复后需执行 `git add -A && git commit`（带 `Agent-*` trailer）并推送开 PR。

### 6.1 后续补充（三层边界与统一应用骨架）

- 方向校正：施工口径以 ADR-0077 为准——平台基础能力 / 统一应用骨架 / Kaiwu 业务模块三层；驾驶舱只作应用组织方式与资产消费参考，不迁入业务模块、业务数据或局部样式副本；此前"吸收 cockpit 成果、迁移业务模块"的任务说明作废。
- 统一应用骨架已落地：`platform/app/**`（composition root，`node kaiwu.ts app`）+ `platform/modules/{workbench,studio,workspace,projects,assets}/**`（第三层业务模块），复用 `layouts/console` 的导航注册、Tabstrip 状态与 Bottom 状态聚合契约；页面直接加载 `tokens.css` 与 `look.css`，不复制令牌与几何。
- 验证：`node --test platform/tools/tests/app.test.ts` 4/4 通过（注册表、真实上下文、HTTP 五区 Shell/页面/Overlay/CSS、CLI 帮助）；`typecheck` 通过；无头 Chrome 截图验证工作台、我的项目、资产中心三页（真实工作区 `kaiwu-demo-v2/ws`，顶栏显示工作区名与项目数，Bottom 如实显示 Runtime 离线、已同步、无运行任务、服务健康）。
- 已提交：`d2a238bb`（预览页响应式修正）及后续提交（ADR-0077、三层边界文档、`platform/app`、`platform/modules`、CLI `app` 路由与测试）。

