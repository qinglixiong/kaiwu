// app-shell/A01_view 层公开面（#a01 唯一正门）：组件结构契约（components.json）之外，
// 导出无头项目组件的单一契约清单（headless-components.json）与框架无关渲染模型。
export { renderComponent, COMPONENT_RENDERERS, COMPONENT_NAMES, VNODE_PROTOCOL, h, portal, fragment, cls } from './headless/index.mjs';
export { SERIALIZE_PROTOCOL, renderToHtml, assertSafeUrl } from './headless/serialize.mjs';
// S41/S42 标准组件声明式 API（A10 清单为唯一规范源；项目只经这里声明式消费）
export {
  Button, Table, Input, Textarea, Checkbox, Select, Field, Dialog, Tabs, Tag, Tooltip, Toast, CounterBadge, Popover, Menu, Row,
  STANDARD_COMPONENTS, HEADLESS_MANIFEST, HEADLESS_COMPONENTS, HEADLESS_PROTOCOLS,
} from './public-exports.mjs';
// S26 新增通用资源页投影；既有契约/壳生成物不变。
export {
  escapeHtml,
  buildCrudView,
  renderCrudTable,
  renderCrudForm,
  renderCrudPage,
  renderAppShell,
  renderCrudRuntimePage,
} from './crud-view.mjs';
export { buildReportView, renderReportPage, renderImportWizard, renderPrintPreview } from './data-ops-view.mjs';
export { renderLocaleSwitcher, renderResponsivePage, renderAiAssistantPanel, renderOfflineBanner } from './i18n-view.mjs';
export { VIEWPORTS, MOBILE_NAV_SLOTS, viewportOf, layoutClassOf } from './mobile-view.mjs';
// S37 页面模型契约（壳槽位/页面结构归一化，框架无关）
export { PAGE_MODEL_PROTOCOL, SLOT_IDS, FEATURE_IDS, SHELL_LAYOUT_CLASSES, validatePageModel, createPageModel } from './page-model.mjs';
// S46 容器适配器协议（纯函数：信封编解码、主题令牌、浮层排序）
export {
  CONTAINER_CHANNEL, CONTAINER_PROTOCOL_VERSION, ContainerProtocolError, createContainerEnvelope, validateContainerEnvelope,
  validateThemeTokens, validateOverlayList, orderOverlays,
} from './container-adapter.mjs';
// S66 运行拓扑适配口径（纯函数：拓扑 → 同源/分离 API 对接策略）
export { SHELL_TOPOLOGIES, resolveShellTopology } from './topology.mjs';
