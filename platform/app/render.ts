/** 统一应用骨架渲染（第二层）：唯一 Shell 文档，五区结构与模块内容全部由注册表装配。
 *  外观、几何与图标只消费 `platform/frontend` 的驾驶舱资产栈（cockpit-tokens → cockpit-theme → base-primitives → svg-icons → console/shell.css）；
 *  Shell 结构由 console 布局 React 绑定装配；本文件不定义第二套壳样式，只保留页面内容区（模块 HTML）的排版类；资产体验中心样式也在此收口。 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { esc } from './html.ts';
import { layoutStylesheets } from './assets.ts';
import { DEFAULT_FRONTEND_DIR, renderIcon, renderIconSprite, resolveAppIconName } from './icons.ts';
import { appNavigation, appRegistry, appShellProfile, bottomStatus, defaultRouteId, renderRoute } from './registry.ts';
import { assertShellReady, loadNavigationCapabilities, regionSlots } from './shell.ts';
import {
  type ConsoleAccountMenuItem,
  type ConsoleNavButton,
  type ConsoleNavContext,
  type ConsoleNavSection,
  type ConsoleTabView,
  type ConsoleTopAction,
} from '../frontend/layouts/console/src/assembly.ts';
import {
  type TopnavAccountMenuItem,
  type TopnavNavContext,
  type TopnavNavItem,
  type TopnavNavSection,
  type TopnavTopAction,
} from '../frontend/layouts/topnav/src/assembly.ts';
import { createConsoleShellBinding } from '../frontend/layouts/console/src/bindings/react.ts';
import { consoleShellRuntimeScript } from '../frontend/layouts/console/src/runtime.ts';
import { createTopnavShellBinding } from '../frontend/layouts/topnav/src/bindings/react.ts';
import { topnavShellRuntimeScript } from '../frontend/layouts/topnav/src/assembly.ts';
import { openTab } from '../frontend/layouts/console/src/tabs.ts';
import { TABS_RUNTIME } from '../frontend/components/tabs/index.ts';
import { CASCADE_DROPDOWN_RUNTIME } from '../frontend/components/cascade-dropdown/index.ts';
import { SELECT_RUNTIME } from '../frontend/components/select/index.ts';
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
.kw-dl{display:grid;grid-template-columns:max-content 1fr;gap:var(--kw-s-space-field) var(--kw-s-space-card);margin:0;font-size:var(--kw-s-font-label)}
.kw-dl dt{color:var(--kw-s-color-label-secondary)}
.kw-dl dd{margin:0;word-break:break-all}
.kw-form{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.kw-form-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:var(--kw-s-space-field)}
.kw-form-error{min-height:1em;margin:0;color:var(--kw-s-color-state-danger);font-size:var(--kw-s-font-label)}
.kw-toast-region{position:fixed;right:var(--kw-s-space-section);bottom:var(--kw-s-space-section);z-index:1100;display:flex;flex-direction:column;gap:var(--kw-s-space-inline);inline-size:min(360px,calc(100vw - var(--kw-s-space-section) * 2));pointer-events:none}
.kw-toast-region > *{pointer-events:auto}
.kw-link{color:var(--kw-s-color-label-primary);text-decoration:underline;text-underline-offset:var(--kw-s-underline-offset)}
.kw-link:hover{color:var(--kw-s-color-label-brand)}
.kw-link:focus-visible{outline:none;border-radius:var(--kw-s-radius-control);box-shadow:var(--kw-s-color-focus-ring)}
.kw-stack{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.kw-inline{display:flex;align-items:center;flex-wrap:wrap;gap:var(--kw-s-space-inline)}
.asset-workbench{gap:var(--kw-s-space-card)}
.aw-head{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-head .kw-muted{margin:var(--kw-s-space-inline) 0 0;max-width:64ch}
.aw-toolbar{display:flex;align-items:center;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-group{display:inline-flex;align-items:center;gap:var(--kw-s-space-inline)}
.aw-label{color:var(--kw-s-color-label-tertiary);font-size:var(--kw-s-font-caption)}
.aw-main{display:flex;flex-direction:column;gap:var(--kw-s-space-field);min-width:0}
.aw-story-head{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-story-title{margin:0;font-size:var(--kw-s-font-label);line-height:var(--kw-s-leading-title);font-weight:var(--kw-s-weight-heading)}
.aw-story-desc{margin:var(--kw-s-space-inline) 0 0;font-size:var(--kw-s-font-label);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-secondary);max-width:72ch}
.aw-meta{font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);white-space:nowrap}
.aw-stage{display:flex;align-items:flex-start;justify-content:center;gap:var(--kw-s-space-field);flex-wrap:nowrap;min-width:0;padding:var(--kw-s-space-card);background-color:var(--kw-s-color-surface-sunken);background-image:radial-gradient(var(--kw-s-color-border-l1) var(--kw-s-space-hairline),transparent var(--kw-s-space-hairline));background-size:12px 12px;border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);overflow-x:auto}
.aw-stage.is-stack{flex-direction:column;align-items:stretch}
.asset-workbench.is-zoomed .aw-stage{position:relative;z-index:20;box-shadow:var(--kw-s-shadow-3);border-color:var(--kw-s-color-border-brand)}
.asset-workbench.is-zoomed .aw-frame{flex:0 0 auto}
.asset-workbench.is-zoomed .aw-viewport{max-width:none}
.aw-frame{display:flex;flex-direction:column;gap:var(--kw-s-space-field);min-width:0;max-width:100%;margin:0;flex:0 0 auto}
.aw-stage.is-stack .aw-frame{flex:1 1 auto;align-items:center}
.aw-frame-cap{display:flex;align-items:baseline;justify-content:space-between;gap:var(--kw-s-space-field);font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-frame-cap strong{color:var(--kw-s-color-label-secondary);font-weight:var(--kw-s-weight-heading)}
.aw-viewport{position:relative;overflow:hidden;border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-sunken);max-width:100%;box-shadow:var(--kw-s-shadow-1)}
.aw-viewport iframe{position:absolute;left:0;top:0;border:0;transform-origin:top left;background:transparent;display:block}
.aw-unavailable{padding:var(--kw-s-space-section);text-align:center;color:var(--kw-s-color-label-secondary);border:var(--kw-s-border-hairline) dashed var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.aw-cat-variants{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:var(--kw-s-space-field)}
.aw-cat-live{margin:0;overflow:hidden;border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-sunken);box-shadow:var(--kw-s-shadow-1)}
.aw-cat-live iframe{display:block;width:100%;height:420px;border:0}
.aw-cat-list{margin:0;padding-left:18px;display:grid;gap:4px;font-size:var(--kw-s-font-body);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-secondary)}
.aw-cat-gates{margin:0;padding:0;list-style:none;display:grid;gap:var(--kw-s-space-field)}
.aw-cat-gate{display:flex;flex-direction:column;gap:2px;padding:var(--kw-s-space-inline) var(--kw-s-space-field);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.aw-table-wrap{overflow-x:auto}
.aw-detail{gap:var(--kw-s-space-section)}
.aw-eyebrow{display:block;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);letter-spacing:.04em}
.aw-brand-hero{display:flex;align-items:center;gap:var(--kw-s-space-card);padding:var(--kw-s-space-card);background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);flex-wrap:wrap}
.aw-brand-mark{display:inline-flex;align-items:center;justify-content:center;width:52px;height:52px;flex:0 0 auto;border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);padding:10px;box-sizing:border-box}
.aw-brand-mark svg{width:100%;height:100%;display:block}
.aw-brand-id{flex:1 1 240px;min-width:0}
.aw-hero-title{margin:var(--kw-s-space-half) 0 var(--kw-s-space-inline);font-size:var(--kw-s-font-page-title);line-height:var(--kw-s-leading-title);font-weight:var(--kw-s-weight-heading)}
.aw-brand-id .kw-muted{margin:0}
.aw-brand-pill{display:inline-flex;align-items:center;padding:var(--kw-s-space-half) var(--kw-s-space-field);border-radius:var(--kw-s-radius-pill);background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-heading)}
.aw-detail-section{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.aw-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-section-head .kw-section-title{margin:0}
.aw-section-head .kw-muted{font-size:var(--kw-s-font-caption);margin:0}
.aw-placement-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:var(--kw-s-space-field)}
.aw-placement-card{padding:var(--kw-s-space-section);background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.aw-placement-head{display:flex;align-items:flex-start;gap:var(--kw-s-space-field)}
.aw-placement-head .aw-brand-mark{width:34px;height:34px;padding:7px}
.aw-placement-head>div{display:flex;flex-direction:column;gap:var(--kw-s-space-half);flex:1 1 auto;min-width:0}
.aw-placement-head .kw-muted,.aw-placement-card>p{font-size:var(--kw-s-font-caption);margin:0}
.aw-info-btn{position:relative;flex:0 0 auto;width:var(--kw-s-size-control-xs);height:var(--kw-s-size-control-xs);border-radius:var(--kw-s-radius-pill);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2);background:var(--kw-s-color-surface-raised);color:var(--kw-s-color-label-tertiary);font:inherit;font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-strong);line-height:1;cursor:help;display:inline-flex;align-items:center;justify-content:center;padding:0}
.aw-info-btn:hover,.aw-info-btn:focus-visible{color:var(--kw-s-color-label-brand);border-color:var(--kw-s-color-border-brand);outline:none}
.aw-tooltip{position:fixed;z-index:1000;max-width:320px;padding:var(--kw-s-space-stack) var(--kw-s-space-field);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-raised);color:var(--kw-s-color-label-primary);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2);box-shadow:var(--kw-s-shadow-2);font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-body);line-height:var(--kw-s-leading-body);text-align:left;white-space:normal;pointer-events:none}
.aw-tech-details{margin-top:var(--kw-s-space-inline);padding:var(--kw-s-space-section);border:var(--kw-s-border-hairline) dashed var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-sunken)}
.aw-tech-details summary{cursor:pointer;font-size:var(--kw-s-font-label);color:var(--kw-s-color-label-secondary);font-weight:var(--kw-s-weight-heading)}
.aw-tech-details[open] summary{margin-bottom:var(--kw-s-space-field)}
.aw-tech-details .table-shell,.aw-tech-details .kw-dl{margin-top:var(--kw-s-space-field)}
.aw-theme-head{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.aw-theme-head-row{display:flex;align-items:center;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-theme-head-row .aw-hero-title{margin:0}
.aw-theme-count{font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-theme-prompt{display:flex;align-items:center;gap:var(--kw-s-space-stack);flex-wrap:wrap;font-size:var(--kw-s-font-caption)}
.aw-prompt-chip{border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-brand);background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);border-radius:var(--kw-s-radius-pill);padding:var(--kw-s-space-half) var(--kw-s-space-field);font:inherit;font-size:var(--kw-s-font-caption);cursor:copy}
.aw-prompt-chip:hover{background:var(--kw-s-color-brand-soft-hover)}
.aw-theme-panel[hidden],.aw-token-grid[hidden]{display:none}
.aw-color-panel{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.aw-color-head{font-size:var(--kw-s-font-caption)}
.aw-color-head .kw-muted{margin:0}
.aw-theme-detail{gap:var(--kw-s-space-field)}
.aw-token-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:var(--kw-s-space-field)}
.aw-token-grid[hidden]{display:none}
.aw-token-card{display:flex;align-items:center;gap:var(--kw-s-space-field);min-height:calc(var(--kw-s-size-control-lg) + var(--kw-s-space-field));padding:var(--kw-s-space-stack) var(--kw-s-space-field);box-sizing:border-box;background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);min-width:0}
.aw-token-stage{flex:0 0 48px;width:48px;height:36px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:var(--kw-s-color-surface-sunken);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-small)}
.aw-token-meta{flex:1 1 auto;min-width:0}
.aw-token-meta strong{display:block;font-size:var(--kw-s-font-label);font-weight:var(--kw-s-weight-heading);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aw-token-color{display:block;width:100%;height:100%}
.aw-token-specimen{font-size:var(--kw-s-font-label);color:var(--kw-s-color-label-primary);white-space:nowrap}
.aw-token-font-family{font-size:var(--kw-s-font-emphasis)}
.aw-token-leading{font-size:var(--kw-s-font-caption);text-align:left;line-height:1.2}
.aw-token-radius{display:block;width:var(--kw-s-size-control-lg);height:var(--kw-s-size-control-lg);background:var(--kw-s-color-brand-soft);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-brand)}
.aw-token-underline{text-decoration:underline}
.aw-token-track{display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:0 var(--kw-s-space-stack);box-sizing:border-box;overflow:hidden}
.aw-token-track.is-tall{align-items:center}
.aw-token-bar{display:block;max-width:100%;height:var(--kw-s-space-field);border-radius:var(--kw-s-radius-pill);background:var(--kw-s-color-brand-fill)}
.aw-token-box{display:block;width:44px;max-height:40px;border-radius:var(--kw-s-radius-small);background:var(--kw-s-color-brand-fill)}
.aw-token-border{display:block;width:100%;border-top:var(--kw-s-border-hairline) solid var(--kw-s-color-label-primary)}
.aw-token-shadow{display:block;width:34px;height:22px;border-radius:var(--kw-s-radius-small);background:var(--kw-s-color-surface-raised)}
.aw-token-dot{display:block;width:var(--kw-s-space-field);height:var(--kw-s-space-field);border-radius:var(--kw-s-radius-pill);background:var(--kw-s-color-brand-fill);animation:aw-token-slide var(--kw-s-motion-duration-spin) infinite alternate}
.aw-token-icon{display:block;max-width:var(--kw-s-size-control-lg);max-height:var(--kw-s-size-control-lg);border:var(--kw-s-border-focus) solid var(--kw-s-color-label-secondary);border-radius:var(--kw-s-radius-small)}
.aw-token-effect{display:block;width:36px;height:22px;border-radius:var(--kw-s-radius-small);background:repeating-linear-gradient(45deg,var(--kw-s-color-brand-fill) 0 6px,var(--kw-s-color-surface-raised) 6px 12px)}
@keyframes aw-token-slide{from{transform:translateX(-22px)}to{transform:translateX(22px)}}

/* 资产总览：横向标准行容器导航 + 触发式竖列级联下拉 + 真实外壳骨架画布；几何与颜色全部消费语义令牌。 */
.aw-ov{position:relative;display:flex;flex-direction:column;gap:var(--kw-s-space-field);min-height:0;min-width:0}
.aw-ov-controls{display:flex;flex-direction:column;gap:0;flex:none;min-width:0}
.aw-ov-row{display:flex;align-items:center;gap:1px;min-width:0}
.aw-ov-row+.aw-ov-row{border-top:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)}
.aw-ov-row .kw-row.kw-tabs{flex:1 1 auto;min-width:0}
.aw-ov-stage{position:relative;flex:1 1 auto;min-height:240px;display:flex;flex-direction:column;min-width:0;background:var(--kw-s-color-surface-sunken);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);overflow:hidden}
.aw-ov-stagebar{flex:none;display:flex;align-items:center;justify-content:space-between;gap:var(--kw-s-space-field);min-width:0;padding:0 var(--kw-s-space-field);border-bottom:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);background:var(--kw-s-color-surface-panel)}
.aw-ov-context{display:flex;align-items:center;gap:var(--kw-s-space-inline);min-width:0;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-ov-context strong{color:var(--kw-s-color-label-primary);font-weight:var(--kw-s-weight-heading);overflow:hidden;text-overflow:ellipsis}
.aw-ov-version{color:var(--kw-s-color-label-tertiary);font-variant-numeric:tabular-nums}
.aw-ov-sep{color:var(--kw-s-color-border-l3)}
.aw-ov-endbar{display:flex;align-items:center;gap:var(--kw-s-space-half);flex:0 0 auto}
.aw-ov-endbar .kw-row.kw-tabs{border-bottom:0}
.aw-ov-body{flex:1 1 auto;min-height:0;min-width:0;display:flex;overflow:hidden}
.aw-ov-canvas{flex:1 1 auto;min-width:0;min-height:0;display:flex;align-items:center;justify-content:center;padding:var(--kw-s-space-field);box-sizing:border-box;overflow:hidden;position:relative}
.aw-ov-frame{position:relative;display:flex;align-items:center;justify-content:center;min-width:0;min-height:0;max-width:100%;max-height:100%}
.aw-ov-viewport{position:relative;overflow:hidden;border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-canvas);box-shadow:var(--kw-s-shadow-1);flex:none}
.aw-ov-viewport iframe{position:absolute;left:0;top:0;border:0;transform-origin:top left;background:transparent;display:block}
.aw-ov-overlay{position:absolute;inset:0;pointer-events:none;z-index:2}
.aw-ov-region-hot{position:absolute;pointer-events:auto;display:block;padding:0;border:var(--kw-s-border-focus) solid var(--kw-s-color-brand-fill);border-radius:var(--kw-s-radius-small);background:color-mix(in srgb,var(--kw-s-color-brand-fill) 4%,transparent);cursor:pointer;box-sizing:border-box}
.aw-ov-region-hot:hover{background:color-mix(in srgb,var(--kw-s-color-brand-fill) 10%,transparent)}
.aw-ov-region-hot[aria-pressed="true"]{border-width:2px;background:color-mix(in srgb,var(--kw-s-color-brand-fill) 14%,transparent);z-index:1}
.aw-ov-region-hot:focus-visible{outline:none;box-shadow:var(--kw-s-color-focus-ring)}
.aw-ov-region-tag{position:absolute;left:0;top:0;display:inline-flex;align-items:center;gap:var(--kw-s-space-half);padding:1px var(--kw-s-space-half);background:var(--kw-s-color-label-brand);color:var(--kw-s-color-label-on-brand);border-radius:0 0 var(--kw-s-radius-small) 0;font-size:var(--kw-s-font-caption);line-height:1.4;white-space:nowrap;pointer-events:none}
.aw-ov-region-tag em{font-style:normal;opacity:.8;font-variant-numeric:tabular-nums}
.aw-ov-inspector{flex:0 0 264px;max-width:40%;min-height:0;display:flex;flex-direction:column;gap:var(--kw-s-space-field);padding:var(--kw-s-space-field);box-sizing:border-box;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--kw-s-color-border-l2) transparent;background:var(--kw-s-color-surface-panel);border-inline-start:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)}
.aw-ov-insp-head{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--kw-s-space-field);flex:none}
.aw-ov-insp-head>div{display:flex;flex-direction:column;gap:1px;min-width:0}
.aw-ov-insp-head strong{font-size:var(--kw-s-font-label);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary)}
.aw-ov-insp-sub{font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-ov-insp-link{font-size:var(--kw-s-font-caption);flex:none}
.aw-ov-clear{flex:none;border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);background:transparent;color:var(--kw-s-color-label-secondary);font:inherit;font-size:var(--kw-s-font-caption);padding:1px var(--kw-s-space-inline);cursor:pointer}
.aw-ov-clear:hover{background:var(--kw-s-color-bg-hover);color:var(--kw-s-color-label-primary)}
.aw-ov-slots{display:flex;flex-direction:column;gap:1px;flex:0 0 auto;margin:0 calc(-1 * var(--kw-s-space-half))}
.aw-ov-slot{display:flex;flex-direction:column;gap:1px;padding:var(--kw-s-space-half) var(--kw-s-space-field);text-decoration:none;color:inherit;border-radius:var(--kw-s-radius-control);min-width:0}
.aw-ov-slot:hover{background:var(--kw-s-color-bg-hover)}
.aw-ov-slot.is-active,.aw-ov-region-item.is-active{background:var(--kw-s-color-brand-soft);box-shadow:inset 0 0 0 var(--kw-s-border-hairline) var(--kw-s-color-border-brand)}
.aw-ov-slot:focus-visible{outline:none;box-shadow:var(--kw-s-color-focus-ring)}
.aw-ov-slot[hidden]{display:none}
.aw-ov-slot-head{display:flex;align-items:center;justify-content:space-between;gap:var(--kw-s-space-inline);min-width:0}
.aw-ov-slot-head strong{font-size:var(--kw-s-font-label);line-height:var(--kw-s-leading-title);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aw-ov-slot-meta{font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-title);color:var(--kw-s-color-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aw-ov-chip{flex:none;display:inline-flex;align-items:center;padding:0 var(--kw-s-space-inline);border-radius:var(--kw-s-radius-pill);font-size:var(--kw-s-font-caption);line-height:1.5;font-weight:var(--kw-s-weight-body)}
.aw-ov-chip.is-ok{background:var(--kw-s-color-state-success-soft);color:var(--kw-s-color-state-success)}
.aw-ov-chip.is-warn{background:var(--kw-s-color-state-warning-soft);color:var(--kw-s-color-state-warning)}
.aw-ov-chip.is-muted{background:var(--kw-s-color-surface-sunken);color:var(--kw-s-color-label-tertiary)}
.aw-ov-insp-foot{margin:0;flex:none;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-ov-shell-desc{margin:0;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-secondary)}
.aw-ov-meta-grid{display:flex;flex-wrap:wrap;gap:var(--kw-s-space-half) var(--kw-s-space-field);font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-ov-meta-grid span{display:inline-flex;align-items:baseline;gap:var(--kw-s-space-half);white-space:nowrap}
.aw-ov-meta-grid b{font-size:var(--kw-s-font-label);color:var(--kw-s-color-label-primary);font-weight:var(--kw-s-weight-heading);font-variant-numeric:tabular-nums}
.aw-ov-region-list{display:flex;flex-direction:column;gap:var(--kw-s-space-half);flex:0 0 auto}
.aw-ov-region-item{display:flex;flex-direction:column;gap:1px;padding:var(--kw-s-space-half) var(--kw-s-space-field);background:var(--kw-s-color-surface-sunken);border-radius:var(--kw-s-radius-control)}
.aw-ov-region-item-head{display:flex;align-items:baseline;justify-content:space-between;gap:var(--kw-s-space-field)}
.aw-ov-region-item-head strong{font-size:var(--kw-s-font-label);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary)}
.aw-ov-region-item-head em{font-style:normal;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);white-space:nowrap}
.aw-ov-region-item-desc{font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-caption);color:var(--kw-s-color-label-tertiary)}
.aw-ov[data-aw-ov-layer="theme"] .aw-ov-body{flex-direction:column}
.aw-ov-theme-dock{flex:none;display:flex;flex-direction:row;align-items:center;gap:var(--kw-s-space-field);flex-wrap:wrap;padding:var(--kw-s-space-half) var(--kw-s-space-field);border-top:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);background:var(--kw-s-color-surface-panel);min-width:0}
.aw-ov-dock-head{display:flex;align-items:baseline;gap:var(--kw-s-space-field);font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-secondary);flex:0 0 auto}
.aw-ov-dock-head strong{font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary)}
.aw-ov-dock-link{font-size:var(--kw-s-font-caption)}
.aw-ov-dock-items{display:flex;align-items:center;gap:var(--kw-s-space-field);flex-wrap:wrap;min-width:0;flex:1 1 auto}
.aw-ov-swatches{display:flex;align-items:flex-start;gap:var(--kw-s-space-field);flex-wrap:nowrap;min-width:0}
.aw-ov-swatch{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:44px;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);white-space:nowrap}
.aw-ov-swatch i{display:block;width:36px;height:18px;border-radius:var(--kw-s-radius-small);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);background:var(--kw-s-color-surface-sunken);box-sizing:border-box}
.aw-ov-swatch em{font-style:normal}
.aw-ov-type-samples{display:flex;align-items:baseline;gap:var(--kw-s-space-field);flex-wrap:wrap;padding:var(--kw-s-space-half) var(--kw-s-space-field);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);min-width:0}
.aw-ov-type-samples span{white-space:nowrap;line-height:1.2}
.aw-ov-radius-sample{padding:var(--kw-s-space-half) var(--kw-s-space-field);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2);color:var(--kw-s-color-label-secondary);font-size:var(--kw-s-font-caption)}
.aw-ov-chain{flex:none;display:flex;align-items:stretch;gap:var(--kw-s-space-half);overflow-x:auto;min-width:0;padding-bottom:1px}
.aw-ov-chain-node{flex:0 0 auto;display:flex;flex-direction:column;gap:0;padding:var(--kw-s-space-half) var(--kw-s-space-field);text-decoration:none;color:inherit;background:var(--kw-s-color-surface-sunken);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);min-width:0}
a.aw-ov-chain-node:hover{border-color:var(--kw-s-color-border-brand);background:var(--kw-s-color-brand-soft)}
a.aw-ov-chain-node:focus-visible{outline:none;box-shadow:var(--kw-s-color-focus-ring)}
.aw-ov-chain-node b{font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary);white-space:nowrap}
.aw-ov-chain-node span{font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);white-space:nowrap}
.aw-ov-directory{flex:none;background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.aw-ov-directory summary{cursor:pointer;padding:var(--kw-s-space-half) var(--kw-s-space-field);font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-secondary)}
.aw-ov-directory summary:hover{color:var(--kw-s-color-label-brand)}
.aw-ov-directory-body{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:var(--kw-s-space-field);padding:0 var(--kw-s-space-field) var(--kw-s-space-field)}
.aw-ov-dir-group{display:flex;flex-direction:column;gap:var(--kw-s-space-half);font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-ov-dir-group>div{display:flex;flex-wrap:wrap;gap:var(--kw-s-space-half)}
.aw-ov-dir-chip{display:inline-flex;align-items:center;gap:var(--kw-s-space-half);padding:var(--kw-s-space-half) var(--kw-s-space-field);text-decoration:none;color:var(--kw-s-color-label-primary);background:var(--kw-s-color-surface-sunken);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-pill);font-size:var(--kw-s-font-caption)}
.aw-ov-dir-chip:hover{border-color:var(--kw-s-color-border-brand);background:var(--kw-s-color-brand-soft)}
.aw-ov-dir-chip code{font-family:var(--kw-s-font-family-code);color:var(--kw-s-color-label-tertiary)}
/* 槽位目录覆盖矩阵 */
.aw-ov-matrix-section{display:flex;flex-direction:column;gap:var(--kw-s-space-field);min-width:0}
.aw-ov-filterbar{display:flex;align-items:flex-start;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-ov-filterbar .input{flex:0 1 22rem;min-width:0}
.aw-ov-filter-state{padding-block-start:calc(var(--kw-s-font-caption) * 1.4 + var(--kw-s-space-half));font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-ov-matrix{width:100%;border-collapse:collapse;background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);font-size:var(--kw-s-font-caption);border-radius:var(--kw-s-radius-control);overflow:hidden}
.aw-ov-matrix th,.aw-ov-matrix td{text-align:left;vertical-align:top;padding:var(--kw-s-space-half) var(--kw-s-space-field);border-bottom:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);white-space:nowrap}
.aw-ov-matrix thead th{background:var(--kw-s-color-surface-sunken);color:var(--kw-s-color-label-secondary);font-weight:var(--kw-s-weight-heading)}
.aw-ov-matrix tbody tr:last-child th,.aw-ov-matrix tbody tr:last-child td{border-bottom:0}
.aw-ov-matrix tbody tr:hover{background:var(--kw-s-color-bg-hover)}
.aw-ov-matrix tbody th{font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary)}
.aw-ov-matrix tbody th a{color:inherit;text-decoration:none}
.aw-ov-matrix tbody th a:hover,.aw-ov-matrix thead th a:hover{color:var(--kw-s-color-label-brand);text-decoration:underline;text-underline-offset:var(--kw-s-underline-offset)}
.aw-ov-row-sub{display:block;font-weight:var(--kw-s-weight-body);font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-ov-cell{display:inline-flex;align-items:center;gap:var(--kw-s-space-half);padding:1px var(--kw-s-space-field);border-radius:var(--kw-s-radius-pill);font-size:var(--kw-s-font-caption);line-height:1.5}
.aw-ov-cell i{width:6px;height:6px;border-radius:var(--kw-s-radius-pill);flex:0 0 auto}
.aw-ov-cell.is-ok{background:var(--kw-s-color-state-success-soft);color:var(--kw-s-color-state-success)}
.aw-ov-cell.is-ok i{background:var(--kw-s-color-state-success)}
.aw-ov-cell.is-warn{background:var(--kw-s-color-state-warning-soft);color:var(--kw-s-color-state-warning)}
.aw-ov-cell.is-warn i{background:var(--kw-s-color-state-warning)}
.aw-ov-cell.is-muted{background:var(--kw-s-color-surface-sunken);color:var(--kw-s-color-label-tertiary)}
.aw-ov-cell.is-muted i{background:var(--kw-s-color-border-l3)}

/* 资产区块：事实槽的通用排版。所有资产共用同一批区块样式，新增资产只登记区块清单，不新增页面样式。 */
.aw-block{display:flex;flex-direction:column;gap:var(--kw-s-space-field);min-width:0}
.aw-block-head{display:flex;align-items:baseline;justify-content:space-between;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-block-head .kw-section-title{margin:0}
.aw-block-head .kw-muted{font-size:var(--kw-s-font-caption);margin:0}
.aw-block--identity .aw-brand-hero{align-items:flex-start}
.aw-card-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));gap:var(--kw-s-space-field)}
.aw-card{display:flex;min-width:0}
.aw-card>.aw-detail{display:flex;flex-direction:column;gap:var(--kw-s-space-inline);width:100%;padding:var(--kw-s-space-card);box-sizing:border-box;background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);transition:border-color var(--kw-s-motion-duration-fast) var(--kw-s-motion-ease-out),box-shadow var(--kw-s-motion-duration-fast) var(--kw-s-motion-ease-out)}
.aw-card:hover>.aw-detail{border-color:var(--kw-s-color-border-brand);box-shadow:var(--kw-s-shadow-1)}
.aw-card .aw-brand-hero{padding:0;background:none;border:0;gap:var(--kw-s-space-inline)}
.aw-card .aw-hero-title{font-size:var(--kw-s-font-label);line-height:1.35;margin:0}
.aw-card .aw-brand-id .kw-muted{font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.aw-card .aw-brand-pill{padding:var(--kw-s-space-half) var(--kw-s-space-field);font-size:var(--kw-s-font-caption)}
.aw-title-link{color:inherit;text-decoration:none}
.aw-title-link:hover{color:var(--kw-s-color-label-brand)}
.aw-card-ident{align-self:flex-start;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);background:none;padding:0}
.aw-dist-sentence{margin:0;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-secondary)}
.aw-dist-bar{display:flex;gap:var(--kw-s-space-half);height:var(--kw-s-space-field);border-radius:var(--kw-s-radius-pill);overflow:hidden;background:var(--kw-s-color-bg-sunken)}
.aw-dist-seg{display:block;height:100%;border-radius:var(--kw-s-radius-small)}
.aw-dist-legend{display:flex;flex-wrap:wrap;gap:var(--kw-s-space-field);font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-dist-key{display:inline-flex;align-items:center;gap:var(--kw-s-space-inline)}
.aw-dist-dot{display:inline-block;width:var(--kw-s-space-field);height:var(--kw-s-space-field);border-radius:var(--kw-s-radius-pill)}
.aw-dist-seg.is-provided,.aw-dist-dot.is-provided{background:var(--kw-s-color-brand-fill)}
.aw-dist-seg.is-degraded,.aw-dist-dot.is-degraded{background:var(--kw-s-color-state-warning)}
.aw-dist-seg.is-unsupported,.aw-dist-dot.is-unsupported{background:var(--kw-s-color-border-l3)}
.aw-compare{display:grid;grid-template-columns:repeat(auto-fit,minmax(248px,1fr));gap:var(--kw-s-space-field)}
.aw-compare-col{display:flex;flex-direction:column;gap:var(--kw-s-space-inline);min-width:0}
.aw-compare-head{display:flex;align-items:baseline;justify-content:space-between;gap:var(--kw-s-space-inline);flex-wrap:wrap}
.aw-compare-head strong{font-size:var(--kw-s-font-label);font-weight:var(--kw-s-weight-heading)}
.aw-compare-col>p{margin:0;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body)}
.aw-sketch{margin:0;display:flex;flex-direction:column;gap:4px}
.aw-sketches{position:relative;display:flex;gap:var(--kw-s-space-hairline);padding:var(--kw-s-space-half);min-height:calc(var(--kw-s-size-control-lg) * 3);background:var(--kw-s-color-surface-sunken);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.aw-sketch-column{flex:0 0 34%;display:flex;flex-direction:column;gap:var(--kw-s-space-hairline);min-width:0}
.aw-sketch-flow{flex:1 1 auto;display:flex;flex-direction:column;gap:var(--kw-s-space-hairline);min-width:0}
.aw-sketch-region{position:relative;display:flex;align-items:center;justify-content:flex-start;gap:var(--kw-s-space-half);flex-wrap:wrap;flex:0 0 auto;min-height:var(--kw-s-size-control-xs);padding:var(--kw-s-space-hairline) var(--kw-s-space-field);box-sizing:border-box;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-caption);color:var(--kw-s-color-label-tertiary);background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) dashed var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-small);overflow:hidden}
.aw-sketch-column>.aw-sketch-region{flex:1 1 auto;flex-direction:column;flex-wrap:nowrap;align-items:stretch;justify-content:flex-start;gap:var(--kw-s-space-half);padding:var(--kw-s-space-half)}
.aw-sketch-region.is-content{flex:1 1 auto;min-height:var(--kw-s-size-control-lg)}
.aw-sketch-region.is-hit{border-color:var(--kw-s-color-border-brand);border-style:solid;background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);font-weight:600}
.aw-sketch-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-sketch-slots{display:flex;flex-wrap:wrap;gap:var(--kw-s-space-hairline);min-width:0}
.aw-sketch-column .aw-sketch-slots{flex:1 1 auto;flex-direction:column;align-items:flex-start;justify-content:space-between;padding-block:var(--kw-s-space-hairline)}
.aw-sketch-chip{font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-caption);padding:0 var(--kw-s-space-half);border-radius:var(--kw-s-radius-pill);background:var(--kw-s-color-surface-panel);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);color:var(--kw-s-color-label-secondary);white-space:nowrap}
.aw-sketch-chip.is-focus{background:var(--kw-s-color-brand-fill);border-color:var(--kw-s-color-brand-fill);color:var(--kw-s-color-label-on-brand);font-weight:600}
.aw-sketch-float{position:absolute;top:var(--kw-s-space-field);bottom:var(--kw-s-space-field);width:32%;display:flex;flex-direction:column;justify-content:flex-start;gap:var(--kw-s-space-half);padding:var(--kw-s-space-half);box-sizing:border-box;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-caption);color:var(--kw-s-color-label-tertiary);background:var(--kw-s-color-surface-panel);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2);border-radius:var(--kw-s-radius-control);box-shadow:var(--kw-s-shadow-2);overflow:hidden}
.aw-sketch-float.is-end{right:var(--kw-s-space-field)}
.aw-sketch-float.is-start{left:var(--kw-s-space-field)}
.aw-sketch-float .aw-sketch-chip{white-space:normal}
.aw-sketches:has(> .aw-sketch-float) .aw-sketch-name{max-width:60%}
.aw-sketch-cap{margin:0;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-tertiary)}
/* 验证证据：双端真实截图 + 验证方式 + 断言清单，全部来自入库证据与 manifest 声明。 */
.aw-fact-list{display:flex;flex-wrap:wrap;gap:var(--kw-s-space-field) var(--kw-s-space-section);margin:0}
.aw-fact-list div{display:flex;flex-direction:column;gap:var(--kw-s-space-hairline);min-width:0}
.aw-fact-list dt{font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-fact-list dd{margin:0;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-primary);overflow-wrap:anywhere}
.aw-group-note{margin:0;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body)}
.aw-previews{display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));gap:var(--kw-s-space-field);margin:0;padding:0;list-style:none}
.aw-preview-link{display:flex;flex-direction:column;gap:var(--kw-s-space-half);padding:var(--kw-s-space-card);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-card);background:var(--kw-s-color-surface-panel);color:inherit;text-decoration:none}
.aw-preview-link:hover{border-color:var(--kw-s-color-border-l2)}
.aw-preview-link:focus-visible{outline:var(--kw-p-border-2) solid var(--kw-s-color-border-focus);outline-offset:var(--kw-p-border-2)}
.aw-preview-go{margin-top:auto;font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-brand)}
.aw-preview-desc{font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-secondary)}
.aw-chain-list{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.aw-chain{display:flex;align-items:center;gap:var(--kw-s-space-field);flex-wrap:wrap;font-size:var(--kw-s-font-caption)}
.aw-chain-node{padding:var(--kw-s-space-stack) var(--kw-s-space-field);border-radius:var(--kw-s-radius-pill);background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);font-weight:var(--kw-s-weight-heading)}
.aw-chain-node.is-target{background:var(--kw-s-color-surface-raised);color:var(--kw-s-color-label-secondary);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2)}
.aw-chain-arrow{color:var(--kw-s-color-label-tertiary)}
.aw-chain-mode{color:var(--kw-s-color-label-tertiary)}
.aw-usage{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:var(--kw-s-space-half);font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body)}
.aw-usage .kw-muted{font-size:inherit}
.aw-chips{display:flex;flex-wrap:wrap;gap:var(--kw-s-space-field)}
.aw-dep-group{display:flex;flex-direction:column;gap:var(--kw-s-space-inline)}
.aw-dep-items{display:flex;flex-wrap:wrap;gap:var(--kw-s-space-inline);margin:0;font-size:var(--kw-s-font-caption)}
.aw-gaps{margin:0;padding-left:var(--kw-s-space-card);display:flex;flex-direction:column;gap:var(--kw-s-space-half);font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-secondary)}
.aw-specimen-group{display:flex;flex-direction:column;gap:var(--kw-s-space-inline)}
.aw-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

@media (max-width:768px){
  #page{padding:var(--kw-s-space-stack)}
  .kw-page-head .kw-actions{margin-left:0;width:100%}
  .kw-grid{grid-template-columns:1fr}
  .aw-ov-rowkey{flex-basis:2em}
  .aw-ov-stagebar{flex-wrap:wrap;padding-top:var(--kw-s-space-half);padding-bottom:var(--kw-s-space-half)}
  .aw-ov-body.has-inspector{flex-direction:column}
  .aw-ov-inspector{flex:0 0 auto;max-width:none;width:auto;max-height:42%;border-inline-start:0;border-top:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)}
  .aw-ov-canvas{min-height:200px}
  .aw-ov-swatches{gap:var(--kw-s-space-inline)}
  .aw-ov-type-samples{padding-inline-start:0;border-inline-start:0}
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
${TABS_RUNTIME}
${SELECT_RUNTIME}
${CASCADE_DROPDOWN_RUNTIME}

function tabIdFor(spec) { return 'local::' + spec; }
function routeIcon(spec) { return boot.routeIcons[spec.split('?')[0]] || 'home'; }
function upsertTab(spec, title, reuseActive) {
  const id = tabIdFor(spec);
  let tab = state.tabs.find(function (t) { return t.id === id; });
  if (!tab && reuseActive) {
    const active = state.tabs.find(function (t) { return t.id === state.activeId; });
    if (active) {
      const idx = state.tabs.indexOf(active);
      active.id = id;
      active.viewId = spec;
      state.tabs.splice(idx, 1);
      state.tabs.splice(idx, 0, active);
      tab = active;
    }
  }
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
      // 标签关闭键属于外壳布局的结构件，由壳私有装配器产出，唯一允许直接用壳内原语 .kw-btn 的场景。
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
  initAssetOverview();
  if (window.KwTabs) window.KwTabs.refresh();
  document.title = (boot.docTitle || 'Kaiwu') + ' · ' + data.title;
  applyNavigation(data.navigation);
  return data;
}

async function navigate(routeSpec, opts) {
  opts = opts || {};
  let data;
  try { data = await loadPage(routeSpec); }
  catch (err) { $('#page').innerHTML = '<div class="kw-empty"><p>' + String(err.message || err) + '</p></div>'; return; }
  upsertTab(routeSpec, data.title, opts.reuseActiveTab);
  renderTabs();
  if (opts.hash !== false) history.replaceState(null, '', '#/' + routeSpec);
  closeOverlay('route');
  closeModalDialogs('route');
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

// ---- 轻提示与确认对话框：结构由 Toast / Dialog 组件输出，这里只做宿主接线（显隐、焦点、确认与自动消失） ----
function toastRegion() {
  let el = document.getElementById('kw-toast-region');
  if (!el) {
    el = document.createElement('div');
    el.id = 'kw-toast-region';
    el.className = 'kw-toast-region';
    document.body.appendChild(el);
  }
  return el;
}
toastRegion();
let toastTimer = null;
function showToast(html) {
  if (!html) return;
  const region = toastRegion();
  region.innerHTML = html; // Toast 组件契约：同一时刻只保留一条，不堆叠
  const el = region.firstElementChild;
  if (!el) return;
  const stop = function () { if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; } };
  const dismiss = function () { stop(); if (el.parentNode) el.parentNode.removeChild(el); };
  const start = function () { stop(); toastTimer = setTimeout(dismiss, 6000); };
  const close = el.querySelector('.toast__close');
  if (close) close.addEventListener('click', dismiss);
  el.addEventListener('mouseenter', stop);
  el.addEventListener('mouseleave', start);
  el.addEventListener('focusin', stop);
  el.addEventListener('focusout', start);
  start();
}
let pendingConfirm = null;
let dialogReturnFocus = null;
function closeModalDialog(dialog, reason) {
  if (!dialog || dialog.hidden) return;
  dialog.hidden = true;
  dialog.setAttribute('data-state', 'closed');
  pendingConfirm = null;
  const target = dialogReturnFocus;
  dialogReturnFocus = null;
  if (reason !== 'route' && target && typeof target.focus === 'function') target.focus();
}
function closeModalDialogs(reason) {
  $$('[role="dialog"][aria-modal="true"]').forEach(function (dialog) { closeModalDialog(dialog, reason); });
}
function openModalDialog(dialog, form) {
  pendingConfirm = form;
  dialogReturnFocus = document.activeElement;
  dialog.hidden = false;
  dialog.setAttribute('data-state', 'open');
  const target = dialog.querySelector('[data-kw-dialog-cancel]') || dialog.querySelector('.dialog__close') || dialog.querySelector('button');
  if (target && typeof target.focus === 'function') target.focus();
}
document.addEventListener('click', function (e) {
  if (!e.target || !e.target.closest) return;
  const dialog = e.target.closest('[role="dialog"][aria-modal="true"]');
  if (!dialog) return;
  if (e.target.closest('[data-kw-dialog-confirm]')) {
    const form = pendingConfirm;
    closeModalDialog(dialog, 'confirm');
    if (form) {
      form.dataset.kwConfirmed = '1';
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    }
    return;
  }
  if (e.target.closest('[data-kw-dialog-cancel]') || e.target.closest('.dialog__close') || e.target.classList.contains('dialog__overlay')) {
    closeModalDialog(dialog, 'dismiss');
  }
});
document.addEventListener('keydown', function (e) {
  const dialog = $('[role="dialog"][aria-modal="true"]:not([hidden])');
  if (!dialog) return;
  if (e.key === 'Escape') { e.preventDefault(); closeModalDialog(dialog, 'escape'); return; }
  if (e.key !== 'Tab') return;
  const items = Array.prototype.slice.call(dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(function (el) { return !el.disabled && el.offsetParent !== null; });
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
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
  const confirmId = form.getAttribute('data-kw-confirm');
  if (confirmId && form.dataset.kwConfirmed !== '1') {
    const dialog = document.getElementById(confirmId);
    if (dialog) { openModalDialog(dialog, form); return; }
  }
  delete form.dataset.kwConfirmed;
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
    if (data && data.toast) showToast(data.toast);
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

// ---- 资产总览：横向标准行容器 + 触发式竖列级联下拉 + 真实外壳骨架画布 ----
function initAssetOverview() {
  var root = document.querySelector('[data-aw-ov-root]');
  if (!root) return;
  var canvas = root.querySelector('[data-aw-ov-canvas]');
  var iframe = root.querySelector('[data-aw-ov-iframe]');
  var viewport = root.querySelector('[data-aw-ov-viewport]');
  var overlay = root.querySelector('[data-aw-ov-overlay]');
  var layer = root.getAttribute('data-aw-ov-layer') || 'whole';
  var atlas = {};
  var meta = [];
  try {
    var dataEl = root.querySelector('[data-aw-ov-data]');
    if (dataEl) atlas = JSON.parse(dataEl.textContent || '{}');
    meta = atlas.regions || [];
  } catch (err) {}
  var selectedRegion = '';
  var activeItem = atlas.item || '';

  function overviewParams(currentRoot) {
    var hash = location.hash || '';
    var spec = hash.indexOf('#/') === 0 ? hash.slice(2) : hash.replace('#', '');
    var parts = spec.split('?');
    var params = new URLSearchParams(parts.slice(1).join('?'));
    params.set('view', 'overview');
    return { base: parts[0] || 'assets.catalog', params: params, root: currentRoot };
  }
  function navigateOverview(ctx) {
    if (typeof navigate === 'function') return navigate(ctx.base + '?' + ctx.params.toString(), { reuseActiveTab: true });
  }
  async function applySelection(ctx, key, value) {
    var params = ctx.params;
    if (key === 'facet') {
      params.delete('item');
      params.delete('layer');
      params.delete('theme');
      params.set('facet', value);
    } else if (key === 'item') {
      var facet = ctx.root.getAttribute('data-aw-ov-layer') || params.get('facet') || params.get('layer') || '';
      params.delete('layer');
      params.set('facet', facet);
      params.set('item', value);
      if (facet === 'theme') params.set('theme', value);
    } else if (key === 'shell') {
      params.set('shell', value);
      params.delete('item');
      params.delete('theme');
    } else if (key === 'end') {
      params.set('end', value);
    } else return;
    var pinnedLevel = window.__kwCdropIntent && window.__kwCdropIntent.pinned
      ? window.__kwCdropIntent.level : -1;
    await navigateOverview(ctx);
    if (pinnedLevel >= 0 && window.KwCascadeDropdown) window.KwCascadeDropdown.openPinned(pinnedLevel);
  }

  if (!window.__awOvBound) {
    window.__awOvBound = true;
    function handleOverviewSelection(event, key, value) {
      var currentRoot = document.querySelector('[data-aw-ov-root]');
      if (!currentRoot || !event.target || !currentRoot.contains(event.target)) return;
      applySelection(overviewParams(currentRoot), key, value);
    }
    document.addEventListener('kw:tabs-change', function (e) {
      var detail = e.detail || {};
      var map = { 'ov-shell': 'shell', 'ov-facet': 'facet', 'ov-item': 'item', 'ov-end': 'end' };
      var key = map[detail.key];
      if (key) handleOverviewSelection(e, key, detail.value);
    });
    document.addEventListener('kw:cascade-change', function (e) {
      var detail = e.detail || {};
      var keys = ['shell', 'facet', 'item'];
      var key = keys[Number(detail.level)];
      if (key) handleOverviewSelection(e, key, detail.value);
    });
  }

  function fitRoot() {
    var container = root.closest('[data-region="content"]') || root.parentElement;
    if (!container) return;
    var cr = container.getBoundingClientRect();
    var rr = root.getBoundingClientRect();
    var top = rr.top - cr.top + (container.scrollTop || 0);
    var padBottom = 0;
    var page = root.closest('#page');
    if (page) {
      var pcs = getComputedStyle(page);
      padBottom = parseFloat(pcs.paddingBottom || '0') || 0;
    }
    var avail = container.clientHeight - top - padBottom - 2;
    if (avail < 360) avail = 360;
    root.style.height = Math.round(avail) + 'px';
  }

  /** 只按当前 selectedRegion 同步 DOM，不翻转状态；重绘与深链都走这里。 */
  function syncRegionSelection() {
    root.querySelectorAll('[data-ov-slot]').forEach(function (el) {
      el.hidden = !!selectedRegion && el.getAttribute('data-ov-slot-region') !== selectedRegion;
    });
    root.querySelectorAll('[data-ov-hot-region]').forEach(function (el) {
      el.setAttribute('aria-pressed', el.getAttribute('data-ov-hot-region') === selectedRegion ? 'true' : 'false');
    });
    var clearBtn = root.querySelector('[data-ov-region-clear]');
    if (clearBtn) clearBtn.hidden = !selectedRegion;
  }

  function selectRegion(id) {
    selectedRegion = selectedRegion === id ? '' : id;
    syncRegionSelection();
  }

  /** 第三级选中的下一级项，在检查器与画布热区上给出真实落点。 */
  function applyActiveItem() {
    if (!activeItem) return;
    var hit = null;
    root.querySelectorAll('[data-ov-item]').forEach(function (el) {
      var match = el.getAttribute('data-ov-item') === activeItem;
      el.classList.toggle('is-active', match);
      if (match && !hit) hit = el;
    });
    if (hit && hit.scrollIntoView) hit.scrollIntoView({ block: 'nearest' });
  }

  function drawOverlay() {
    if (!overlay) return;
    overlay.innerHTML = '';
    if (!iframe) return;
    var doc;
    try { doc = iframe.contentDocument; } catch (err) { return; }
    // 样式未就绪时区域矩形会退化为整幅画布，等文档 complete 再画，避免瞬态错框。
    if (!doc || doc.readyState !== 'complete') return;
    var scale = (viewport && viewport.__awScale) || 1;
    var maxW = viewport ? viewport.clientWidth : 0;
    var maxH = viewport ? viewport.clientHeight : 0;
    var win = doc.defaultView;
    var metaById = {};
    meta.forEach(function (item) { metaById[item.id] = item; });

    function rectOf(node) {
      if (!node || node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return null;
      var style;
      try { style = win.getComputedStyle(node); } catch (err) {}
      if (style && (style.display === 'none' || style.visibility === 'hidden')) return null;
      var r = node.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.right <= 1 || r.bottom <= 1) return null;
      return { x: r.left * scale, y: r.top * scale, w: r.width * scale, h: r.height * scale, style: style };
    }

    function regions() {
      var list = [];
      Array.prototype.forEach.call(doc.querySelectorAll('[data-region]'), function (node) {
        var id = node.getAttribute('data-region');
        var r = rectOf(node);
        if (id && r) list.push({ id: id, info: metaById[id] || { id: id, label: id, count: 0 }, r: r });
      });
      return list;
    }

    function clamp(el, x, y) {
      overlay.appendChild(el);
      var w = el.offsetWidth || 80;
      var h = el.offsetHeight || 20;
      x = Math.max(2, Math.min(x, Math.max(2, maxW - w - 2)));
      y = Math.max(2, Math.min(y, Math.max(2, maxH - h - 2)));
      el.style.left = Math.round(x) + 'px';
      el.style.top = Math.round(y) + 'px';
    }

    function regionBox(label, r, detail) {
      var box = document.createElement('div');
      box.className = 'aw-ov-pin aw-ov-pin--region';
      box.style.left = Math.round(r.x) + 'px';
      box.style.top = Math.round(r.y) + 'px';
      box.style.width = Math.round(r.w) + 'px';
      box.style.height = Math.round(r.h) + 'px';
      var tag = document.createElement('span');
      tag.textContent = label;
      if (detail) {
        var em = document.createElement('em');
        em.textContent = detail;
        tag.appendChild(em);
      }
      box.appendChild(tag);
      overlay.appendChild(box);
    }

    // 应用骨架由 iframe 内脚本异步装配；只看到空文档时先不画，避免贴片落在空画布上。
    var contentProbe = rectOf(doc.querySelector('[data-region="content"]'));
    if (!contentProbe || contentProbe.w < 60 || contentProbe.h < 40) return;
    var all = regions();
    var byId = {};
    all.forEach(function (item) { byId[item.id] = item; });

    if (layer !== 'slot' && layer !== 'shell') return;

    if (layer === 'slot') {
      // 02 语义槽位：真实区域热区 + 槽位计数，点热区筛选右侧槽位清单。
      all.forEach(function (item) {
        if (item.info.count === 0) return;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'aw-ov-region-hot';
        btn.setAttribute('data-ov-hot-region', item.id);
        btn.setAttribute('aria-pressed', selectedRegion === item.id ? 'true' : 'false');
        btn.setAttribute('aria-label', item.info.label + '，' + item.info.count + ' 个槽位');
        btn.style.left = Math.round(item.r.x) + 'px';
        btn.style.top = Math.round(item.r.y) + 'px';
        btn.style.width = Math.round(item.r.w) + 'px';
        btn.style.height = Math.round(item.r.h) + 'px';
        var tag = document.createElement('span');
        tag.className = 'aw-ov-region-tag';
        var label = document.createElement('b');
        label.textContent = item.info.label;
        tag.appendChild(label);
        var count = document.createElement('em');
        count.textContent = String(item.info.count);
        tag.appendChild(count);
        btn.appendChild(tag);
        btn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); selectRegion(item.id); });
        overlay.appendChild(btn);
      });
      syncRegionSelection();
      return;
    }

    if (layer === 'shell') {
      // 03 应用外壳：只标真实物理区域与实测尺寸，不混入槽位计数。
      all.forEach(function (item) {
        regionBox(item.info.label, item.r, Math.round(item.r.w / scale) + ' x ' + Math.round(item.r.h / scale));
      });
      return;
    }

  }

  function layoutFrame() {
    if (!iframe || !canvas || !viewport) return;
    var cs = getComputedStyle(canvas);
    var availW = canvas.clientWidth - (parseFloat(cs.paddingLeft || '0') || 0) - (parseFloat(cs.paddingRight || '0') || 0);
    var availH = canvas.clientHeight - (parseFloat(cs.paddingTop || '0') || 0) - (parseFloat(cs.paddingBottom || '0') || 0);
    if (availW <= 0 || availH <= 0) return;
    var w = Number(iframe.getAttribute('data-aw-w') || 1440);
    var h = Number(iframe.getAttribute('data-aw-h') || 900);
    var scale = Math.min(availW / w, availH / h, 1);
    viewport.style.width = Math.max(1, Math.round(w * scale)) + 'px';
    viewport.style.height = Math.max(1, Math.round(h * scale)) + 'px';
    iframe.style.width = w + 'px';
    iframe.style.height = h + 'px';
    iframe.style.transform = 'scale(' + scale + ')';
    viewport.__awScale = scale;
    drawOverlay();
  }

  function applyThemeVars() {
    if (layer !== 'theme' || !iframe) return;
    var doc;
    try { doc = iframe.contentDocument; } catch (err) { return; }
    if (!doc || !doc.documentElement) return;
    var cs;
    try { cs = doc.defaultView.getComputedStyle(doc.documentElement); } catch (err) { return; }
    root.querySelectorAll('[data-ov-var]').forEach(function (el) {
      var name = el.getAttribute('data-ov-var');
      var value = name ? cs.getPropertyValue(name).trim() : '';
      if (value) el.style.background = value;
    });
    root.querySelectorAll('[data-ov-font]').forEach(function (el) {
      var name = el.getAttribute('data-ov-font');
      var value = name ? cs.getPropertyValue(name).trim() : '';
      if (value) el.style.fontSize = value;
      var color = el.getAttribute('data-ov-color');
      var colorValue = color ? cs.getPropertyValue(color).trim() : '';
      if (colorValue) el.style.color = colorValue;
    });
    root.querySelectorAll('[data-ov-radius]').forEach(function (el) {
      var name = el.getAttribute('data-ov-radius');
      var value = name ? cs.getPropertyValue(name).trim() : '';
      if (value) el.style.borderRadius = value;
    });
    root.querySelectorAll('[data-ov-bg]').forEach(function (el) {
      var name = el.getAttribute('data-ov-bg');
      var value = name ? cs.getPropertyValue(name).trim() : '';
      if (value) {
        el.style.background = value;
        el.style.color = cs.getPropertyValue('--kw-s-color-label-primary').trim();
      }
    });
  }

  function refresh() {
    if (!root.isConnected) return;
    fitRoot();
    layoutFrame();
    applyThemeVars();
  }
  window.__awOvRefresh = refresh;

  var clearBtn = root.querySelector('[data-ov-region-clear]');
  if (clearBtn) clearBtn.addEventListener('click', function () {
    selectedRegion = '';
    root.querySelectorAll('[data-ov-slot]').forEach(function (el) { el.hidden = false; });
    root.querySelectorAll('[data-ov-hot-region]').forEach(function (el) { el.setAttribute('aria-pressed', 'false'); });
    clearBtn.hidden = true;
  });
  if (iframe) iframe.addEventListener('load', function () {
    layoutFrame();
    applyThemeVars();
    try {
      var fdoc = iframe.contentDocument;
      if (fdoc && !fdoc.__awOvClickBound) {
        fdoc.__awOvClickBound = true;
        fdoc.addEventListener('click', function () { setTimeout(layoutFrame, 420); });
      }
    } catch (err) {}
  });
  if (typeof ResizeObserver !== 'undefined' && canvas) {
    var observer = new ResizeObserver(function () { window.requestAnimationFrame(layoutFrame); });
    observer.observe(canvas);
  }
  if (!window.__awOvResizeBound) {
    window.__awOvResizeBound = true;
    window.addEventListener('resize', function () {
      if (typeof window.__awOvRefresh === 'function') window.__awOvRefresh();
    });
  }
  applyActiveItem();
  fitRoot();
  window.requestAnimationFrame(function () { layoutFrame(); applyThemeVars(); });
  // 同 URL 缓存命中时 iframe 的 load 可能早于脚本绑定，轮询到文档就绪再画贴片。
  (function retryReady(tries) {
    setTimeout(function () {
      if (!root.isConnected) return;
      layoutFrame();
      applyThemeVars();
      var d = null;
      try { d = iframe && iframe.contentDocument; } catch (err) {}
      if (d && d.readyState === 'complete' && overlay && overlay.hasChildNodes()) return;
      if (tries < 12) retryReady(tries + 1);
    }, 200);
  })(0);
}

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
    if (endBox && window.KwTabs) {
      var endItems = [];
      if (story.ends.length > 1) endItems.push({ id: 'all', label: '并排' });
      story.ends.forEach(function (end) { endItems.push({ id: end.id, label: end.label }); });
      endBox.innerHTML = window.KwTabs.render({ key: 'aw-end-mode', items: endItems, value: st.ends, ariaLabel: '预览端', inline: true });
    }
    if (themeBox && window.KwTabs) {
      var themeItems = story.themes.map(function (theme) { return { id: theme, label: theme === 'light' ? '浅色' : '深色' }; });
      themeBox.innerHTML = window.KwTabs.render({ key: 'aw-theme', items: themeItems, value: st.theme, ariaLabel: '预览主题', inline: true });
    }
    if (window.KwTabs) window.KwTabs.refresh();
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
  function effectiveHeight(iframe, fallback) {
    try {
      var doc = iframe.contentDocument;
      if (!doc || !doc.documentElement) return fallback;
      var demo = doc.querySelector('.demo-page');
      // 组件样例页有固定 900px 最小高度，裁掉内容以下的空白；带浮层的故事保留完整画布，避免截断弹层。
      if (demo && !demo.querySelector('.dialog, .menu-panel, .popover, [role="dialog"]')) {
        var bottom = 0;
        var kids = demo.children;
        for (var i = 0; i < kids.length; i += 1) {
          var rect = kids[i].getBoundingClientRect();
          if (rect.bottom > bottom) bottom = rect.bottom;
        }
        if (bottom > 0) return Math.min(fallback, Math.ceil(bottom + 24));
      }
      return Math.max(doc.documentElement.scrollHeight || 0, doc.body ? (doc.body.scrollHeight || 0) : 0, fallback);
    } catch (err) { return fallback; }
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
    var zoomed = root.classList.contains('is-zoomed');
    var multi = frames.length > 1 && !zoomed;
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
      if (zoomed) scale = Math.min(1, 1200 / w, 900 / h);
      else if (stack) scale = Math.min((availW - 4) / w, 760 / h, 1);
      else if (multi) scale = Math.min((availW - gap * (frames.length - 1)) / totalW, 1);
      else scale = Math.min((availW - 4) / w, 760 / h, 1);
      vp.style.width = Math.max(1, Math.round(w * scale)) + 'px';
      vp.style.height = Math.max(1, Math.round(effectiveHeight(iframe, h) * scale)) + 'px';
      iframe.style.transform = 'scale(' + scale + ')';
      if (!iframe.dataset.awLoadBound) {
        iframe.dataset.awLoadBound = '1';
        iframe.addEventListener('load', function () { layout(); });
      }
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
    var target = e.target && e.target.closest ? e.target.closest('[data-aw-story], [data-aw-refresh], [data-aw-zoom]') : null;
    if (!target || !root.contains(target)) return;
    if (target.hasAttribute('data-aw-zoom')) {
      var zoomed = root.classList.toggle('is-zoomed');
      target.setAttribute('aria-pressed', String(zoomed));
      target.textContent = zoomed ? '还原画布' : '放大画布';
      layout();
      return;
    }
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
    if (target.hasAttribute('data-aw-refresh')) { renderStage(); return; }
  });
  root.addEventListener('kw:tabs-change', function (e) {
    var detail = (e && e.detail) || {};
    if (detail.key === 'aw-end-mode') {
      if (detail.value === 'all' || story.ends.some(function (end) { return end.id === detail.value; })) { st.ends = detail.value; applyAll(); }
      return;
    }
    if (detail.key === 'aw-theme') {
      if (story.themes.indexOf(detail.value) >= 0) { st.theme = detail.value; applyAll(); }
    }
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
document.addEventListener('click', function (e) {
  var target = e.target && e.target.closest ? e.target : null;
  if (!target) return;
  var copy = target.closest('[data-copy-prompt]');
  if (copy) {
    var text = copy.getAttribute('data-copy-prompt') || '';
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(function () {});
    var old = copy.textContent;
    copy.textContent = '已复制';
    window.setTimeout(function () { copy.textContent = old; }, 1200);
  }
});

const initialHash = location.hash && location.hash.indexOf('#/') === 0 ? location.hash.slice(2) : '';
const initialSpec = initialHash || boot.route;
if (initialSpec === boot.route) {
  upsertTab(initialSpec, boot.title);
  renderTabs();
  initAssetWorkbench();
  initAssetOverview();
  if (window.KwTabs) window.KwTabs.refresh();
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
  const iconForShell = reactIconForShell(frontendDir);
  const markup = (node: React.ReactNode): string => renderToStaticMarkup(React.createElement(React.Fragment, null, node as never));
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
    const contextNode = context ? React.createElement(ConsoleNavContext as never, { context, icon: iconForShell }) : null;
    return {
      primaryHtml: markup(contextNode) + markup(React.createElement(ConsoleNavSections as never, { sections, icon: iconForShell })),
      drawerHtml: '',
      // Console 局部导航的路径已在侧栏上下文块里展示；内容区不再插入一行面包屑。
      breadcrumbHtml: '',
      local: context !== undefined,
    };
  }
  if (layoutId === 'topnav') {
    const sections = toTopnavNavSections(view.sections);
    return {
      primaryHtml: markup(React.createElement(TopnavNav as never, { sections, icon: iconForShell, context })),
      drawerHtml: markup(React.createElement(TopnavDrawerNav as never, { sections, icon: iconForShell, context })),
      breadcrumbHtml: markup(React.createElement(TopnavBreadcrumb as never, { context: breadcrumbContext, icon: iconForShell })),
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

const { ConsoleShell, ConsoleNavContext, ConsoleContentBreadcrumb, ConsoleNavSections } = createConsoleShellBinding(React);
const { TopnavShell, TopnavNav, TopnavDrawerNav, TopnavBreadcrumb } = createTopnavShellBinding(React);

function serializeBoot(boot: unknown): string {
  return JSON.stringify(boot)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** 文档信封（head / 样式 / 启动脚本 / 壳运行时）；壳与页面结构由布局 React 绑定产出，应用不自拼壳标记。 */
function shellDocumentHtml(input: {
  appTitle: string;
  documentTitle?: string;
  pageTitle: string;
  theme: string;
  stylesheets: readonly string[];
  appCss: string;
  spriteHtml: string;
  bodyMarkup: string;
  boot: unknown;
  runtimeScript: string;
  clientScript: string;
}): string {
  const stylesheets = input.stylesheets.map((href) => `<link rel="stylesheet" href="${esc(href)}">`).join('\n');
  const appCss = input.appCss ? `<style>${input.appCss}</style>` : '';
  return `<!doctype html>
<html lang="zh-CN" data-theme="${esc(input.theme)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="application-name" content="${esc(input.appTitle)}">
<title>${esc(input.documentTitle ?? input.appTitle)} · ${esc(input.pageTitle)}</title>
${stylesheets}
${appCss}
</head>
<body>
${input.spriteHtml}
${input.bodyMarkup}
<script>window.__KAIWU_BOOT__ = ${serializeBoot(input.boot)};</script>
<script type="module">${input.runtimeScript}
${input.clientScript}</script>
</body>
</html>`;
}

function reactIconForShell(frontendDir: string): (iconId: string, options?: { size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }) => React.ReactElement {
  return (iconId, iconOptions) => {
    const className = iconOptions?.className === undefined ? 'kw-icon' : `kw-icon ${iconOptions.className}`;
    return React.createElement('svg', {
      className, 'data-size': iconOptions?.size ?? 'md', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
    }, React.createElement('use', { href: `#icon-${resolveAppIconName(iconId, frontendDir)}` }));
  };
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
    'circle-check',
    'circle-alert',
    ...topActions.flatMap((item) => (item.iconId ? [item.iconId] : [])),
    'layout-grid',
    ...collectNavIconIds(navView.sections),
    ...summary.items.map((item) => item.iconId),
    ...registry.routes.values().map((route) => route.iconId ?? 'home'),
  ];
  const spriteHtml = renderIconSprite(spriteIds, frontendDir);
  const shellIcon = reactIconForShell(frontendDir);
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
    const bodyMarkup = renderToStaticMarkup(React.createElement(ConsoleShell as unknown as React.FC<Record<string, unknown>>, {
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
      tabs,
      statuses: summary.items.map((item) => ({ level: item.level, stale: item.stale, iconId: item.iconId, label: item.label, detail: item.detail })),
      ...(page.react === undefined ? { pageMarkup: page.html ?? '' } : { page: page.react }),
      overlayMarkup: '',
      icon: shellIcon,
    }));
    return shellDocumentHtml({
      appTitle: brand.fullName,
      documentTitle: brand.internationalName,
      pageTitle: page.title,
      theme: 'cockpit',
      stylesheets,
      appCss: appCss(),
      spriteHtml,
      bodyMarkup,
      boot,
      runtimeScript: consoleShellRuntimeScript(),
      clientScript: clientScript(),
    });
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
    const bodyMarkup = renderToStaticMarkup(React.createElement(TopnavShell as unknown as React.FC<Record<string, unknown>>, {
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
      ...(page.react === undefined ? { pageMarkup: page.html ?? '' } : { page: page.react }),
      overlayMarkup: '',
      icon: shellIcon,
    }));
    return shellDocumentHtml({
      appTitle: brand.fullName,
      documentTitle: brand.internationalName,
      pageTitle: page.title,
      theme: 'cockpit',
      stylesheets,
      appCss: appCss(),
      spriteHtml,
      bodyMarkup,
      boot,
      runtimeScript: topnavShellRuntimeScript(),
      clientScript: clientScript(),
    });
  }

  throw new Error(`布局 ${layoutId} 已通过槽位预检，但缺少统一应用装配适配器`);
}
