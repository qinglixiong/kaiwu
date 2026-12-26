# Kaiwu 前端资产入口

本目录承载可被独立产品按需消费的前端能力资产。它不是强制 UI 框架，也不拥有产品业务页面、业务数据或产品路由。

前端总体架构、资产分层、体验质量和交付验收以[前端产品体验与资产交付架构](../governance/architecture/前端产品体验与资产交付架构.md)为准；设计系统与组件的具体规则见[设计系统与组件标准](../governance/standards/设计系统与组件标准.md)。

## 当前可发现资产（main 现状盘点）

| 类别 | 资产 | 职责 | 当前边界 |
|---|---|---|---|
| Design tokens | `tokens/design-tokens` | 基础与语义设计令牌、引用解析、CSS 变量 | 不包含主题选择或页面布局 |
| Theme | `themes/standard-theme` | 标准 SaaS light/dark 主题值 | 只提供 token 映射，不定义 Shell |
| Components | `components/button` | 按钮结构与状态 | 不包含产品业务动作 |
| Components | `components/dialog` | 模态对话框行为与结构 | 焦点/宿主行为须按目标宿主验证 |
| Components | `components/input` | 输入控件与校验语义 | 不拥有业务表单提交 |
| Components | `components/select` | 选择控件与键盘交互 | 不拥有业务数据查询 |
| Components | `components/table` | 表格结构、查询、排序、分页与选择逻辑 | 静态 HTML 输出不等于完整客户端交互 |
| Components | `components/toast` | 轻提示结构与控制器 | 不替代业务错误处理 |
| Icons | `icons/svg-icons` | SVG 图标目录与查询 | 产品可使用自有图标集 |
| Shell / Layout | `layouts/console` | 五区控制台布局几何与状态 | 当前仅有这一套活动布局资产 |
| Host binding | `bindings/view-bindings` | VNode 到宿主视图的绑定 | 仅承诺契约实际覆盖的宿主 |

以上是仓库中可发现的资产，不代表每项都已达到 stable。

## 体验证据与成熟度（单一事实源）

成熟度只按实测证据标注，两处事实源，不另建第三份清单：

- 单资产成熟度：各资产 `manifest.json` 的 `maturity` 字段（`evidence-backed` / `evidence-backed-with-gaps`，含已登记缺陷）。
- 实测结果：`npm run evidence` 生成的 `evidence/report.json` + `evidence/report.md`（每个资产 × 双视口 1280×800 / 390×844 的断言明细与截图）。报告是生成物，不入库；CI 的 `frontend-evidence` job 会把它与截图作为 artifact 留存 7 天。

复现方式（同一份脚本，本地与 CI 共用）：

```bash
npm run evidence        # 本地：找不到浏览器时提示并跳过，退出码 0
npm run evidence:ci     # CI：找不到浏览器或任一资产失败即退出码 1
```

脚本对每个资产做：真实浏览器加载（控制台/pageerror 零错误）、双视口横向溢出检查、资产自定义的可见性与几何断言、axe-core 无障碍扫描（wcag2a / wcag2aa / wcag21aa / wcag22aa，serious+critical 必须为 0）、双视口截图。CI 中由 `PR Checks / frontend-evidence` job 强制实跑并上传报告与截图。

`evidence/baseline.json` 登记资产自身尚未修复的缺陷（每条写明资产、断言与原因）形成棘轮：已登记缺陷不阻断，但任何新增回归立即让 CI 变红；资产修好后必须删除对应条目，不得放宽断言。当前 4 项已登记缺陷：input 的 label 未关联、select 的 combobox 无可访问名称、dialog 缺少可访问标题、table 列宽手柄缺 `aria-valuenow`——这四项属资产修复，不在证据脚本内绕过。

**当前仍不成立的说法**：视觉回归基线比对（逐像素 diff）、真实业务页面级组合验收、性能预算实测仍未建立；在这三类证据补齐前，AI 不得把任何资产宣传为「已认证的生产级完整设计系统」。

## 当前缺口

- 活动布局只有 `console`，尚未提供可选择的多种 Shell / Layout。
- 活动主题只有 `standard-theme`；多品牌主题尚未成为可安装、可组合、可验证的活动资产。
- 活动组件以基础控件为主，尚缺经过验证的业务模式与页面区块。
- 尚无活动页面模板 / 产品蓝图目录。
- 尚无统一的前端资产可视化工作台，用于真实预览组件状态、主题、布局、视口和页面组合。
- 资产清单仍未表达体验兼容矩阵与性能预算；成熟度与视觉证据已由 `manifest.maturity` + `evidence/report.json` 承担。

## 历史候选资产（仅供盘点，不可直接安装）

历史归档中可找到：
- Shell：`console`、`cooladmin`、`retiehe` 三种结构。
- Theme：`standard`、`cockpit`、`admin-blue` 三种主题族。
- 组件：约 15 种历史组件实现与样式资料。
- 起始模板：`landing`、`workbench` 两类历史脚手架。
- 渲染宿主：历史 React、Vue、Web Components、Native 等绑定实现与一致性测试。

这些资产大量使用历史 MJS、旧契约、旧目录和旧宿主代码，不能因为存在于 archive 就视为当前可交付能力。恢复前必须检查来源/许可证、实际消费者、公开契约、TypeScript/ESM 迁移、依赖闭包、无障碍、响应式、浏览器行为、视觉回归和独立卸载。通过验证后再逐项提升为 preview 或 stable。

## 组合原则

- Theme 与 Shell/Layout 正交；同一布局可切换主题，同一主题可用于多种布局。
- Components 与 Patterns 不等价；业务区块需要定义组合行为、状态、数据接口和响应式表现。
- Page Template 与 Product Blueprint 不等价；前者是单页结构，后者是多页面产品起始方案。
- Host binding 只负责渲染映射，不复制业务状态机和视觉契约。
- 产品可完全自建前端，也可只消费所需资产；不要求安装整个前端目录。
- 产品安装后拥有自己的资产副本；升级必须差异审查，不能静默覆盖产品定制。

## AI 使用路径

1. 先读产品自己的体验目标、目标用户和核心任务。
2. 通过本入口发现资产，再读取具体资产的 README、manifest、contract、源码和 tests。
3. 检查依赖、版本、宿主、主题、Shell 和模板兼容性。
4. 先组合真实页面并预览，再连接产品 API 和业务状态。
5. 验证交互、视觉、响应式、无障碍和性能；没有证据的维度明确标为未验证。

## 建设顺序

优先完成一个真正可交付的 Admin / Console 体验闭环，再完成一个 Storefront 或 Content 体验闭环；共同建设设计基础、业务模式、页面模板、可视化预览、组合解析、升级与视觉验证。资产数量不是目标，真实产品开发的时间、返工和体验质量改善才是目标。
