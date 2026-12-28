/** 统一应用骨架渲染（第二层）：唯一 Shell 文档，五区结构与模块内容全部由注册表装配。
 *  外观、几何与图标只消费 `platform/frontend` 的驾驶舱资产栈（cockpit-tokens → cockpit-theme → base-primitives → svg-icons → console/shell.css）；
 *  Shell 结构由 `renderConsoleShell` 装配；本文件不定义第二套壳样式，只保留页面内容区（模块 HTML）的排版类；资产体验中心样式也在此收口。 */
import { esc } from './html.ts';
import { layoutStylesheets } from './assets.ts';
import { DEFAULT_FRONTEND_DIR, renderIcon, renderIconSprite, resolveAppIconName } from './icons.ts';
import { appNavigation, appRegistry, appShellProfile, bottomStatus, defaultRouteId, renderRoute } from './registry.ts';
import { assertShellReady, loadNavigationCapabilities, regionSlots } from './shell.ts';
import {
  renderConsoleContentBreadcrumb,
  renderConsoleNavContext,
  renderConsoleNavSections,
  renderConsoleShell,
  type ConsoleAccountMenuItem,
  type ConsoleNavButton,
  type ConsoleNavContext,
  type ConsoleNavSection,
  type ConsoleTabView,
  type ConsoleTopAction,
} from '../frontend/layouts/console/src/assembly.ts';
import {
  renderTopnavBreadcrumb,
  renderTopnavDrawerNav,
  renderTopnavNav,
  renderTopnavShell,
  type TopnavAccountMenuItem,
  type TopnavNavContext,
  type TopnavNavItem,
  type TopnavNavSection,
  type TopnavTopAction,
} from '../frontend/layouts/topnav/src/assembly.ts';
import { openTab } from '../frontend/layouts/console/src/tabs.ts';
import { navigationTargetSpec, preflightNavigation, type NavigationResolution, type NavigationTarget, type ResolvedNavigationNode, type ResolvedNavigationSection } from '../public/contracts/navigation/src/index.ts';
import type { AppContext } from './types.ts';

const SHELL_ICON_NAMES: readonly string[] = [
  'package',
  'layout-grid',
  'ellipsis',
  'trash-2',
  'panel-left',
  'panel-left-open',
  'panel-left-close',
  'menu',
  'sun',
  'moon',
  'x',
  'user',
  'circle-help',
  'chevron-down',
  'arrow-left',
];

function appCss(): string {
  return `
html,body{height:100%}
.kw-right[hidden]{display:none}
.kw-right-panel{width:min(420px,100%)}
.kw-status-item .kw-icon{align-self:center;flex:none}
.kw-status-item[data-level="normal"] .kw-icon{color:var(--kw-s-color-state-success)}
.kw-status-item[data-level="attention"] .kw-icon{color:var(--kw-s-color-state-info)}
.kw-status-item[data-level="warning"] .kw-icon{color:var(--kw-s-color-state-warning)}
.kw-status-item[data-level="critical"] .kw-icon{color:var(--kw-s-color-state-danger)}
.kw-status-item[data-stale="true"]{font-style:italic;opacity:.9}
#page{padding:var(--kw-s-space-page);display:flex;flex-direction:column;gap:var(--kw-s-space-section)}
.kw-page-head{display:flex;align-items:center;flex-wrap:wrap;gap:var(--kw-s-space-field)}
.kw-page-head h1{margin:0;font-size:var(--kw-s-font-page-title);line-height:var(--kw-s-leading-title);font-weight:var(--kw-s-weight-heading);letter-spacing:-0.01em}
.kw-sub{color:var(--kw-s-color-label-secondary);font-size:var(--kw-s-font-body);line-height:var(--kw-s-leading-body)}
.kw-actions{margin-left:auto;display:flex;align-items:center;gap:var(--kw-s-space-inline);flex-wrap:wrap}
.kw-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:var(--kw-s-space-card-gap)}
.kw-section-title{margin:0;font-size:var(--kw-s-font-title);line-height:var(--kw-s-leading-title);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary)}
.kw-muted{color:var(--kw-s-color-label-secondary);font-size:var(--kw-s-font-body);line-height:var(--kw-s-leading-body)}
.kw-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:var(--kw-s-space-stack)}
.kw-list li{display:flex;align-items:center;flex-wrap:wrap;gap:var(--kw-s-space-inline);padding:var(--kw-s-space-field) var(--kw-s-space-card);background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.kw-list li strong{white-space:nowrap;font-weight:var(--kw-s-weight-heading)}
.kw-meta{margin-left:auto;color:var(--kw-s-color-label-tertiary);font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-caption);white-space:nowrap}
.kw-badge{font-size:var(--kw-s-font-caption);line-height:1;padding:2px var(--kw-s-space-inline);border-radius:var(--kw-s-radius-pill);background:var(--kw-s-color-surface-sunken);color:var(--kw-s-color-label-secondary);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);white-space:nowrap}
.kw-badge--ok{background:var(--kw-s-color-state-success-soft);color:var(--kw-s-color-state-success)}
.kw-badge--warn{background:var(--kw-s-color-state-warning-soft);color:var(--kw-s-color-state-warning)}
.kw-badge--danger{background:var(--kw-s-color-state-danger-soft);color:var(--kw-s-color-state-danger)}
.kw-empty{padding:var(--kw-s-space-section);text-align:center;color:var(--kw-s-color-label-secondary);border:var(--kw-s-border-hairline) dashed var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);display:flex;flex-direction:column;align-items:center;gap:var(--kw-s-space-field)}
.kw-table{width:100%;border-collapse:collapse;background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);font-size:var(--kw-s-font-label)}
.kw-table th,.kw-table td{text-align:left;padding:var(--kw-s-space-field) var(--kw-s-space-card);border-bottom:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);vertical-align:top}
.kw-table th{color:var(--kw-s-color-label-secondary);font-weight:var(--kw-s-weight-heading);white-space:nowrap}
.kw-dl{display:grid;grid-template-columns:max-content 1fr;gap:var(--kw-s-space-field) var(--kw-s-space-card);margin:0;font-size:var(--kw-s-font-label)}
.kw-dl dt{color:var(--kw-s-color-label-secondary)}
.kw-dl dd{margin:0;word-break:break-all}
.kw-form{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.kw-form label{display:flex;flex-direction:column;gap:4px;font-size:var(--kw-s-font-label);color:var(--kw-s-color-label-secondary)}
.kw-form input,.kw-form textarea,.kw-form select{width:100%;box-sizing:border-box;min-height:var(--kw-s-size-control-lg);padding:0 var(--kw-s-space-inline);font:inherit;font-size:var(--kw-s-font-input);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-primary);background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);transition:background var(--kw-s-motion-duration-fast) var(--kw-s-motion-ease-out),border-color var(--kw-s-motion-duration-fast) var(--kw-s-motion-ease-out)}
.kw-form input:hover,.kw-form textarea:hover,.kw-form select:hover{border-color:var(--kw-s-color-border-l2)}
.kw-form input:focus-visible,.kw-form textarea:focus-visible,.kw-form select:focus-visible{outline:none;border-color:var(--kw-s-color-border-brand);box-shadow:var(--kw-s-color-focus-ring)}
.kw-form input:disabled,.kw-form textarea:disabled,.kw-form select:disabled{color:var(--kw-s-color-label-tertiary);background:var(--kw-s-color-bg-disabled);cursor:not-allowed}
.kw-form textarea{min-height:88px;resize:vertical}
.kw-form-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:var(--kw-s-space-field)}
.kw-form-error{min-height:1em;margin:0;color:var(--kw-s-color-state-danger);font-size:var(--kw-s-font-label)}
.kw-link{color:var(--kw-s-color-label-primary);text-decoration:underline;text-underline-offset:2px}
.kw-link:hover{color:var(--kw-s-color-label-brand)}
.kw-link:focus-visible{outline:none;border-radius:var(--kw-s-radius-control);box-shadow:var(--kw-s-color-focus-ring)}
.kw-stack{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.kw-inline{display:flex;align-items:center;flex-wrap:wrap;gap:var(--kw-s-space-inline)}
.asset-workbench{gap:var(--kw-s-space-card)}
.aw-head{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-head .kw-muted{margin:4px 0 0;max-width:64ch}
.aw-toolbar{display:flex;align-items:center;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-group{display:inline-flex;align-items:center;gap:var(--kw-s-space-inline)}
.aw-label{color:var(--kw-s-color-label-tertiary);font-size:var(--kw-s-font-caption)}
.aw-seg{display:inline-flex;gap:2px;padding:2px;background:var(--kw-s-color-surface-sunken);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.aw-seg-btn{appearance:none;border:0;background:transparent;color:var(--kw-s-color-label-secondary);font:inherit;font-size:var(--kw-s-font-label);line-height:1.4;padding:4px 10px;border-radius:calc(var(--kw-s-radius-control) - 2px);cursor:pointer}
.aw-seg-btn:hover{color:var(--kw-s-color-label-primary)}
.aw-seg-btn[aria-pressed="true"]{background:var(--kw-s-color-surface-raised);color:var(--kw-s-color-label-primary);box-shadow:0 0 0 1px var(--kw-s-color-border-l1)}
.aw-seg-btn:focus-visible{outline:none;box-shadow:var(--kw-s-color-focus-ring)}
.aw-main{display:flex;flex-direction:column;gap:var(--kw-s-space-field);min-width:0}
.aw-story-head{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-story-title{margin:0;font-size:var(--kw-s-font-label);line-height:1.4;font-weight:600}
.aw-story-desc{margin:4px 0 0;font-size:var(--kw-s-font-label);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-secondary);max-width:72ch}
.aw-meta{font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);white-space:nowrap}
.aw-stage{display:flex;align-items:flex-start;justify-content:center;gap:var(--kw-s-space-field);flex-wrap:nowrap;min-width:0;padding:var(--kw-s-space-card);background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel)}
.aw-stage.is-stack{flex-direction:column;align-items:stretch}
.aw-frame{display:flex;flex-direction:column;gap:8px;min-width:0;max-width:100%;margin:0;flex:0 0 auto}
.aw-stage.is-stack .aw-frame{flex:1 1 auto;align-items:center}
.aw-frame-cap{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-frame-cap strong{color:var(--kw-s-color-label-secondary);font-weight:600}
.aw-viewport{position:relative;overflow:hidden;border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-sunken);max-width:100%}
.aw-viewport iframe{position:absolute;left:0;top:0;border:0;transform-origin:top left;background:transparent;display:block}
.aw-unavailable{padding:var(--kw-s-space-section);text-align:center;color:var(--kw-s-color-label-secondary);border:var(--kw-s-border-hairline) dashed var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.aw-table-wrap{overflow-x:auto}
.aw-detail{gap:var(--kw-s-space-section)}
.aw-eyebrow{display:block;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);letter-spacing:.04em}
.aw-brand-hero{display:flex;align-items:center;gap:var(--kw-s-space-card);padding:var(--kw-s-space-card);background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);flex-wrap:wrap}
.aw-brand-mark{display:inline-flex;align-items:center;justify-content:center;width:52px;height:52px;flex:0 0 auto;border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);padding:10px;box-sizing:border-box}
.aw-brand-mark svg{width:100%;height:100%;display:block}
.aw-brand-id{flex:1 1 240px;min-width:0}
.aw-hero-title{margin:2px 0 4px;font-size:22px;line-height:1.3;font-weight:650}
.aw-brand-id .kw-muted{margin:0}
.aw-brand-pill{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);font-size:var(--kw-s-font-caption);font-weight:600}
.aw-detail-section{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.aw-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-section-head .kw-section-title{margin:0}
.aw-section-head .kw-muted{font-size:var(--kw-s-font-caption);margin:0}
.aw-placement-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:var(--kw-s-space-field)}
.aw-placement-card{padding:14px;background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);display:flex;flex-direction:column;gap:8px}
.aw-placement-head{display:flex;align-items:flex-start;gap:10px}
.aw-placement-head .aw-brand-mark{width:34px;height:34px;padding:7px}
.aw-placement-head>div{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-width:0}
.aw-placement-head .kw-muted,.aw-placement-card>p{font-size:var(--kw-s-font-caption);margin:0}
.aw-info-btn{position:relative;flex:0 0 auto;width:20px;height:20px;border-radius:50%;border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2);background:var(--kw-s-color-surface-raised);color:var(--kw-s-color-label-tertiary);font:inherit;font-size:11px;font-weight:700;line-height:1;cursor:help;display:inline-flex;align-items:center;justify-content:center;padding:0}
.aw-info-btn:hover,.aw-info-btn:focus-visible{color:var(--kw-s-color-label-brand);border-color:var(--kw-s-color-border-brand);outline:none}
.aw-tooltip{position:fixed;z-index:1000;max-width:320px;padding:6px 8px;border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-raised);color:var(--kw-s-color-label-primary);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2);box-shadow:0 4px 14px rgba(0,0,0,.16);font-size:var(--kw-s-font-caption);font-weight:400;line-height:1.45;text-align:left;white-space:normal;pointer-events:none}
.aw-tech-details{margin-top:4px;padding:12px 14px;border:var(--kw-s-border-hairline) dashed var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-sunken)}
.aw-tech-details summary{cursor:pointer;font-size:var(--kw-s-font-label);color:var(--kw-s-color-label-secondary);font-weight:600}
.aw-tech-details[open] summary{margin-bottom:10px}
.aw-tech-details .kw-table{margin-top:8px}
.aw-theme-head{display:flex;flex-direction:column;gap:8px}
.aw-theme-head-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.aw-theme-head-row .aw-hero-title{margin:0}
.aw-theme-count{font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-theme-prompt{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:var(--kw-s-font-caption)}
.aw-prompt-chip{border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-brand);background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);border-radius:var(--kw-s-radius-pill);padding:3px 12px;font:inherit;font-size:var(--kw-s-font-caption);cursor:copy}
.aw-prompt-chip:hover{background:var(--kw-s-color-brand-soft-hover)}
.aw-tab-row{position:relative;width:100%;background:var(--kw-s-color-surface-sunken);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel)}
.aw-tab-row.is-secondary{background:var(--kw-s-color-surface-raised)}
.aw-tab-expand,.aw-tab-nav{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:22px;height:22px;padding:0;border:0;border-radius:var(--kw-s-radius-control);background:transparent;color:var(--kw-s-color-label-tertiary);cursor:pointer}
.aw-tab-expand:hover,.aw-tab-nav:hover{background:var(--kw-s-color-bg-hover);color:var(--kw-s-color-label-primary)}
.aw-tab-expand:focus-visible,.aw-tab-nav:focus-visible{outline:none;box-shadow:var(--kw-s-color-focus-ring)}
.aw-tab-expand svg{fill:currentColor}
.aw-tab-nav{display:none}
.aw-tab-row.is-overflow .aw-tab-nav{display:inline-flex}
.aw-tab-row.at-start .aw-tab-nav.prev,.aw-tab-row.at-end .aw-tab-nav.next{visibility:hidden}
.aw-tab-track{display:flex;flex-wrap:nowrap;align-items:center;gap:2px;flex:1 1 auto;min-width:0;height:100%;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;scroll-behavior:smooth}
.aw-tab-track::-webkit-scrollbar{display:none}
.aw-tab{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;height:22px;padding:0 10px;border:0;border-radius:calc(var(--kw-s-radius-control) - 1px);background:transparent;color:var(--kw-s-color-label-secondary);font:inherit;font-size:var(--kw-s-font-label);line-height:1;white-space:nowrap;cursor:pointer}
.aw-tab:hover{color:var(--kw-s-color-label-primary)}
.aw-tab[aria-selected="true"]{background:var(--kw-s-color-surface-raised);color:var(--kw-s-color-label-primary);box-shadow:0 0 0 1px var(--kw-s-color-border-l1);font-weight:600}
.aw-tab-row.is-secondary .aw-tab[aria-selected="true"]{background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);box-shadow:0 0 0 1px var(--kw-s-color-border-brand)}
.aw-tab:focus-visible{outline:none;box-shadow:var(--kw-s-color-focus-ring)}
.aw-tab-count{font-size:11px;color:var(--kw-s-color-label-tertiary);font-weight:400}
.aw-tab[aria-selected="true"] .aw-tab-count{color:inherit;opacity:.75}
.aw-tab-popover{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:30;padding:8px;background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2);border-radius:var(--kw-s-radius-panel);box-shadow:var(--kw-s-shadow-2);max-height:280px;overflow:auto}
.aw-tab-popover[hidden]{display:none}
.aw-tab-popover-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(124px,1fr));gap:4px}
.aw-tab-pick{display:flex;align-items:center;justify-content:space-between;gap:8px;height:28px;padding:0 8px;border:0;border-radius:var(--kw-s-radius-control);background:transparent;color:var(--kw-s-color-label-secondary);font:inherit;font-size:var(--kw-s-font-label);text-align:left;white-space:nowrap;overflow:hidden;cursor:pointer}
.aw-tab-pick>span{overflow:hidden;text-overflow:ellipsis}
.aw-tab-pick>em{font-style:normal;font-size:11px;color:var(--kw-s-color-label-tertiary)}
.aw-tab-pick:hover{background:var(--kw-s-color-bg-hover);color:var(--kw-s-color-label-primary)}
.aw-tab-pick[aria-pressed="true"]{background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);font-weight:600}
.aw-tab-pick:focus-visible{outline:none;box-shadow:var(--kw-s-color-focus-ring)}
.aw-theme-panel[hidden],.aw-token-grid[hidden]{display:none}
.aw-color-panel{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.aw-color-head{font-size:var(--kw-s-font-caption)}
.aw-color-head .kw-muted{margin:0}
.aw-token-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:var(--kw-s-space-field)}
.aw-token-grid[hidden]{display:none}
.aw-token-card{display:flex;align-items:center;gap:12px;min-height:68px;padding:10px 12px;box-sizing:border-box;background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);min-width:0}
.aw-token-stage{flex:0 0 64px;width:64px;height:48px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:var(--kw-s-color-surface-sunken);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.aw-token-meta{flex:1 1 auto;min-width:0}
.aw-token-meta strong{display:block;font-size:var(--kw-s-font-label);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aw-token-color{display:block;width:100%;height:100%}
.aw-token-specimen{font-size:var(--kw-s-font-label);color:var(--kw-s-color-label-primary);white-space:nowrap}
.aw-token-font-family{font-size:15px}
.aw-token-leading{font-size:11px;text-align:left;line-height:1.2}
.aw-token-radius{display:block;width:40px;height:32px;background:var(--kw-s-color-brand-soft);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-brand)}
.aw-token-underline{text-decoration:underline}
.aw-token-track{display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:0 8px;box-sizing:border-box;overflow:hidden}
.aw-token-track.is-tall{align-items:center}
.aw-token-bar{display:block;max-width:100%;height:8px;border-radius:999px;background:var(--kw-s-color-brand-fill)}
.aw-token-box{display:block;width:44px;max-height:40px;border-radius:var(--kw-s-radius-small);background:var(--kw-s-color-brand-fill)}
.aw-token-border{display:block;width:100%;border-top:1px solid var(--kw-s-color-label-primary)}
.aw-token-shadow{display:block;width:34px;height:22px;border-radius:var(--kw-s-radius-small);background:var(--kw-s-color-surface-raised)}
.aw-token-dot{display:block;width:10px;height:10px;border-radius:50%;background:var(--kw-s-color-brand-fill);animation:aw-token-slide 700ms infinite alternate}
.aw-token-icon{display:block;max-width:32px;max-height:32px;border:2px solid var(--kw-s-color-label-secondary);border-radius:2px}
.aw-token-effect{display:block;width:36px;height:22px;border-radius:var(--kw-s-radius-small);background:repeating-linear-gradient(45deg,var(--kw-s-color-brand-fill) 0 6px,var(--kw-s-color-surface-raised) 6px 12px)}
@keyframes aw-token-slide{from{transform:translateX(-22px)}to{transform:translateX(22px)}}

/* 资产区块：事实槽的通用排版。所有资产共用同一批区块样式，新增资产只登记区块清单，不新增页面样式。 */
.aw-block{display:flex;flex-direction:column;gap:var(--kw-s-space-field);min-width:0}
.aw-block-head{display:flex;align-items:baseline;justify-content:space-between;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-block-head .kw-section-title{margin:0}
.aw-block-head .kw-muted{font-size:var(--kw-s-font-caption);margin:0}
.aw-block--identity .aw-brand-hero{align-items:flex-start}
.aw-card-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));gap:var(--kw-s-space-field)}
.aw-card{display:flex;min-width:0}
.aw-card>.aw-detail{display:flex;flex-direction:column;gap:var(--kw-s-space-inline);width:100%;padding:12px;box-sizing:border-box;background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);transition:border-color 120ms ease,box-shadow 120ms ease}
.aw-card:hover>.aw-detail{border-color:var(--kw-s-color-border-brand);box-shadow:var(--kw-s-shadow-1)}
.aw-card .aw-brand-hero{padding:0;background:none;border:0;gap:var(--kw-s-space-inline)}
.aw-card .aw-hero-title{font-size:var(--kw-s-font-label);line-height:1.35;margin:0}
.aw-card .aw-brand-id .kw-muted{font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.aw-card .aw-brand-pill{padding:2px 8px;font-size:11px}
.aw-title-link{color:inherit;text-decoration:none}
.aw-title-link:hover{color:var(--kw-s-color-label-brand)}
.aw-card-ident{align-self:flex-start;font-size:11px;color:var(--kw-s-color-label-tertiary);background:none;padding:0}
.aw-dist-sentence{margin:0;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-secondary)}
.aw-dist-bar{display:flex;gap:2px;height:6px;border-radius:999px;overflow:hidden;background:var(--kw-s-color-bg-sunken)}
.aw-dist-seg{display:block;height:100%;border-radius:2px}
.aw-dist-legend{display:flex;flex-wrap:wrap;gap:10px;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-dist-key{display:inline-flex;align-items:center;gap:4px}
.aw-dist-dot{display:inline-block;width:8px;height:8px;border-radius:50%}
.aw-dist-seg.is-provided,.aw-dist-dot.is-provided{background:var(--kw-s-color-brand-fill)}
.aw-dist-seg.is-degraded,.aw-dist-dot.is-degraded{background:var(--kw-s-color-state-warning)}
.aw-dist-seg.is-unsupported,.aw-dist-dot.is-unsupported{background:var(--kw-s-color-border-l3)}
.aw-compare{display:grid;grid-template-columns:repeat(auto-fit,minmax(248px,1fr));gap:var(--kw-s-space-field)}
.aw-compare-col{display:flex;flex-direction:column;gap:var(--kw-s-space-inline);min-width:0}
.aw-compare-head{display:flex;align-items:baseline;justify-content:space-between;gap:var(--kw-s-space-inline);flex-wrap:wrap}
.aw-compare-head strong{font-size:var(--kw-s-font-label);font-weight:600}
.aw-compare-col>p{margin:0;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body)}
.aw-sketch{margin:0;display:flex;flex-direction:column;gap:4px}
.aw-sketches{display:flex;flex-direction:column;gap:3px;padding:6px;min-height:104px;background:var(--kw-s-color-surface-sunken);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.aw-sketch-center{display:flex;flex-direction:column;gap:3px;flex:1 1 auto;min-height:0}
.aw-sketch-region{position:relative;display:flex;align-items:center;justify-content:center;gap:4px;flex:0 0 auto;min-height:16px;padding:2px 6px;box-sizing:border-box;font-size:11px;line-height:1.3;color:var(--kw-s-color-label-tertiary);background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) dashed var(--kw-s-color-border-l1);border-radius:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aw-sketch-region.is-side{flex:0 0 34%;align-self:stretch;writing-mode:horizontal-tb}
.aw-sketches:has(> .is-side){display:grid;grid-template-columns:minmax(56px,34%) 1fr;gap:3px;align-items:stretch}
.aw-sketch-region.is-content,.aw-sketch-region.is-overlay{flex:1 1 auto;min-height:44px}
.aw-sketch-region.is-drawer{flex:0 0 auto;border-style:solid}
.aw-sketch-region.is-hit{border-color:var(--kw-s-color-border-brand);border-style:solid;background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);font-weight:600}
.aw-sketch-hit{font-style:normal;font-size:10px;padding:0 4px;border-radius:999px;background:var(--kw-s-color-brand-fill);color:var(--kw-s-color-label-on-brand)}
.aw-sketch-cap{margin:0;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-tertiary)}
.aw-chain-list{display:flex;flex-direction:column;gap:6px}
.aw-chain{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:var(--kw-s-font-caption)}
.aw-chain-node{padding:3px 10px;border-radius:999px;background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);font-weight:600}
.aw-chain-node.is-target{background:var(--kw-s-color-surface-raised);color:var(--kw-s-color-label-secondary);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2)}
.aw-chain-arrow{color:var(--kw-s-color-label-tertiary)}
.aw-chain-mode{color:var(--kw-s-color-label-tertiary)}
.aw-usage{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:2px;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body)}
.aw-usage .kw-muted{font-size:inherit}
.aw-chips{display:flex;flex-wrap:wrap;gap:6px}
.aw-dep-group{display:flex;flex-direction:column;gap:4px}
.aw-dep-items{display:flex;flex-wrap:wrap;gap:4px;margin:0;font-size:var(--kw-s-font-caption)}
.aw-gaps{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:2px;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-secondary)}
.aw-specimen-group{display:flex;flex-direction:column;gap:var(--kw-s-space-inline)}
.aw-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

@media (max-width:768px){
  #page{padding:var(--kw-s-space-inline)}
  .kw-page-head .kw-actions{margin-left:0;width:100%}
  .kw-grid{grid-template-columns:1fr}
}`;
}

function clientScript(): string {
  return `
const boot = window.__KAIWU_BOOT__ || { route: 'workbench.home', layout: 'console', title: '工作台', routeIcons: {}, icons: {} };
const $ = function (sel) { return document.querySelector(sel); };
const $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
const iconSvg = function (name, size) {
  return '<svg class="kw-icon" data-size="' + (size || 'md') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#icon-' + name + '"></use></svg>';
};
const state = { tabs: [], activeId: null };

function tabIdFor(spec) { return 'local::' + spec; }
function routeIcon(spec) { return boot.routeIcons[spec.split('?')[0]] || 'home'; }
function upsertTab(spec, title) {
  const id = tabIdFor(spec);
  let tab = state.tabs.find(function (t) { return t.id === id; });
  if (!tab) { tab = { id: id, viewId: spec, title: title, iconId: routeIcon(spec), pinned: false, closable: true }; state.tabs.push(tab); }
  tab.title = title;
  tab.iconId = routeIcon(spec);
  state.activeId = id;
  return tab;
}

function renderTabs() {
  const el = $('#tabs');
  if (!el) return;
  el.innerHTML = '';
  const closeAll = $('#tab-close-all');
  if (closeAll) closeAll.hidden = state.tabs.length <= 1;
  if (state.tabs.length === 0) { el.innerHTML = '<span class="kw-hint">没有打开的视图</span>'; return; }
  state.tabs.forEach(function (t) {
    const active = t.id === state.activeId;
    const tab = document.createElement('div');
    tab.className = 'kw-tab' + (active ? ' is-active' : '');
    tab.dataset.tab = t.id;
    tab.title = t.pinned ? t.title + '（固定，不可关闭）' : t.title;
    const main = document.createElement('a');
    main.className = 'kw-tab-main';
    main.href = '#/' + t.viewId;
    if (active) main.setAttribute('aria-current', 'page');
    main.innerHTML = iconSvg(t.iconId, 'sm') + '<span class="kw-tab-name"></span>';
    main.querySelector('.kw-tab-name').textContent = t.title;
    tab.appendChild(main);
    if (!t.pinned) {
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'kw-btn is-sm is-ghost is-icon-only kw-tab-close';
      close.setAttribute('aria-label', '关闭 ' + t.title);
      close.setAttribute('title', '关闭 ' + t.title);
      close.innerHTML = iconSvg(boot.icons.close || 'x', 'xs');
      tab.appendChild(close);
    }
    el.appendChild(tab);
  });
}

function applyNavigation(navigation) {
  if (!navigation) return;
  const main = $('#nav-main');
  if (main && typeof navigation.primaryHtml === 'string') main.innerHTML = navigation.primaryHtml;
  const drawer = $('.tn-drawer-nav');
  if (drawer && typeof navigation.drawerHtml === 'string' && navigation.drawerHtml) drawer.innerHTML = navigation.drawerHtml;
  const existing = $('[data-nav-breadcrumb]');
  if (existing) {
    if (navigation.breadcrumbHtml) existing.outerHTML = navigation.breadcrumbHtml;
    else existing.remove();
  } else if (navigation.breadcrumbHtml) {
    const page = $('#page');
    if (page && page.parentElement) page.parentElement.insertAdjacentHTML('beforebegin', navigation.breadcrumbHtml);
  }
}

async function syncNavigation(routeSpec) {
  const parts = routeSpec.split('?');
  const base = parts[0] || 'workbench.home';
  const query = parts.slice(1).join('?');
  try {
    const res = await fetch('/api/navigation?route=' + encodeURIComponent(base) + (query ? '&' + query : '') + '&layout=' + encodeURIComponent(boot.layout || 'console'));
    if (!res.ok) return;
    applyNavigation(await res.json());
  } catch (err) {}
}

async function loadPage(routeSpec) {
  const parts = routeSpec.split('?');
  const base = parts[0] || 'workbench.home';
  const query = parts.slice(1).join('?');
  const res = await fetch('/api/page?route=' + encodeURIComponent(base) + (query ? '&' + query : '') + '&layout=' + encodeURIComponent(boot.layout || 'console'));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '页面加载失败');
  $('#page').innerHTML = data.html;
  initAssetWorkbench();
  initTabRows();
  document.title = (boot.docTitle || 'Kaiwu') + ' · ' + data.title;
  applyNavigation(data.navigation);
  return data;
}

async function navigate(routeSpec, opts) {
  opts = opts || {};
  let data;
  try { data = await loadPage(routeSpec); }
  catch (err) { $('#page').innerHTML = '<div class="kw-empty"><p>' + String(err.message || err) + '</p></div>'; return; }
  upsertTab(routeSpec, data.title);
  renderTabs();
  if (opts.hash !== false) history.replaceState(null, '', '#/' + routeSpec);
  closeOverlay('route');
}

function activateTab(id) {
  const tab = state.tabs.find(function (t) { return t.id === id; });
  if (!tab) return;
  state.activeId = id;
  renderTabs();
  navigate(tab.viewId);
}

function closeTab(id) {
  const idx = state.tabs.findIndex(function (t) { return t.id === id; });
  if (idx < 0) return;
  if (state.tabs[idx].pinned) return;
  state.tabs.splice(idx, 1);
  if (state.activeId === id) {
    const next = state.tabs[Math.min(idx, state.tabs.length - 1)];
    state.activeId = next ? next.id : null;
    if (next) { renderTabs(); navigate(next.viewId); return; }
    renderTabs();
    navigate('workbench.home');
    return;
  }
  renderTabs();
}

function closeAllTabs() {
  state.tabs = state.tabs.filter(function (t) { return t.pinned; });
  const next = state.tabs[state.tabs.length - 1];
  state.activeId = next ? next.id : null;
  renderTabs();
  navigate(next ? next.viewId : 'workbench.home');
}

// ---- 右浮层与拖拽改宽 ----
let lastFocus = null;
async function openOverlay(kind, resourceId, trigger) {
  const res = await fetch('/api/overlay?kind=' + encodeURIComponent(kind) + '&resourceId=' + encodeURIComponent(resourceId));
  const data = await res.json();
  $('#overlay-title').textContent = data.title || '详情';
  $('#overlay-body').innerHTML = data.html || '';
  const el = $('#overlay');
  el.hidden = false;
  lastFocus = trigger || document.activeElement;
  $('#overlay-close').focus();
}
function closeOverlay(reason) {
  const el = $('#overlay');
  if (el.hidden) return;
  el.hidden = true;
  const target = lastFocus;
  lastFocus = null;
  if (reason !== 'route' && target && typeof target.focus === 'function') target.focus();
}
// ---- 事件委托：导航折叠/跳转、浮层入口 ----
document.addEventListener('click', function (e) {
  const trigger = e.target.closest ? e.target.closest('[data-overlay-kind]') : null;
  if (trigger) { openOverlay(trigger.dataset.overlayKind, trigger.dataset.resourceId, trigger); }
});
document.addEventListener('submit', async function (e) {
  const form = e.target && e.target.closest ? e.target.closest('form[data-kw-post]') : null;
  if (!form) return;
  e.preventDefault();
  e.stopPropagation();
  const errorEl = form.querySelector('.kw-form-error');
  if (errorEl) errorEl.textContent = '';
  const body = new URLSearchParams();
  new FormData(form).forEach(function (value, key) { body.append(key, String(value)); });
  try {
    const res = await fetch(form.getAttribute('action'), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body
    });
    const data = await res.json();
    if (!res.ok || data.error || data.ok === false) throw new Error(data.error || '操作失败');
    if (data.route) await navigate(data.route);
  } catch (err) {
    if (errorEl) errorEl.textContent = String(err.message || err);
  }
});
const overlayClose = $('#overlay-close');
if (overlayClose) overlayClose.addEventListener('click', function () { closeOverlay('button'); });
document.addEventListener('kw:overlay-close', function () { closeOverlay('escape'); });
document.addEventListener('kw:tabs-close', function (e) { if (e.detail && e.detail.id) closeTab(e.detail.id); });
document.addEventListener('kw:tabs-close-all', function () { closeAllTabs(); });
window.addEventListener('hashchange', function () {
  const spec = location.hash.replace(/^#\\//, '');
  const active = state.tabs.find(function (t) { return t.id === state.activeId; });
  if (spec && spec !== (active || {}).viewId) navigate(spec, { hash: false });
});

// ---- 资产体验中心：应用内工作台（六层分类 / 故事 / 多端 / 主题，URL 与当前标签原位同步） ----
var assetWorkbenches = [];
function awEsc(value) {
  return String(value).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch; });
}
function awKey(asset, storyId) { return asset + '::' + storyId; }
function awSpec(st) {
  return 'assets.catalog?asset=' + encodeURIComponent(st.asset) + '&story=' + encodeURIComponent(st.story) + '&ends=' + encodeURIComponent(st.ends) + '&theme=' + encodeURIComponent(st.theme);
}
function initAssetWorkbench() {
  var root = $('[data-aw-root]');
  if (!root || root.dataset.awReady === '1') return;
  var cfgEl = root.querySelector('#aw-config');
  if (!cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent || '{}'); } catch (err) { return; }
  if (!cfg.default || !cfg.stories) return;
  var st = { asset: cfg.default.asset, story: cfg.default.story, ends: cfg.default.ends, theme: cfg.default.theme };
  var story = cfg.stories[awKey(st.asset, st.story)];
  if (!story) return;
  root.dataset.awReady = '1';

  function normalize() {
    story = cfg.stories[awKey(st.asset, st.story)];
    if (!story) return;
    if (story.themes.indexOf(st.theme) < 0) st.theme = story.defaultTheme || story.themes[0] || 'light';
    var endIds = story.ends.map(function (e) { return e.id; });
    if (endIds.length === 1) st.ends = endIds[0];
    else if (st.ends !== 'all' && endIds.indexOf(st.ends) < 0) st.ends = 'all';
  }
  function syncLocation() {
    var spec = awSpec(st);
    try { history.replaceState(null, '', '#/' + spec); } catch (err) {}
    syncNavigation(spec);
    var active = state.tabs.find(function (t) { return t.id === state.activeId; });
    if (!active) return;
    var nextId = tabIdFor(spec);
    if (active.id === nextId && active.viewId === spec) return;
    state.tabs = state.tabs.filter(function (t) { return t.id === active.id || t.id !== nextId; });
    active.id = nextId;
    active.viewId = spec;
    active.iconId = routeIcon(spec);
    state.activeId = nextId;
    renderTabs();
  }
  function renderControls() {
    var endBox = root.querySelector('[data-aw-end-modes]');
    var themeBox = root.querySelector('[data-aw-themes]');
    if (endBox) {
      var html = '';
      if (story.ends.length > 1) html += '<button type="button" class="aw-seg-btn" data-aw-end-mode="all" aria-pressed="' + (st.ends === 'all') + '">并排</button>';
      story.ends.forEach(function (end) {
        html += '<button type="button" class="aw-seg-btn" data-aw-end-mode="' + awEsc(end.id) + '" aria-pressed="' + (st.ends === end.id) + '">' + awEsc(end.label) + '</button>';
      });
      endBox.innerHTML = html;
    }
    if (themeBox) {
      themeBox.innerHTML = story.themes.map(function (theme) {
        return '<button type="button" class="aw-seg-btn" data-aw-theme="' + awEsc(theme) + '" aria-pressed="' + (st.theme === theme) + '">' + (theme === 'light' ? '浅色' : '深色') + '</button>';
      }).join('');
    }
  }
  function syncHeader() {
    var catalog = (cfg.catalogs || {})[st.asset] || {};
    var titleEl = root.querySelector('[data-aw-story-title]');
    var descEl = root.querySelector('[data-aw-story-desc]');
    var metaEl = root.querySelector('[data-aw-story-meta]');
    if (titleEl) titleEl.textContent = story.title;
    if (descEl) descEl.textContent = story.description || '';
    if (metaEl) metaEl.innerHTML = awEsc(catalog.title || st.asset) + ' v' + awEsc(catalog.version || '') + ' · <code>' + awEsc(st.story) + '</code>';
  }
  function layout() {
    var stage = root.querySelector('[data-aw-stage]');
    if (!stage || !stage.isConnected) return;
    var frames = Array.prototype.slice.call(stage.querySelectorAll('.aw-frame'));
    if (!frames.length) return;
    var cs = window.getComputedStyle(stage);
    var availW = stage.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
    if (availW <= 0) return;
    var gap = parseFloat(cs.columnGap || cs.gap || '16') || 16;
    var multi = frames.length > 1;
    var stack = multi && availW < 640;
    stage.classList.toggle('is-stack', stack);
    var totalW = 0;
    frames.forEach(function (frame) {
      var vp = frame.querySelector('.aw-viewport');
      if (vp) totalW += Number(vp.dataset.awW || 0);
    });
    frames.forEach(function (frame) {
      var vp = frame.querySelector('.aw-viewport');
      var iframe = vp ? vp.querySelector('iframe') : null;
      if (!vp || !iframe) return;
      var w = Number(vp.dataset.awW || iframe.width || 0);
      var h = Number(vp.dataset.awH || iframe.height || 0);
      if (!w || !h) return;
      var scale;
      if (stack) scale = Math.min((availW - 4) / w, 760 / h, 1);
      else if (multi) scale = Math.min((availW - gap * (frames.length - 1)) / totalW, 1);
      else scale = Math.min((availW - 4) / w, 760 / h, 1);
      vp.style.width = Math.max(1, Math.round(w * scale)) + 'px';
      vp.style.height = Math.max(1, Math.round(h * scale)) + 'px';
      iframe.style.transform = 'scale(' + scale + ')';
    });
  }
  function renderStage() {
    var wrap = root.querySelector('[data-aw-stage-wrap]');
    if (!wrap) return;
    var catalog = (cfg.catalogs || {})[st.asset] || {};
    var title = (catalog.title || st.asset) + ' · ' + (story.title || st.story);
    if (catalog.renderable === false) {
      wrap.innerHTML = '<div class="aw-unavailable">' + awEsc(catalog.diagnostic || '暂无预览渲染器') + '</div>';
      return;
    }
    var ends = st.ends === 'all' ? story.ends : story.ends.filter(function (e) { return e.id === st.ends; });
    if (!ends.length) ends = story.ends;
    var frames = ends.map(function (end) {
      var src = (story.previewUrls[st.theme] && story.previewUrls[st.theme][end.id]) || story.previewUrl || '';
      return '<figure class="aw-frame" data-aw-frame="' + awEsc(end.id) + '">' +
        '<figcaption class="aw-frame-cap"><strong>' + awEsc(end.label) + '</strong><span>' + end.width + '&times;' + end.height + '</span></figcaption>' +
        '<div class="aw-viewport" data-aw-w="' + end.width + '" data-aw-h="' + end.height + '"><iframe src="' + awEsc(src) + '" width="' + end.width + '" height="' + end.height + '" title="' + awEsc(title + ' · ' + end.label) + '" loading="eager"></iframe></div></figure>';
    }).join('');
    wrap.innerHTML = '<div class="aw-stage' + (st.ends === 'all' && ends.length > 1 ? ' is-multi' : '') + '" data-aw-stage>' + frames + '</div>';
    layout();
  }
  function applyAll() { normalize(); renderControls(); syncHeader(); renderStage(); syncLocation(); }

  root.addEventListener('click', function (e) {
    var target = e.target && e.target.closest ? e.target.closest('[data-aw-story], [data-aw-end-mode], [data-aw-theme], [data-aw-refresh]') : null;
    if (!target || !root.contains(target)) return;
    if (target.hasAttribute('data-aw-story')) {
      st.asset = target.getAttribute('data-aw-asset') || st.asset;
      st.story = target.getAttribute('data-aw-story') || st.story;
      var next = cfg.stories[awKey(st.asset, st.story)];
      if (!next) return;
      st.ends = next.ends.length === 1 ? next.ends[0].id : 'all';
      st.theme = next.themes.indexOf(st.theme) >= 0 ? st.theme : (next.defaultTheme || next.themes[0] || 'light');
      applyAll();
      return;
    }
    if (target.hasAttribute('data-aw-end-mode')) {
      var mode = target.getAttribute('data-aw-end-mode');
      if (mode === 'all' || story.ends.some(function (end) { return end.id === mode; })) { st.ends = mode; applyAll(); }
      return;
    }
    if (target.hasAttribute('data-aw-theme')) {
      var theme = target.getAttribute('data-aw-theme');
      if (story.themes.indexOf(theme) >= 0) { st.theme = theme; applyAll(); }
      return;
    }
    if (target.hasAttribute('data-aw-refresh')) { renderStage(); return; }
  });
  assetWorkbenches.push({ root: root, layout: layout });
  normalize();
  layout();
  syncNavigation(awSpec(st));
}
window.addEventListener('resize', function () {
  assetWorkbenches = assetWorkbenches.filter(function (item) { return item.root && item.root.isConnected; });
  assetWorkbenches.forEach(function (item) { try { item.layout(); } catch (err) {} });
});

// ---- 主题：驾驶舱顶栏动作之一 ----
const themeBtn = $('[data-top-action="theme"]');
const themeUse = themeBtn ? themeBtn.querySelector('use') : null;
const themeLabel = themeBtn ? themeBtn.querySelector('.kw-toolbar-label') : null;
function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'cockpit-dark' : 'cockpit';
  if (themeUse) themeUse.setAttribute('href', '#icon-' + (dark ? (boot.icons.themeLight || 'sun') : (boot.icons.themeDark || 'moon')));
  if (themeLabel) themeLabel.textContent = dark ? '浅色' : '深色';
  if (themeBtn) {
    themeBtn.setAttribute('aria-pressed', String(dark));
    themeBtn.setAttribute('aria-label', dark ? '切换到浅色主题' : '切换到深色主题');
    themeBtn.setAttribute('title', dark ? '切换到浅色主题' : '切换到深色主题');
  }
}
let savedTheme = 'cockpit';
try { savedTheme = localStorage.getItem('kaiwu.theme') || 'cockpit'; } catch (err) {}
applyTheme(savedTheme === 'cockpit-dark');
if (themeBtn) themeBtn.addEventListener('click', function () {
  const dark = document.documentElement.dataset.theme !== 'cockpit-dark';
  applyTheme(dark);
  try { localStorage.setItem('kaiwu.theme', dark ? 'cockpit-dark' : 'cockpit'); } catch (err) {}
});

// ---- 详情页技术参数悬浮提示：悬停 / 聚焦 / 点按均可在视口内显示 ----
(function () {
  var tip = null;
  function hideTip() { if (tip && tip.parentNode) tip.parentNode.removeChild(tip); tip = null; }
  function showTip(target) {
    var text = target && target.getAttribute ? target.getAttribute('data-tip') : '';
    if (!text) return;
    hideTip();
    tip = document.createElement('div');
    tip.className = 'aw-tooltip';
    tip.setAttribute('role', 'tooltip');
    tip.textContent = text;
    document.body.appendChild(tip);
    var rect = target.getBoundingClientRect();
    var tipRect = tip.getBoundingClientRect();
    var host = target.closest ? target.closest('.kw-center') : null;
    var bounds = host ? host.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    var left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(bounds.left + 8, Math.min(left, bounds.right - tipRect.width - 8));
    var top = rect.bottom + 8;
    if (top + tipRect.height > bounds.bottom - 8) top = Math.max(bounds.top + 8, rect.top - tipRect.height - 8);
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }
  document.addEventListener('mouseover', function (e) { var t = e.target && e.target.closest ? e.target.closest('.aw-tip') : null; if (t) showTip(t); });
  document.addEventListener('mouseout', function (e) { var t = e.target && e.target.closest ? e.target.closest('.aw-tip') : null; if (t) hideTip(); });
  document.addEventListener('focusin', function (e) { var t = e.target && e.target.closest ? e.target.closest('.aw-tip') : null; if (t) showTip(t); });
  document.addEventListener('focusout', function (e) { var t = e.target && e.target.closest ? e.target.closest('.aw-tip') : null; if (t) hideTip(); });
  window.addEventListener('scroll', hideTip, true);
})();
var tabRowsResizeBound = false;
function closeTabPopovers(except) {
  document.querySelectorAll('[data-tab-row]').forEach(function (row) {
    if (row === except) return;
    var pop = row.querySelector('[data-tab-popover]');
    if (pop) pop.hidden = true;
    var expand = row.querySelector('[data-tab-expand]');
    if (expand) expand.setAttribute('aria-expanded', 'false');
  });
}
function buildTabPopover(row) {
  var pop = row.querySelector('[data-tab-popover]');
  if (!pop) return;
  var html = '<div class="aw-tab-popover-grid">';
  row.querySelectorAll('.aw-tab-track .aw-tab').forEach(function (btn) {
    var active = btn.getAttribute('aria-selected') === 'true';
    var count = btn.getAttribute('data-tab-count');
    html += '<button type="button" class="aw-tab-pick" data-tab-pick="' + awEsc(btn.getAttribute('data-tab-value') || '') + '" aria-pressed="' + active + '"><span>' + awEsc(btn.getAttribute('data-tab-label') || '') + '</span>' + (count ? '<em>' + awEsc(count) + '</em>' : '') + '</button>';
  });
  html += '</div>';
  pop.innerHTML = html;
}
function toggleTabPopover(row) {
  var pop = row.querySelector('[data-tab-popover]');
  if (!pop) return;
  var willOpen = pop.hidden;
  closeTabPopovers(row);
  if (!willOpen) {
    pop.hidden = true;
    var expand = row.querySelector('[data-tab-expand]');
    if (expand) expand.setAttribute('aria-expanded', 'false');
    return;
  }
  buildTabPopover(row);
  pop.hidden = false;
  var trigger = row.querySelector('[data-tab-expand]');
  if (trigger) trigger.setAttribute('aria-expanded', 'true');
}
function selectTab(row, value) {
  var chosen = null;
  row.querySelectorAll('.aw-tab-track .aw-tab').forEach(function (btn) {
    var on = btn.getAttribute('data-tab-value') === value;
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    if (on) chosen = btn;
  });
  var group = row.getAttribute('data-tab-row') || '';
  document.querySelectorAll('[data-tab-panel="' + group + '"]').forEach(function (panel) {
    panel.hidden = panel.getAttribute('data-tab-value') !== value;
  });
  var pop = row.querySelector('[data-tab-popover]');
  if (pop) pop.hidden = true;
  var expand = row.querySelector('[data-tab-expand]');
  if (expand) expand.setAttribute('aria-expanded', 'false');
  if (chosen && chosen.scrollIntoView) chosen.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  window.requestAnimationFrame(syncTabRows);
}
function syncTabRows() {
  document.querySelectorAll('[data-tab-row]').forEach(function (row) {
    var track = row.querySelector('[data-tab-track]');
    if (!track) return;
    var over = track.scrollWidth > track.clientWidth + 2;
    row.classList.toggle('is-overflow', over);
    row.classList.toggle('at-start', track.scrollLeft <= 2);
    row.classList.toggle('at-end', track.scrollLeft + track.clientWidth >= track.scrollWidth - 2);
  });
}
function initTabRows() {
  document.querySelectorAll('[data-tab-row]').forEach(function (row) {
    if (row.__tabReady) return;
    row.__tabReady = true;
    var track = row.querySelector('[data-tab-track]');
    if (track) track.addEventListener('scroll', function () {
      window.requestAnimationFrame(syncTabRows);
    }, { passive: true });
  });
  window.requestAnimationFrame(syncTabRows);
  if (!tabRowsResizeBound) {
    tabRowsResizeBound = true;
    window.addEventListener('resize', function () {
      window.requestAnimationFrame(syncTabRows);
    });
  }
}
document.addEventListener('click', function (e) {
  var target = e.target && e.target.closest ? e.target : null;
  if (!target) return;
  var expand = target.closest('[data-tab-expand]');
  if (expand) {
    toggleTabPopover(expand.closest('[data-tab-row]'));
    return;
  }
  var navBtn = target.closest('[data-tab-nav]');
  if (navBtn) {
    var navRow = navBtn.closest('[data-tab-row]');
    var track = navRow ? navRow.querySelector('[data-tab-track]') : null;
    var dir = Number(navBtn.getAttribute('data-tab-nav') || '1');
    if (track) track.scrollBy({ left: dir * Math.max(160, Math.round(track.clientWidth * 0.75)), behavior: 'smooth' });
    return;
  }
  var pick = target.closest('[data-tab-pick]');
  if (pick) {
    selectTab(pick.closest('[data-tab-row]'), pick.getAttribute('data-tab-pick') || '');
    return;
  }
  var tab = target.closest('.aw-tab-track .aw-tab');
  if (tab) {
    var row = tab.closest('[data-tab-row]');
    closeTabPopovers(null);
    if (tab.getAttribute('aria-selected') === 'true') { toggleTabPopover(row); return; }
    selectTab(row, tab.getAttribute('data-tab-value') || '');
    return;
  }
  if (!target.closest('[data-tab-row]')) closeTabPopovers(null);
  var copy = target.closest('[data-copy-prompt]');
  if (copy) {
    var text = copy.getAttribute('data-copy-prompt') || '';
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(function () {});
    var old = copy.textContent;
    copy.textContent = '已复制';
    window.setTimeout(function () { copy.textContent = old; }, 1200);
  }
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') { closeTabPopovers(null); return; }
  var tab = e.target && e.target.closest ? e.target.closest('.aw-tab-track .aw-tab') : null;
  if (!tab) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
  var row = tab.closest('[data-tab-row]');
  var btns = Array.prototype.slice.call(row.querySelectorAll('.aw-tab-track .aw-tab'));
  var idx = btns.indexOf(tab);
  if (idx < 0) return;
  var next = e.key === 'Home' ? 0 : e.key === 'End' ? btns.length - 1 : (idx + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length;
  e.preventDefault();
  var nextBtn = btns[next];
  if (!nextBtn) return;
  selectTab(row, nextBtn.getAttribute('data-tab-value') || '');
  nextBtn.focus();
});

const initialHash = location.hash && location.hash.indexOf('#/') === 0 ? location.hash.slice(2) : '';
const initialSpec = initialHash || boot.route;
if (initialSpec === boot.route) {
  upsertTab(initialSpec, boot.title);
  renderTabs();
  initAssetWorkbench();
  initTabRows();
} else {
  navigate(initialSpec, { hash: false });
}
`;
}

export interface NavigationFragment {
  primaryHtml: string;
  drawerHtml: string;
  breadcrumbHtml: string;
  local: boolean;
}

function targetHref(target: NavigationTarget | undefined): string | undefined {
  return target ? `#/${navigationTargetSpec(target)}` : undefined;
}

function toConsoleNavButton(node: ResolvedNavigationNode, fallbackIcon = 'box'): ConsoleNavButton {
  const target = node.target;
  const href = targetHref(target);
  return {
    id: node.id,
    routeId: target?.routeId ?? '',
    ...(href === undefined ? {} : { href }),
    label: node.labelKey,
    iconId: node.iconId ?? fallbackIcon,
    active: node.active,
    state: node.state,
    expanded: node.expanded,
    ...(node.subtitle === undefined ? {} : { subtitle: node.subtitle }),
    ...(node.badge === undefined ? {} : { badge: node.badge }),
    ...(node.children === undefined ? {} : { children: node.children.map((child) => toConsoleNavButton(child, node.iconId ?? fallbackIcon)) }),
  };
}

function toConsoleNavSections(sections: readonly ResolvedNavigationSection[]): ConsoleNavSection[] {
  return sections.map((section) => ({
    id: section.id,
    ...(section.labelKey === undefined ? {} : { label: section.labelKey }),
    system: section.role === 'utility',
    items: section.items.map((item) => toConsoleNavButton(item)),
  }));
}

function toTopnavNavItem(node: ResolvedNavigationNode, fallbackIcon = 'box'): TopnavNavItem {
  const target = node.target;
  const href = targetHref(target);
  return {
    id: node.id,
    routeId: target?.routeId ?? '',
    ...(href === undefined ? {} : { href }),
    label: node.labelKey,
    iconId: node.iconId ?? fallbackIcon,
    ...(node.active ? { active: true } : {}),
    state: node.state,
    ...(node.badge === undefined ? {} : { badge: node.badge }),
    ...(node.children === undefined ? {} : { children: node.children.map((child) => toTopnavNavItem(child, node.iconId ?? fallbackIcon)) }),
  };
}

function toTopnavNavSections(sections: readonly ResolvedNavigationSection[]): TopnavNavSection[] {
  return sections.map((section) => ({
    id: section.id,
    ...(section.labelKey === undefined ? {} : { label: section.labelKey }),
    system: section.role === 'utility',
    items: section.items.map((item) => toTopnavNavItem(item)),
  }));
}

function toNavContext(view: NavigationResolution): ConsoleNavContext | undefined {
  if (view.root.mode !== 'local') return undefined;
  const backHref = targetHref(view.root.backTarget);
  return {
    title: view.root.labelKey ?? '',
    ...(view.root.iconId === undefined ? {} : { iconId: view.root.iconId }),
    ...(backHref === undefined ? {} : { backHref, backLabel: '返回' }),
    breadcrumb: view.breadcrumb.map((item) => {
      const href = targetHref(item.target);
      return {
        label: item.labelKey,
        ...(href === undefined ? {} : { href }),
        current: item.current,
      };
    }),
  };
}

function collectNavIconIds(sections: readonly ResolvedNavigationSection[]): string[] {
  const ids: string[] = [];
  const visit = (node: ResolvedNavigationNode): void => {
    if (node.iconId) ids.push(node.iconId);
    for (const child of node.children ?? []) visit(child);
  };
  for (const section of sections) for (const item of section.items) visit(item);
  return ids;
}

function assertNavigationReady(layoutId: string, frontendDir: string, view: NavigationResolution): void {
  const capabilities = loadNavigationCapabilities(layoutId, frontendDir);
  if (!capabilities) throw new Error(`布局 ${layoutId} 缺少有效的 appearance/navigation.json（kaiwu.navigation-layout/1）`);
  const preflight = preflightNavigation(capabilities, view);
  if (!preflight.ok) throw new Error(`布局 ${layoutId} 无法承载当前导航：${preflight.diagnostics.map((item) => item.message).join('；')}`);
}

/** 按当前路由与参数解析导航，并生成目标布局的导航 DOM 片段（首屏与客户端切换共用）。 */
export function renderNavigationUpdate(
  ctx: AppContext,
  layoutId: string,
  routeId: string,
  params: Readonly<Record<string, string>> | undefined,
  frontendDir: string = DEFAULT_FRONTEND_DIR,
): NavigationFragment {
  const view = appNavigation(ctx, { routeId, ...(params === undefined ? {} : { params }) });
  assertNavigationReady(layoutId, frontendDir, view);
  const iconForShell = (iconId: string, iconOptions?: { size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }): string => renderIcon(iconId, {
    ...(iconOptions?.size === undefined ? {} : { size: iconOptions.size }),
    ...(iconOptions?.className === undefined ? {} : { className: iconOptions.className }),
    frontendDir,
  });
  const context = toNavContext(view);
  // 全局主导航已有树形导航高亮与标签页定位，不再在内容区顶部重复面包屑；只有局部导航（换根）才需要路径补位。
  const breadcrumbContext = view.root.mode !== 'local' || view.breadcrumb.length === 0 ? undefined : {
    title: view.root.labelKey ?? '',
    ...(view.root.iconId === undefined ? {} : { iconId: view.root.iconId }),
    breadcrumb: view.breadcrumb.map((item) => {
      const href = targetHref(item.target);
      return {
        label: item.labelKey,
        ...(href === undefined ? {} : { href }),
        current: item.current,
      };
    }),
  };
  if (layoutId === 'console') {
    const sections = toConsoleNavSections(view.sections);
    const contextHtml = context ? renderConsoleNavContext(context, iconForShell) : '';
    return {
      primaryHtml: contextHtml + renderConsoleNavSections(sections, iconForShell),
      drawerHtml: '',
      // Console 局部导航的路径已在侧栏上下文块里展示；内容区不再插入一行面包屑。
      breadcrumbHtml: '',
      local: context !== undefined,
    };
  }
  if (layoutId === 'topnav') {
    const sections = toTopnavNavSections(view.sections);
    return {
      primaryHtml: renderTopnavNav(sections, iconForShell, context),
      drawerHtml: renderTopnavDrawerNav(sections, iconForShell, context),
      breadcrumbHtml: renderTopnavBreadcrumb(breadcrumbContext, iconForShell),
      local: context !== undefined,
    };
  }
  throw new Error(`布局 ${layoutId} 缺少导航片段装配适配器`);
}

export interface RenderShellOptions {
  routeId?: string;
  /** 路由参数（与前端 hash 路由一致），用于局部导航根与激活项解析。 */
  params?: Readonly<Record<string, string>>;
  /** 项目选择的应用外壳布局 id；缺省 console。必须是已注册且可装配的布局资产。 */
  layoutId?: string;
  /** 发布包资源根下的 platform/frontend 或开发态 ../frontend；缺省按开发态定位。 */
  frontendDir?: string;
}

/** 渲染唯一 Kaiwu 应用文档：布局资产提供物理结构，应用提供统一导航视图与页面。 */
export function renderShellDocument(ctx: AppContext, options: RenderShellOptions = {}): string {
  const registry = appRegistry();
  const frontendDir = options.frontendDir ?? DEFAULT_FRONTEND_DIR;
  const layoutId = options.layoutId ?? 'console';
  // 组合根在渲染前加载目标布局槽位声明并对当前模块/页面需求预检；不满足明确失败，不做静默降级。
  const shellLayout = assertShellReady(appShellProfile(layoutId), frontendDir, layoutId);
  const sideSlots = regionSlots(shellLayout, 'side', 'desktop');
  const headerSlots = regionSlots(shellLayout, 'header', 'desktop');
  const requested = options.routeId;
  const routeId = requested && registry.routes.has(requested) ? requested : defaultRouteId();
  const navView = appNavigation(ctx, { routeId, ...(options.params === undefined ? {} : { params: options.params }) });
  assertNavigationReady(layoutId, frontendDir, navView);
  const navContext = toNavContext(navView);
  const page = renderRoute(ctx, routeId, options.params);
  const workspaceName = ctx.workspace?.name ?? '未打开工作区';
  const projectCount = (ctx.workspace?.members ?? []).filter((member) => member.kind === 'project').length;
  const summary = bottomStatus(ctx);
  const activeRouteDef = registry.routes.get(routeId);
  const activeIconId = activeRouteDef?.iconId ?? 'home';
  const routeIcons: Record<string, string> = {};
  for (const [id, route] of registry.routes) routeIcons[id] = resolveAppIconName(route.iconId ?? 'home', frontendDir);
  const boot = {
    route: routeId,
    layout: layoutId,
    title: page.title,
    docTitle: 'Kaiwu',
    routeIcons,
    icons: {
      menu: resolveAppIconName('menu', frontendDir),
      panelLeft: resolveAppIconName('panel-left', frontendDir),
      panelLeftOpen: resolveAppIconName('panel-left-open', frontendDir),
      themeDark: resolveAppIconName('moon', frontendDir),
      themeLight: resolveAppIconName('sun', frontendDir),
      close: resolveAppIconName('x', frontendDir),
    },
  };
  const brand = ctx.projection.brand;
  const projectSwitcherLabel = brand.projectSwitcherLabel ?? brand.fullName;
  const railTitle = brand.railTitle ?? projectSwitcherLabel;
  const projectSwitcher = { label: projectSwitcherLabel, iconId: brand.markIconId, href: `#/${brand.homeRoute ?? 'workspace.overview'}` };
  const accountMenuItems: ConsoleAccountMenuItem[] = [
    { id: 'workspace', label: '工作空间', href: '#/workspace.overview' },
    { id: 'projects', label: '我的项目', href: '#/projects.list' },
  ];
  const topActions: ConsoleTopAction[] = [{ id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false }];
  const spriteIds = [
    ...SHELL_ICON_NAMES,
    'box',
    'folder',
    'file-text',
    ...topActions.flatMap((item) => (item.iconId ? [item.iconId] : [])),
    'layout-grid',
    ...collectNavIconIds(navView.sections),
    ...summary.items.map((item) => item.iconId),
    ...registry.routes.values().map((route) => route.iconId ?? 'home'),
  ];
  const spriteHtml = renderIconSprite(spriteIds, frontendDir);
  const iconForShell = (iconId: string, iconOptions?: { size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }): string => renderIcon(iconId, {
    ...(iconOptions?.size === undefined ? {} : { size: iconOptions.size }),
    ...(iconOptions?.className === undefined ? {} : { className: iconOptions.className }),
    frontendDir,
  });
  const stylesheets = layoutStylesheets(layoutId);

  if (layoutId === 'console') {
    const primaryNavBoundToSide = sideSlots.some((entry) => entry.slot === 'primary-nav');
    if (!primaryNavBoundToSide) throw new Error(`布局 ${layoutId} 的声明未把 primary-nav 绑定到 side，不能装配侧栏主导航`);
    const navSections: ConsoleNavSection[] = toConsoleNavSections(navView.sections);
    const initialTabState = openTab({ tabs: [], activeId: null }, { viewId: routeId, title: page.title, contextKey: 'local', iconId: activeIconId });
    const tabs: ConsoleTabView[] = initialTabState.tabs.map((tab) => ({
      id: tab.id,
      viewId: tab.viewId,
      title: tab.title,
      ...(tab.iconId === undefined ? {} : { iconId: tab.iconId }),
      pinned: tab.pinned,
      active: tab.id === initialTabState.activeId,
    }));
    return renderConsoleShell({
      appTitle: brand.fullName,
      documentTitle: brand.internationalName,
      workspaceName,
      projectCount,
      railTitle,
      railSwitcher: projectSwitcher,
      accountName: '本地用户',
      accountSubtitle: 'Local · 仅本机',
      accountInitial: '本',
      accountMenuItems,
      navSections,
      ...(navContext === undefined ? {} : { navContext }),
      topActions,
      pageTitle: page.title,
      pageHtml: page.html,
      tabs,
      statuses: summary.items.map((item) => ({ level: item.level, stale: item.stale, iconId: item.iconId, label: item.label, detail: item.detail })),
      stylesheets,
      spriteHtml,
      appCss: appCss(),
      boot,
      clientScript: clientScript(),
    }, iconForShell);
  }

  if (layoutId === 'topnav') {
    const primaryNavBoundToHeader = headerSlots.some((entry) => entry.slot === 'primary-nav');
    if (!primaryNavBoundToHeader) throw new Error(`布局 ${layoutId} 的声明未把 primary-nav 绑定到 header，不能装配顶栏主导航`);
    const topnavSections: TopnavNavSection[] = toTopnavNavSections(navView.sections);
    const topnavActions: TopnavTopAction[] = topActions.map((item) => ({
      id: item.id,
      label: item.label,
      ...(item.iconId === undefined ? {} : { iconId: item.iconId }),
      ...(item.keep === undefined ? {} : { keep: item.keep }),
      ...(item.pressed === undefined ? {} : { pressed: item.pressed }),
    }));
    const topnavAccountItems: TopnavAccountMenuItem[] = accountMenuItems.map((item) => ({
      id: item.id,
      label: item.label,
      ...(item.href === undefined ? {} : { href: item.href }),
      ...(item.danger === undefined ? {} : { danger: item.danger }),
    }));
    return renderTopnavShell({
      appTitle: brand.fullName,
      documentTitle: brand.internationalName,
      workspaceName,
      projectCount,
      projectTitle: railTitle,
      projectSwitcher,
      accountName: '本地用户',
      accountSubtitle: 'Local · 仅本机',
      accountInitial: '本',
      accountMenuItems: topnavAccountItems,
      navSections: topnavSections,
      ...(navContext === undefined ? {} : { navContext }),
      topActions: topnavActions,
      pageTitle: page.title,
      pageHtml: page.html,
      stylesheets,
      spriteHtml,
      appCss: appCss(),
      boot,
      clientScript: clientScript(),
    }, iconForShell);
  }

  throw new Error(`布局 ${layoutId} 已通过槽位预检，但缺少统一应用装配适配器`);
}
