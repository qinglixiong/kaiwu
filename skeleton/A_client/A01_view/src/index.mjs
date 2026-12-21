// A01 视图层公开面（S26 新增通用资源页投影；既有契约/壳生成物不变）。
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
