/** 统一应用骨架渲染（第二层）：唯一 Shell 文档，五区结构与模块内容全部由注册表装配。
 *  外观、几何与图标只消费 `platform/frontend` 的驾驶舱资产栈（cockpit-tokens → cockpit-theme → base-primitives → svg-icons → console/shell.css）；
 *  Shell 结构由 console 布局 React 绑定装配；本文件不定义第二套壳样式，只保留页面内容区（模块 HTML）的排版类；资产体验中心样式也在此收口。 */
import { createHash } from 'node:crypto';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { esc } from './html.ts';
import { memoized } from './fs-track.ts';
import { layoutStylesheets } from './assets.ts';
import { DEFAULT_FRONTEND_DIR, renderIcon, renderIconSprite, resolveAppIconName } from './icons.ts';
import { appNavigation, appRegistry, appShellProfile, bottomStatus, defaultRouteId, renderRouteTitle, renderRouteWithData } from './registry.ts';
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
import { createTopnavShellBinding } from '../frontend/layouts/topnav/src/bindings/react.ts';
import { openTab } from '../frontend/layouts/console/src/tabs.ts';
import { appHref } from './links.ts';
import { preflightNavigation, type NavigationResolution, type NavigationTarget, type ResolvedNavigationNode, type ResolvedNavigationSection } from '../public/contracts/navigation/src/index.ts';
import { RENDER_MODES } from './render-modes/index.ts';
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
html,body,#kaiwu-root{height:100%}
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

export interface NavigationFragment {
  primaryHtml: string;
  drawerHtml: string;
  breadcrumbHtml: string;
  local: boolean;
  /** 结构化导航（框架客户端据此重渲染，不再回写 innerHTML）。 */
  navSections?: readonly ConsoleNavSection[];
  navContext?: ConsoleNavContext;
}

function targetHref(target: NavigationTarget | undefined, policy: NavHrefPolicy): string | undefined {
  return target ? policy(target) : undefined;
}

function toConsoleNavButton(node: ResolvedNavigationNode, policy: NavHrefPolicy, fallbackIcon = 'box'): ConsoleNavButton {
  const target = node.target;
  const href = targetHref(target, policy);
  return {
    id: node.id,
    routeId: target?.routeId ?? '',
    ...(href === undefined ? {} : { href }),
    label: node.labelKey,
    iconId: node.iconId ?? fallbackIcon,
    active: node.active,
    ...(node.activeTrail ? { activeTrail: true } : {}),
    state: node.state,
    expanded: node.expanded,
    ...(node.subtitle === undefined ? {} : { subtitle: node.subtitle }),
    ...(node.badge === undefined ? {} : { badge: node.badge }),
    ...(node.children === undefined ? {} : { children: node.children.map((child) => toConsoleNavButton(child, policy, node.iconId ?? fallbackIcon)) }),
  };
}

function toConsoleNavSections(sections: readonly ResolvedNavigationSection[], policy: NavHrefPolicy): ConsoleNavSection[] {
  return sections.map((section) => ({
    id: section.id,
    ...(section.labelKey === undefined ? {} : { label: section.labelKey }),
    system: section.role === 'utility',
    items: section.items.map((item) => toConsoleNavButton(item, policy)),
  }));
}

function toTopnavNavItem(node: ResolvedNavigationNode, policy: NavHrefPolicy, fallbackIcon = 'box'): TopnavNavItem {
  const target = node.target;
  const href = targetHref(target, policy);
  return {
    id: node.id,
    routeId: target?.routeId ?? '',
    ...(href === undefined ? {} : { href }),
    label: node.labelKey,
    iconId: node.iconId ?? fallbackIcon,
    ...(node.active ? { active: true } : {}),
    ...(node.activeTrail ? { activeTrail: true } : {}),
    state: node.state,
    ...(node.badge === undefined ? {} : { badge: node.badge }),
    ...(node.children === undefined ? {} : { children: node.children.map((child) => toTopnavNavItem(child, policy, node.iconId ?? fallbackIcon)) }),
  };
}

function toTopnavNavSections(sections: readonly ResolvedNavigationSection[], policy: NavHrefPolicy): TopnavNavSection[] {
  return sections.map((section) => ({
    id: section.id,
    ...(section.labelKey === undefined ? {} : { label: section.labelKey }),
    system: section.role === 'utility',
    items: section.items.map((item) => toTopnavNavItem(item, policy)),
  }));
}

function toNavContext(view: NavigationResolution, policy: NavHrefPolicy): ConsoleNavContext | undefined {
  if (view.root.mode !== 'local') return undefined;
  const backHref = targetHref(view.root.backTarget, policy);
  return {
    title: view.root.labelKey ?? '',
    ...(view.root.iconId === undefined ? {} : { iconId: view.root.iconId }),
    ...(backHref === undefined ? {} : { backHref, backLabel: '返回' }),
    breadcrumb: view.breadcrumb.map((item) => {
      const href = targetHref(item.target, policy);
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

const navPreflightCache = new WeakMap<object, WeakSet<object>>();

function assertNavigationReady(layoutId: string, frontendDir: string, view: NavigationResolution): void {
  // loadNavigationCapabilities 走 fs-track，调用它本身即把 capabilities.json 依赖上抛给外层派生。
  const capabilities = loadNavigationCapabilities(layoutId, frontendDir);
  if (!capabilities) throw new Error(`布局 ${layoutId} 缺少有效的 appearance/navigation.json（kaiwu.navigation-layout/1）`);
  if (navPreflightCache.get(capabilities)?.has(view)) return;
  const preflight = preflightNavigation(capabilities, view);
  if (!preflight.ok) throw new Error(`布局 ${layoutId} 无法承载当前导航：${preflight.diagnostics.map((item) => item.message).join('；')}`);
  let okViews = navPreflightCache.get(capabilities);
  if (!okViews) { okViews = new WeakSet(); navPreflightCache.set(capabilities, okViews); }
  okViews.add(view);
}

/** 按当前路由与参数解析导航，并生成目标布局的导航 DOM 片段（首屏与客户端切换共用）。 */
export function renderNavigationUpdate(
  ctx: AppContext,
  layoutId: string,
  routeId: string,
  params: Readonly<Record<string, string>> | undefined,
  frontendDir: string = DEFAULT_FRONTEND_DIR,
): NavigationFragment {
  const paramsKey = params === undefined ? '' : JSON.stringify(Object.entries(params).sort());
  return memoized(
    `navigation:${contextFingerprint(ctx)}:${layoutId}:${routeId}:${paramsKey}:${frontendDir}`,
    () => buildNavigationUpdate(ctx, layoutId, routeId, params, frontendDir),
  );
}

function buildNavigationUpdate(
  ctx: AppContext,
  layoutId: string,
  routeId: string,
  params: Readonly<Record<string, string>> | undefined,
  frontendDir: string,
): NavigationFragment {
  const navHref = defaultNavHref(ctx);
  const view = appNavigation(ctx, { routeId, ...(params === undefined ? {} : { params }) });
  assertNavigationReady(layoutId, frontendDir, view);
  const iconForShell = reactIconForShell(frontendDir);
  const markup = (node: React.ReactNode): string => renderToString(React.createElement(React.Fragment, null, node as never));
  const context = toNavContext(view, navHref);
  // 全局主导航已有树形导航高亮与标签页定位，不再在内容区顶部重复面包屑；只有局部导航（换根）才需要路径补位。
  const breadcrumbContext = view.root.mode !== 'local' || view.breadcrumb.length === 0 ? undefined : {
    title: view.root.labelKey ?? '',
    ...(view.root.iconId === undefined ? {} : { iconId: view.root.iconId }),
    breadcrumb: view.breadcrumb.map((item) => {
      const href = targetHref(item.target, navHref);
      return {
        label: item.labelKey,
        ...(href === undefined ? {} : { href }),
        current: item.current,
      };
    }),
  };
  if (layoutId === 'console') {
    const sections = toConsoleNavSections(view.sections, navHref);
    const contextNode = context ? React.createElement(ConsoleNavContext as never, { context, icon: iconForShell }) : null;
    return {
      primaryHtml: markup(contextNode) + markup(React.createElement(ConsoleNavSections as never, { sections, icon: iconForShell })),
      drawerHtml: '',
      // Console 局部导航的路径已在侧栏上下文块里展示；内容区不再插入一行面包屑。
      breadcrumbHtml: '',
      local: context !== undefined,
      navSections: sections,
      ...(context === undefined ? {} : { navContext: context }),
    };
  }
  if (layoutId === 'topnav') {
    const sections = toTopnavNavSections(view.sections, navHref);
    return {
      primaryHtml: markup(React.createElement(TopnavNav as never, { sections, icon: iconForShell, context })),
      drawerHtml: markup(React.createElement(TopnavDrawerNav as never, { sections, icon: iconForShell, context })),
      breadcrumbHtml: markup(React.createElement(TopnavBreadcrumb as never, { context: breadcrumbContext, icon: iconForShell })),
      local: context !== undefined,
      // 结构化导航是客户端唯一来源；标记只服务预览与历史通道，客户端不接受 HTML。
      navSections: sections,
      ...(context === undefined ? {} : { navContext: context }),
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
  /** 是否挂载客户端入口：静态导出只需要标记与样式，不序列化应用载荷。缺省挂载。 */
  clientScript?: boolean;
}

/** 导航目标到链接的转换口径：同一份导航模型既能服务 hash 路由，也能服务多页静态站点。 */
export type NavHrefPolicy = (target: NavigationTarget) => string;

function defaultNavHref(ctx: AppContext): NavHrefPolicy {
  return (target) => appHref(ctx, target.routeId, target.params);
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
/** 客户端入口包的固定路由；`server.ts` 以同一常量提供服务。 */
export const APP_CLIENT_ROUTE = '/client.js';
/** 资产预览客户端入口：预览页与统一应用同一套绑定，只是各自一个包。 */
export const PREVIEW_CLIENT_ROUTE = '/preview-client.js';

/**
 * 组装客户端入口的壳模型：外壳绑定的同一份入参（去掉函数与页面节点）+ 首屏页面标记 + 图标名映射。
 * 客户端据此 hydration，不重新推导任何服务端已经决定的装配结果。
 *
 * 页面节点与浮层节点不进载荷：客户端按 `/api/data` 回来的数据自己渲染这两处（`client/app.ts` 里
 * `page`、`overlay` 都是本地组件树覆盖上去的），序列化元素树只会把首屏标记再付一遍字节。
 */
function clientPayload(
  layout: 'console' | 'topnav',
  model: Record<string, unknown>,
  route: string,
  boot: unknown,
  iconNames: Record<string, string>,
  page: unknown,
): unknown {
  const { page: _pageNode, overlay: _overlayNode, ...shellModel } = model;
  return { layout, model: shellModel, page, iconNames, boot, route };
}

function serializePayload(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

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
  /** 布局壳的遗留运行时脚本（迁移期保留；React 绑定接管交互的布局不再注入）。 */
  runtimeScript?: string;
  /** 客户端入口的壳模型：与首屏标记来自同一份绑定入参，供 hydration 复用。 */
  appPayload?: unknown;
  /** 客户端入口包地址；缺省时不加载，文档保持纯服务端渲染。 */
  clientScriptSrc?: string;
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
${input.appPayload === undefined ? input.bodyMarkup : `<div id="kaiwu-root">${input.bodyMarkup}</div>`}
<script>window.__KAIWU_BOOT__ = ${serializeBoot(input.boot)};</script>
${input.appPayload === undefined ? '' : `<script>window.__KAIWU_APP__ = ${serializePayload(input.appPayload)};</script>
`}${input.runtimeScript === undefined ? '' : `<script type="module">${input.runtimeScript}</script>
`}${input.clientScriptSrc === undefined ? '' : `<script type="module" src="${esc(input.clientScriptSrc)}"></script>
`}</body>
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
  const navHref = defaultNavHref(ctx);
  const navView = appNavigation(ctx, { routeId, ...(options.params === undefined ? {} : { params: options.params }) });
  assertNavigationReady(layoutId, frontendDir, navView);
  const navContext = toNavContext(navView, navHref);
  // 渲染时机由应用形态声明：csr 时首屏不出页面内容，由客户端拉数据后渲染；ssr/static 出完整首屏。
  const clientOnly = !RENDER_MODES[ctx.renderMode].emitsPageMarkup;
  const resolved = clientOnly ? null : renderRouteWithData(ctx, routeId, options.params);
  const page = resolved === null
    ? { title: renderRouteTitle(ctx, routeId, options.params), view: null }
    : resolved.page;
  // 页面已数据化时，把同一次装载的结果一并交给客户端，客户端用同一份视图渲染，hydration 才与首屏一致。
  const pageLoaded = resolved?.loaded ?? null;
  const pagePayload = clientOnly || pageLoaded === null ? null : { mode: 'data' as const, route: routeId, title: pageLoaded.title, data: pageLoaded.data };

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
  const projectSwitcher = {
    label: projectSwitcherLabel,
    iconId: brand.markIconId,
    href: navHref({ routeId: brand.homeRoute ?? 'workspace.overview' }),
  };
  const accountMenuItems: ConsoleAccountMenuItem[] = [
    { id: 'workspace', label: '工作空间', href: navHref({ routeId: 'workspace.overview' }) },
    { id: 'projects', label: '我的项目', href: navHref({ routeId: 'projects.list' }) },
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
  const iconNames: Record<string, string> = {};
  for (const name of spriteIds) iconNames[name] = resolveAppIconName(name, frontendDir);
  for (const [id, name] of Object.entries(routeIcons)) iconNames[id] = name;
  const shellIcon = reactIconForShell(frontendDir);
  const stylesheets = layoutStylesheets(layoutId);

  if (layoutId === 'console') {
    const primaryNavBoundToSide = sideSlots.some((entry) => entry.slot === 'primary-nav');
    if (!primaryNavBoundToSide) throw new Error(`布局 ${layoutId} 的声明未把 primary-nav 绑定到 side，不能装配侧栏主导航`);
    const navSections: ConsoleNavSection[] = toConsoleNavSections(navView.sections, navHref);
    const initialTabState = openTab({ tabs: [], activeId: null }, { viewId: routeId, title: page.title, contextKey: 'local', iconId: activeIconId });
    const tabs: ConsoleTabView[] = initialTabState.tabs.map((tab) => ({
      id: tab.id,
      viewId: tab.viewId,
      title: tab.title,
      ...(tab.iconId === undefined ? {} : { iconId: tab.iconId }),
      href: appHref(ctx, routeId, options.params),
      pinned: tab.pinned,
      active: tab.id === initialTabState.activeId,
    }));
    const consoleModel: Record<string, unknown> = {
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
      page: page.view as never,
      overlay: null,
    };
    const bodyMarkup = renderToString(React.createElement(ConsoleShell as unknown as React.FC<Record<string, unknown>>, { ...consoleModel, icon: shellIcon }));
    const withClient = options.clientScript !== false;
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
      ...(withClient ? {
        appPayload: clientPayload('console', consoleModel, routeId, boot, iconNames, pagePayload),
        clientScriptSrc: APP_CLIENT_ROUTE,
      } : {}),
    });
  }

  if (layoutId === 'topnav') {
    const primaryNavBoundToHeader = headerSlots.some((entry) => entry.slot === 'primary-nav');
    if (!primaryNavBoundToHeader) throw new Error(`布局 ${layoutId} 的声明未把 primary-nav 绑定到 header，不能装配顶栏主导航`);
    const topnavSections: TopnavNavSection[] = toTopnavNavSections(navView.sections, navHref);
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
    const topnavModel: Record<string, unknown> = {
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
      page: page.view as never,
      overlay: null,
    };
    const bodyMarkup = renderToString(React.createElement(TopnavShell as unknown as React.FC<Record<string, unknown>>, { ...topnavModel, icon: shellIcon }));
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
      ...(options.clientScript === false ? {} : {
        appPayload: clientPayload('topnav', topnavModel, routeId, boot, iconNames, pagePayload),
        clientScriptSrc: APP_CLIENT_ROUTE,
      }),
    });
  }

  throw new Error(`布局 ${layoutId} 已通过槽位预检，但缺少统一应用装配适配器`);
}

/**
 * 上下文指纹：除装配时刻外每个字段都参与，工作区、资产投影、能力目录任一变化都会换键。
 * 渲染期读到的资源文件（图标、布局声明）不在这里，由 fs-track 的签名负责失效。
 */
const fingerprintCache = new WeakMap<AppContext, string>();

export function contextFingerprint(ctx: AppContext): string {
  const cached = fingerprintCache.get(ctx);
  if (cached !== undefined) return cached;
  const parts: string[] = [];
  const fields = ctx as unknown as Record<string, unknown>;
  for (const key of Object.keys(fields).sort()) {
    if (key === 'generatedAt') continue;
    parts.push(key, digestOf(fields[key]));
  }
  const fingerprint = createHash('sha1').update(parts.join('\u0000')).digest('hex');
  fingerprintCache.set(ctx, fingerprint);
  return fingerprint;
}

/**
 * 派生表（资产投影、展示目录等）只在文件签名变化时换实例，因此对象身份即可代表内容：
 * 同一实例不再重复序列化，几十 KB 的投影不必每次请求重算一遍摘要。
 */
const digestCache = new WeakMap<object, string>();

function digestOf(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
  const hit = digestCache.get(value as object);
  if (hit !== undefined) return hit;
  const digest = createHash('sha1').update(JSON.stringify(value) ?? 'undefined').digest('hex');
  digestCache.set(value as object, digest);
  return digest;
}

/** 文档渲染结果的内容寻址键；参数按名排序，同一组参数不因书写顺序换键。 */
export function documentRenderKey(ctx: AppContext, options: RenderShellOptions = {}): string {
  const params = options.params === undefined ? '' : JSON.stringify(Object.entries(options.params).sort());
  return `document:${contextFingerprint(ctx)}:${options.layoutId ?? 'console'}:${options.routeId ?? ''}:${params}:${options.frontendDir ?? ''}:${options.clientScript === false ? 'off' : 'on'}`;
}

/** 同一份上下文的重复文档请求复用上次标记；命中只付一次 stat 校验，不重跑 React 装配。 */
export function renderShellDocumentCached(ctx: AppContext, options: RenderShellOptions = {}): string {
  return memoized(documentRenderKey(ctx, options), () => renderShellDocument(ctx, options));
}
