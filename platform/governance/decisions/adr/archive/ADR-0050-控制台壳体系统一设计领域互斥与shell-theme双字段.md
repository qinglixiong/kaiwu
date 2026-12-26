# ADR-0050 · 控制台壳体系统一：设计领域互斥、shell+theme 双字段、三套壳基线等价

- 状态：accepted
- 日期：2026-12-23
- deciders：用户（拍板设计层领域互斥、取消 appearance 与兼容矩阵、驾驶舱五区改为第二套壳）＋治理 AI
- next_review_due：2027-06-23
- 关联：ADR-0014 项目壳与外观自选声明及默认套机制（本文取代其中「appearance 字段＋壳×主题矩阵」口径）、ADR-0015 多壳项目切换机制、ADR-0049 组件体系收敛、`J02_docs/分层标准.md`、`J02_docs/内化映射/壳体内化基线.md`（Golden Master）、规则 R-DOM-01 / R-CFG-01、动效指南 M-01..M-05。


> **架构范围更新（2026-12-26，ADR-0071）**：Shell/Theme 分离、令牌/布局/组件/动效领域边界可作为共享 design-system capability 的标准；仅在产品实际消费该共享能力时适用。Control Center 目前仅是探索性概念，若未来经单独产品决策批准并消费该能力，才适用本 ADR；不强制所有独立产品采用相同 shell/theme 双字段或三套壳。旧 J02/A10 文档路径仅为历史来源；现行规则由 `platform/governance/standards/设计系统与组件标准.md` 维护，公共 API 以实际消费的 `platform/frontend/` 能力包契约为准。

---

## 背景

控制台的壳与主题此前混写：项目 `project.json` 用 `appearance` 一个字段同时表达「壳」与「主题」，`shell.config.mjs` 又有 `design.brand` 第三套叫法；`选型套登记.json` 维护壳×主题兼容矩阵；壳 `look.css` 写死圆角/色值/字体与裸时长，验收台手写壳 `shell.css` 还挂着 10 个未定义旧令牌（靠 `var()` 兜底）与裸色值；C05 宿主 `<html>` 残留 `data-theme="qoder"` 等旧属性，`data-appearance` 同时出现在宿主与项目；C05 客户端脚本保留已被 A08 水合接管的旧页面套件。用户定案：设计各领域互斥、项目只留 `shell` + `theme`、验收台默认外观保持原样且驾驶舱五区作可选第二套壳、严格保持现有视觉（基线冻结后等价验收）、加机器门禁。

## 决策

1. **设计领域互斥（全域唯一源）**：基础令牌、主题、壳、壳契约、组件、动效、页面/项目各管各的。主题 `themes/<主题>/theme.json` 只覆盖语义令牌值（`color`/`radius`/`text`/`size`/`elevation`），不写布局槽位/组件结构；壳只管区域结构、槽位、壳几何、交互能力、响应式、壳级动效行为、能力声明，不写死颜色/字体/圆角、不按主题名分支；组件只管结构状态尺寸变体行为与组件级配方；动效令牌与减少动效规范独立（`guidelines/动效.md` M-01..M-05）；契约只存词汇/能力状态/策略/版本/报错。
2. **项目配置只留 `shell` 与 `theme` 两个独立字段**：未指定取 `shell.config.mjs` 的 `design.shell`/`design.theme`；取消项目 `appearance` 字段（cockpit/cooladmin 迁为 `theme`）与 `data-appearance` 属性；不设壳默认主题、不设壳×主题兼容矩阵（已从 `选型套登记.json` 删除 `compat`）、不设外观包组合，任意壳×任意主题均可（前提是遵守令牌边界）。
3. **三套独立壳基线**：冻结 console 五区 / cooladmin / 验收台默认外观为 Golden Master（`壳体内化基线.json`，commit b6bb933）；统一的是壳内核/契约/能力/适配薄绑定，三套不合并。验收台默认壳保持原样，驾驶舱五区以 `data-shell="console"` 作可选第二套壳（不是主题、不是 appearance），默认 `data-shell="console-review"` 规则不变。
4. **最小动效契约落地**：壳与验收台统一取 `--motion-duration-fast/base/slow`、`--motion-ease-standard/enter/exit`；`prefers-reduced-motion: reduce` 下时长归零 + 壳 reduce 块 + JS 写 `data-motion`；两壳 `capabilities.json` 的 `motion-reduce` 由 unsupported 改 provided 且有真实实现与测试断言。
5. **机器门禁**：`门禁/检查领域互斥.mjs`（R-DOM-01 / R-CFG-01）校验主题 JSON 只覆语义令牌组、壳样式（`shells/*/look.css` 与验收台 `shell.css`/`view.css`）无写死色值/实名字体/裸圆角/主题名分支、组件 `look.css` 无写死色值、页面无内联主题色、项目配置无 `appearance` 且 shell/theme 指向真实存在、项目源码无 `data-appearance`；接入 `检查全部.mjs`。
6. **等价与登记**：基线改写差异逐条登记在 `壳体内化基线.md` 的「已知差异」；`选型套登记.json` 删 `compat` 并同批更新 console 基线指纹；`分层标准.md`、配方/脚手架/门禁口径同步为 `theme`。

## 考虑过的选项

- A（采纳）：领域互斥 + 项目 `shell`/`theme` 双字段 + 不设兼容矩阵 + 三套壳基线各自保留 + 五区作第二套壳 + 机器门禁。
- B（未采纳）：保留 `appearance` 作为组合包名（壳+主题打成一包）。会在项目配置里重新把两个正交轴绑死，任意壳×任意主题无法组合。
- C（未采纳）：维护壳×主题兼容矩阵 + 壳默认主题。矩阵是人为限制而非设计必然，违反「任意壳×任意主题均可」，且持续漂移。
- D（未采纳）：把验收台默认外观与 cooladmin 合成一套「差不多」的外观。丢等价证据，违背基线冻结与不合并原则。
- E（未采纳）：把驾驶舱五区作为主题或 appearance 变体挂在验收台默认外观里。五区是结构（区域/槽位）差异，属壳领域，主题只管令牌值。

## 后果

- 正面：壳与主题正交可组合；改主题只动 `theme.json`，改壳只动壳套，门禁保证不越界；三套基线可追溯可等价验收；动效契约统一且 reduced-motion 有真实实现；项目配置只有 `shell`+`theme` 两个清晰字段。
- 代价/约束：`检查设计系统`/`检查壳契约`/`检查配置` 等既有门禁与测试需同步；「未定义旧令牌兜底」改为语义令牌后产生极小取值差异（如 panel 圆角 10→8、cooladmin 4/5px 归 6px），逐条登记为已知差异；验收台 `out/**` 分片重建需随发布链路入库（R-CN-06）。
- 门禁：R-DOM-01 / R-CFG-01（`门禁/检查领域互斥.mjs`）、R-CN-24（壳契约）、R-CN-15（壳节奏）、R-CN-16（选型套指纹）、R-CN-06（验收台产物入库）。
- 范围外：J04 内化技能/内化资产类目/检查内化与教学由另一路负责，本次不改。