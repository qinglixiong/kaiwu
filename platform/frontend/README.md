# Kaiwu 前端资产入口

本目录承载可被独立产品按需消费的前端能力资产。它不是强制 UI 框架，也不拥有产品业务页面、业务数据或产品路由。

前端总体架构、资产分层、体验质量和交付验收以[前端产品体验与资产交付架构](../governance/architecture/前端产品体验与资产交付架构.md)为准；设计系统与组件的具体规则见[设计系统与组件标准](../governance/standards/设计系统与组件标准.md)。

## 当前可发现资产（驾驶舱唯一一套）

平台前端只维护**一套**设计基线：驾驶舱（cockpit）。其余试验性主题/壳体已移除，历史由 Git 保存，不再并存第二套，避免 AI 与项目选错样式。

| 类别 | 资产 | 职责 | 当前边界 |
|---|---|---|---|
| Primitives | `primitives/base-primitives` | 表面、行容器、按钮底座三类原语 | 不含业务样式与组件 API |
| Design tokens | `tokens/cockpit-tokens` | 三层令牌（primitives / semantic / components），前缀 `--kw-`、924 行 CSS | 字面值只在 primitives 层；不包含主题取值 |
| Theme | `themes/cockpit-theme` | 驾驶舱 light / dark 语义取值 | 只翻颜色与材质，不覆盖几何 |
| Components | `components/button` | 按钮结构与状态 | 不包含产品业务动作 |
| Components | `components/dialog` | 模态对话框行为与结构 | 焦点/宿主行为须按目标宿主验证 |
| Components | `components/input` | 输入控件与校验语义 | 不拥有业务表单提交 |
| Components | `components/select` | 选择控件与键盘交互 | 不拥有业务数据查询 |
| Components | `components/table` | 表格结构、查询、排序、分页与选择逻辑 | 静态 HTML 输出不等于完整客户端交互 |
| Components | `components/toast` | 轻提示结构与控制器 | 不替代业务错误处理 |
| Icons | `icons/svg-icons` | lucide 1.96.0 全量 2537 个 SVG（线宽 1.75），索引 + 名单 + 标签 + sprite 链路 | 产品可使用自有图标集 |
| Shell / Layout | `layouts/console` | 驾驶舱五区壳体几何与状态 | 当前仅有这一套活动布局资产 |
| Host binding | `bindings/view-bindings` | VNode 到宿主视图的绑定 | 仅承诺契约实际覆盖的宿主 |

以上是仓库中可发现的资产，不代表每项都已达到 stable。当前还没有完成统一的视觉回归、真实浏览器交互、WCAG 2.2 AA、窄屏和产品级组合验收；在相应证据补齐前，AI 不得把它们宣传为已认证的生产级完整设计系统。

## 当前缺口

- 活动布局只有 `console`，尚未提供可选择的多种 Shell / Layout。
- 驾驶舱的视觉细节仍在逐项内化：`dialog` / `input` / `select` / `table` 目前只有行为层，尚无独立皮肤文件（由原语层兜底）。
- 活动组件以基础控件为主，尚缺经过验证的业务模式与页面区块。
- 尚无活动页面模板 / 产品蓝图目录。
- 尚无统一的前端资产可视化工作台，用于真实预览组件状态、主题、布局、视口和页面组合。
- 资产清单当前未完整表达体验兼容矩阵、成熟度、视觉证据和性能预算。

## 已移除的重复套（历史在 Git）

- `tokens/design-tokens`（248 变量 `--color-*` 旧架构）→ 由 `tokens/cockpit-tokens` 取代。
- `themes/standard-theme` → 由 `themes/cockpit-theme` 取代。
- `layouts/console/appearance/look.css`（archive 壳体样式）→ 由驾驶舱 `shell.css` 取代。

两套令牌不是简单改值可互换（变量数、分层、命名都不同），因此不做兼容桥，直接单套收敛。`archive/` 下的历史资料只读，不因存在于 archive 就视为可交付能力。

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
