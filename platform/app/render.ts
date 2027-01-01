/** 统一应用骨架渲染（第二层）：唯一 Shell 文档，五区结构与模块内容全部由注册表装配。
 *  外观、几何与图标只消费 `platform/frontend` 的驾驶舱资产栈（cockpit-tokens → cockpit-theme → base-primitives → svg-icons → console/shell.css）；
 *  Shell 结构由当前框架的布局薄绑定装配；本文件不定义第二套壳样式，只保留页面内容区（模块 HTML）的排版类；资产体验中心样式也在此收口。 */
import { createHash } from 'node:crypto';
import { memoizedAsync } from './fs-track.ts';
import { layoutStylesheets } from './assets.ts';
import { PAGE_LAYOUT_IDS, layoutTracks } from '../public/contracts/page-layout/src/index.ts';
import { pageLayoutById } from './page-layouts.ts';
import { DEFAULT_FRONTEND_DIR, renderIconSprite, resolveAppIconName } from './icons.ts';
import { appNavigation, appRegistry, appShellProfile, bottomStatus, defaultRouteId, renderRouteTitle, renderRouteWithData } from './registry.ts';
import { assertShellReady, loadNavigationCapabilities, loadShellLayout, readShellAlgorithms, regionSlots } from './shell.ts';
import { appHref } from './links.ts';
import { preflightNavigation, type NavigationResolution, type NavigationTarget } from '../public/contracts/navigation/src/index.ts';
import { RENDER_MODES } from './render-modes/index.ts';
import { DEFAULT_APP_RENDERER } from './renderers/index.ts';
import { renderDocumentEnvelope } from './document-envelope.ts';
import { assertPageLayoutUsage } from './page-layout-usage.ts';
import type { AppContext, AppRenderer, ShellContentTracks, ShellIconNode, ShellLayoutBinding } from './types.ts';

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
.aw-view-head{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--kw-s-space-field);flex-wrap:wrap}
.aw-view-title{margin:0;font-size:var(--kw-s-font-label);line-height:var(--kw-s-leading-title);font-weight:var(--kw-s-weight-heading)}
.aw-view-desc{margin:var(--kw-s-space-inline) 0 0;font-size:var(--kw-s-font-label);line-height:var(--kw-s-leading-body);color:var(--kw-s-color-label-secondary);max-width:72ch}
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
.aw-ov{position:relative;display:flex;flex-direction:column;gap:var(--kw-s-space-field);min-height:0;min-width:0;font-size:var(--kw-s-font-caption);
  --kw-ov-tone-0:var(--kw-s-color-brand-fill);
  --kw-ov-tone-1:var(--kw-p-color-sky-500);
  --kw-ov-tone-2:var(--kw-p-color-green-500);
  --kw-ov-tone-3:var(--kw-p-color-amber-500);
  --kw-ov-tone-4:var(--kw-p-color-red-500);
  --kw-ov-tone-5:color-mix(in srgb,var(--kw-p-color-brand-500) 55%,var(--kw-p-color-red-500));
  --kw-ov-tone-6:color-mix(in srgb,var(--kw-p-color-sky-500) 55%,var(--kw-p-color-green-500));
  --kw-ov-tone-7:color-mix(in srgb,var(--kw-p-color-amber-500) 55%,var(--kw-p-color-red-500));
  --kw-ov-tone-8:color-mix(in srgb,var(--kw-p-color-brand-500) 55%,var(--kw-p-color-sky-500));
  --kw-ov-tone-9:color-mix(in srgb,var(--kw-p-color-green-500) 55%,var(--kw-p-color-amber-500));
  --ov-tone:var(--kw-ov-tone-0)}
.aw-ov-row>.kw-btn{flex:none;margin-left:auto}
.aw-ov-controls{display:flex;flex-direction:column;gap:0;flex:none;min-width:0}
.aw-ov-row{display:flex;align-items:center;gap:1px;min-width:0}
.aw-ov-row[hidden]{display:none}
.aw-ov-row+.aw-ov-row{border-top:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)}
.aw-ov-row .kw-row.kw-tabs{flex:1 1 auto;min-width:0}
/* 应用维度的多组切换并排会互相挤到只剩半截：允许整组换行，每一组按自身内容宽排，全部选项都露出来。 */
.aw-ov-row[data-aw-ov-dims]{flex-wrap:wrap;row-gap:0}
.aw-ov-row[data-aw-ov-dims]>*{flex:0 1 auto;min-width:max-content}
/* 布局这一维选项最多（13 种形态），让它独占整行再自己换行，其余维度跟在下一行。 */
.aw-ov-row[data-aw-ov-dims]>:first-child{flex:1 1 100%;min-width:0}
/* 13 种形态一行放不下：这组页签自身换行铺满，不留「更多」省略。 */
.aw-ov-row[data-aw-ov-dims] .kw-tabs.kw-row{height:auto}
/* 选项多到装不下时不折叠：轨道整体换行，13 种形态一次全露出来。 */
.aw-ov-row[data-aw-ov-dims] .kw-tabs__track{flex-wrap:wrap;overflow:visible;row-gap:0}
.aw-ov-row[data-aw-ov-dims] .kw-tabs__tab{flex:0 0 auto}
.aw-ov--only-controls,.aw-ov--only-preview{height:100%;min-height:0}
.aw-ov--only-preview .aw-ov-stage{min-height:0}
.aw-ov-stage{position:relative;flex:1 1 auto;min-height:240px;display:flex;flex-direction:column;min-width:0;background:var(--kw-s-color-surface-sunken);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);overflow:hidden}
.aw-ov-stagebar{flex:none;display:flex;align-items:center;justify-content:space-between;gap:var(--kw-s-space-field);min-width:0;padding:0 var(--kw-s-space-field);border-bottom:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);background:var(--kw-s-color-surface-panel)}
.aw-ov-context{display:flex;align-items:center;gap:var(--kw-s-space-inline);min-width:0;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-ov-context strong{color:var(--kw-s-color-label-primary);font-weight:var(--kw-s-weight-heading);overflow:hidden;text-overflow:ellipsis}
.aw-ov-version{color:var(--kw-s-color-label-tertiary);font-variant-numeric:tabular-nums}
.aw-ov-sep{color:var(--kw-s-color-border-l3)}
.aw-ov-endbar{display:flex;align-items:center;gap:var(--kw-s-space-half);flex:0 0 auto}
.aw-ov-endbar .kw-row.kw-tabs{border-bottom:0}
.aw-ov-library-btn{flex:none;margin-inline-start:auto;display:inline-flex;align-items:center;gap:var(--kw-s-space-half);padding:2px var(--kw-s-space-inline);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-raised);color:var(--kw-s-color-label-primary);font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-heading);cursor:pointer}
.aw-ov-library-btn:hover{background:var(--kw-s-color-bg-hover);border-color:var(--kw-s-color-border-brand);color:var(--kw-s-color-label-brand)}
.aw-ov-loaded-instance{color:var(--kw-s-color-label-brand);font-weight:var(--kw-s-weight-heading)}
.aw-ov-devices{display:inline-flex;align-items:center;gap:2px;padding:1px;border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-sunken)}
.aw-ov-device-btn{display:inline-flex;align-items:center;justify-content:center;width:26px;height:22px;padding:0;border:0;border-radius:var(--kw-s-radius-small);background:transparent;color:var(--kw-s-color-label-tertiary);cursor:pointer}
.aw-ov-device-btn:hover{color:var(--kw-s-color-label-primary);background:var(--kw-s-color-bg-hover)}
.aw-ov-device-btn.is-active{background:var(--kw-s-color-surface-panel);color:var(--kw-s-color-label-brand);box-shadow:var(--kw-s-shadow-1)}
.aw-ov-rowkey{color:var(--kw-s-color-label-tertiary);white-space:nowrap}
.aw-ov-fullscreen{margin-inline-start:var(--kw-s-space-inline);color:var(--kw-s-color-link);text-decoration:none;white-space:nowrap;font-weight:var(--kw-s-weight-heading)}
.aw-ov-fullscreen:hover{text-decoration:underline}
.aw-ov-fullscreen.is-locked{color:var(--kw-s-color-label-tertiary);cursor:not-allowed}
.aw-ov-instance-error{flex:none;padding:var(--kw-s-space-half) var(--kw-s-space-field);color:var(--kw-s-color-state-danger);font-weight:var(--kw-s-weight-heading);background:var(--kw-s-color-state-danger-soft)}
.aw-ov-theme-inspector{display:flex;flex-direction:column;gap:var(--kw-s-space-inline)}
.aw-ov-theme-list{display:flex;flex-direction:column;gap:var(--kw-s-space-half)}
.aw-ov-theme-card{display:flex;align-items:center;gap:var(--kw-s-space-inline);padding:var(--kw-s-space-half) var(--kw-s-space-inline);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-panel);cursor:pointer}
.aw-ov-theme-card:hover{border-color:var(--kw-s-color-border-brand);background:var(--kw-s-color-bg-hover)}
.aw-ov-theme-card.is-active{border-color:var(--kw-s-color-border-brand);background:var(--kw-s-color-brand-soft)}
.aw-ov-theme-swatches{display:inline-flex;gap:2px;flex:none}
.aw-ov-theme-swatches i{display:block;width:10px;height:18px;border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2);border-radius:2px}
.aw-ov-theme-main{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1 1 auto}
.aw-ov-theme-main strong{font-size:var(--kw-s-font-body);color:var(--kw-s-color-label-primary)}
.aw-ov-theme-meta{font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-ov-theme-link{color:var(--kw-s-color-link);text-decoration:none;font-size:var(--kw-s-font-caption);white-space:nowrap}
.aw-lib{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:var(--kw-s-space-field);padding:var(--kw-s-space-field);box-sizing:border-box;overflow:auto;background:var(--kw-s-color-surface-canvas)}
.aw-lib-head{display:flex;align-items:center;gap:var(--kw-s-space-inline);flex:0 0 auto}
.aw-lib-head strong{font-size:var(--kw-s-font-body);color:var(--kw-s-color-label-primary)}
.aw-lib-sub{font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-lib-back{margin-inline-start:auto;color:var(--kw-s-color-link);text-decoration:none;font-size:var(--kw-s-font-caption);white-space:nowrap}
.aw-lib-back:hover{text-decoration:underline}
.aw-lib-body{flex:1 1 auto;min-height:0;display:flex;gap:var(--kw-s-space-field);align-items:flex-start}
.aw-lib-filters{flex:0 0 168px;display:flex;flex-direction:column;gap:var(--kw-s-space-field);padding:var(--kw-s-space-inline);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);background:var(--kw-s-color-surface-panel)}
.aw-lib-filter-group{display:flex;flex-direction:column;gap:2px}
.aw-lib-filter-group strong{font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);font-weight:var(--kw-s-weight-heading);padding-bottom:var(--kw-s-space-half)}
.aw-lib-filter-row{display:flex;align-items:center;justify-content:space-between;gap:var(--kw-s-space-half);padding:3px var(--kw-s-space-half);border-radius:var(--kw-s-radius-small);color:var(--kw-s-color-label-secondary);font-size:var(--kw-s-font-caption);text-decoration:none;white-space:nowrap}
.aw-lib-filter-row small{color:var(--kw-s-color-label-tertiary)}
.aw-lib-filter-row:hover{background:var(--kw-s-color-bg-hover);color:var(--kw-s-color-label-primary)}
.aw-lib-filter-row.is-active{background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);font-weight:var(--kw-s-weight-heading)}
.aw-lib-filter-row.is-reserved{opacity:.65}
.aw-lib-grid{flex:1 1 auto;min-width:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:var(--kw-s-space-field);align-content:start}
.aw-lib-card{display:flex;flex-direction:column;border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);background:var(--kw-s-color-surface-panel);overflow:hidden;text-decoration:none;color:inherit}
.aw-lib-card:hover{border-color:var(--kw-s-color-border-brand);box-shadow:var(--kw-s-shadow-1)}
.aw-lib-thumb{position:relative;height:148px;overflow:hidden;border-bottom:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);background:var(--kw-s-color-surface-sunken)}
.aw-lib-thumb iframe{width:1024px;height:640px;border:0;transform:scale(.31);transform-origin:top left;pointer-events:none}
.aw-lib-card-body{display:flex;flex-direction:column;gap:4px;padding:var(--kw-s-space-inline)}
.aw-lib-card-head{display:flex;align-items:center;justify-content:space-between;gap:var(--kw-s-space-half)}
.aw-lib-card-head strong{font-size:var(--kw-s-font-body);color:var(--kw-s-color-label-primary)}
.aw-lib-entitlement{flex:none;padding:1px var(--kw-s-space-half);border-radius:var(--kw-s-radius-small);background:var(--kw-s-color-brand-soft);color:var(--kw-s-color-label-brand);font-size:var(--kw-s-font-caption)}
.aw-lib-card-meta{display:flex;align-items:center;gap:var(--kw-s-space-half);font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-lib-tags{display:flex;flex-wrap:wrap;gap:4px}
.aw-lib-tags span{padding:1px var(--kw-s-space-half);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-small);font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary)}
.aw-ov-body{flex:1 1 auto;min-height:0;min-width:0;display:flex;overflow:hidden}
.aw-ov-canvas{flex:1 1 auto;min-width:0;min-height:0;display:flex;align-items:center;justify-content:center;padding:var(--kw-s-space-field);box-sizing:border-box;overflow:hidden;position:relative}
.aw-ov-frame{position:relative;display:flex;align-items:center;justify-content:center;min-width:0;min-height:0;max-width:100%;max-height:100%}
.aw-ov-viewport{position:relative;overflow:hidden;border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-canvas);box-shadow:var(--kw-s-shadow-1);flex:none}
.aw-ov-viewport iframe{position:absolute;left:0;top:0;border:0;transform-origin:top left;background:transparent;display:block}
.aw-ov-partition{width:min(880px,100%);height:min(560px,100%);gap:6px;padding:6px;box-sizing:border-box;background:var(--kw-s-color-surface-canvas);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control);box-shadow:var(--kw-s-shadow-1);overflow:hidden}
.aw-ov-partition-region{display:flex;flex-direction:column;gap:2px;min-width:0;min-height:0;overflow:hidden;padding:6px 8px;box-sizing:border-box;border:var(--kw-s-border-hairline) dashed var(--kw-s-color-border-l2);border-radius:var(--kw-s-radius-sm);background:var(--kw-s-color-bg-surface)}
.aw-ov-partition-label{font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-caption);color:var(--kw-s-color-label-tertiary);letter-spacing:.02em}
.aw-ov-partition-slot{font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-caption);color:var(--kw-s-color-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-ov-overlay{position:absolute;inset:0;pointer-events:none;z-index:2}
/* 分区标注默认淡出：不指过来就只剩一条极淡的界线，画布上看到的是真实外壳而不是调试层。 */
.aw-ov-region-hot{position:absolute;pointer-events:auto;display:block;padding:0;border:var(--kw-s-border-hairline) solid color-mix(in srgb,var(--ov-tone) 18%,transparent);border-radius:var(--kw-s-radius-small);background:transparent;cursor:pointer;box-sizing:border-box;transition:border-color .14s ease,background .14s ease,box-shadow .14s ease}
.aw-ov-region-hot:hover{border:var(--kw-s-border-focus) solid var(--ov-tone);background:color-mix(in srgb,var(--ov-tone) 7%,transparent)}
.aw-ov-region-hot[aria-pressed="true"],.aw-ov-region-hot.is-region-focus{border:var(--kw-s-border-focus) solid var(--ov-tone);border-width:2px;background:color-mix(in srgb,var(--ov-tone) 15%,transparent);z-index:1}
.aw-ov-region-hot:focus-visible{outline:none;box-shadow:var(--kw-s-color-focus-ring)}
.aw-ov-region-tag{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:inline-flex;align-items:center;justify-content:center;gap:var(--kw-s-space-half);padding:1px var(--kw-s-space-inline);background:color-mix(in srgb,var(--kw-p-color-neutral-0) 78%,transparent);color:var(--kw-p-color-neutral-500);border-radius:var(--kw-s-radius-control);font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-heading);letter-spacing:.02em;line-height:1.4;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .14s ease}
.aw-ov-region-hot:hover .aw-ov-region-tag,.aw-ov-region-hot:focus-visible .aw-ov-region-tag,.aw-ov-region-hot[aria-pressed="true"] .aw-ov-region-tag,.aw-ov-region-hot.is-region-focus .aw-ov-region-tag{opacity:1}
.aw-ov-region-tag b{color:var(--ov-tone)}
.aw-ov-region-tag em{font-style:normal;color:inherit;font-weight:var(--kw-s-weight-emphasis);font-variant-numeric:tabular-nums}
.aw-ov-region-hot[aria-pressed="true"] .aw-ov-region-tag,.aw-ov-region-hot.is-region-focus .aw-ov-region-tag{background:color-mix(in srgb,var(--kw-p-color-neutral-0) 90%,transparent);color:var(--kw-p-color-neutral-600)}
.aw-ov[data-aw-ov-theme="dark"] .aw-ov-region-tag{background:color-mix(in srgb,var(--kw-p-color-neutral-900) 62%,transparent);color:var(--kw-p-color-neutral-400)}
.aw-ov[data-aw-ov-theme="dark"] .aw-ov-region-hot[aria-pressed="true"] .aw-ov-region-tag{color:var(--kw-p-color-neutral-200)}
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
.aw-ov-region-item-head strong{font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary)}
.aw-ov-region-item-head em{font-style:normal;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);white-space:nowrap}
.aw-ov-region-pick{border:0;text-align:left;font:inherit;color:inherit;cursor:pointer;width:100%;box-sizing:border-box}
.aw-ov-insp-head>.aw-ov-insp-actions{display:flex;flex-direction:row;align-items:center;gap:var(--kw-s-space-field);flex:none;white-space:nowrap;min-width:auto}
.aw-ov-region-group{display:flex;flex-direction:column;gap:var(--kw-s-space-half);padding:var(--kw-s-space-half) var(--kw-s-space-field);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-sunken);box-shadow:inset 0 0 0 var(--kw-s-border-hairline) transparent;transition:opacity .18s ease, background .15s ease;cursor:pointer}
.aw-ov-region-group.is-active{background:var(--kw-s-color-brand-soft);box-shadow:inset 0 0 0 var(--kw-s-border-hairline) var(--kw-s-color-border-brand)}
.aw-ov-region-group.is-dimmed{opacity:.52}
.aw-ov-region-group-head{display:flex;align-items:baseline;justify-content:space-between;gap:var(--kw-s-space-field);width:100%}
.aw-ov-region-group-head:focus-visible{outline:none;box-shadow:var(--kw-s-color-focus-ring)}
.aw-ov-region-group-head strong{font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary)}
.aw-ov-region-group-head em{font-style:normal;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);white-space:nowrap}
.aw-ov-region-chips{display:flex;flex-wrap:wrap;align-items:center;gap:var(--kw-s-space-half)}
.aw-ov-region-hot.is-region-dim{opacity:.38;border-color:var(--kw-s-color-border-l2);background:transparent}
.aw-ov-region-hot.is-region-dim .aw-ov-region-tag{opacity:.4}
.aw-ov-label-wires{position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:58;overflow:visible}
.aw-ov-label-wire-g{transition:opacity .16s ease}
.aw-ov-label-wire-g.is-dim{opacity:.14}
.aw-ov-label-wire{fill:none;stroke:var(--kw-s-color-brand-fill);stroke-width:1.25;stroke-linecap:round;opacity:.6}
.aw-ov-label-wire-draw{stroke-dasharray:1;animation:aw-ov-wire-grow .4s cubic-bezier(.22,1,.36,1) both}
.aw-ov-label-wire-g.is-active .aw-ov-label-wire{stroke-width:2.2;opacity:1}
.aw-ov-label-wire-flow{fill:none;stroke:#ffffff;stroke-width:3.5;stroke-linecap:round;stroke-dasharray:.05 .95;animation:aw-ov-wire-flow 1.4s linear infinite}
.aw-ov-label-wire-dot{fill:var(--kw-s-color-brand-fill);stroke:#ffffff;stroke-width:1.2}
@keyframes aw-ov-wire-grow{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes aw-ov-wire-flow{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
.aw-ov-slot-layer{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:5}
.aw-ov-slot-box{position:absolute;box-sizing:border-box;border:1.5px solid var(--ov-tone);border-radius:var(--kw-s-radius-small);background:color-mix(in srgb,var(--ov-tone) 5%,transparent);pointer-events:auto;cursor:pointer;transition:opacity .16s ease, background .16s ease, border-width .1s ease;animation:aw-ov-box-in .22s ease-out both}
.aw-ov-slot-box.is-degraded{border-style:dashed;background:color-mix(in srgb,var(--ov-tone) 3%,transparent)}
.aw-ov-slot-box.is-dim{opacity:.28}
.aw-ov-slot-box.is-focus{border-width:2.5px;background:color-mix(in srgb,var(--ov-tone) 14%,transparent);box-shadow:0 0 0 3px color-mix(in srgb,var(--ov-tone) 18%,transparent)}
.aw-ov-slot-badge{position:absolute;right:-5px;top:-9px;min-width:17px;height:17px;padding:0 4px;box-sizing:border-box;border-radius:var(--kw-s-radius-small);background:var(--ov-tone);color:var(--kw-s-color-label-on-brand);font-size:11px;font-weight:var(--kw-s-weight-heading);line-height:17px;text-align:center;box-shadow:0 1px 3px rgb(16 24 40 / 18%);pointer-events:none}
.aw-ov-slot-box.is-degraded .aw-ov-slot-badge{background:var(--kw-s-color-surface-primary);color:var(--kw-s-color-state-warning);box-shadow:inset 0 0 0 1.5px var(--kw-s-color-state-warning),0 1px 3px rgb(16 24 40 / 18%)}
.aw-ov-slot-box.is-focus .aw-ov-slot-badge{background:var(--ov-tone);color:var(--kw-s-color-label-on-brand);box-shadow:0 1px 4px rgb(16 24 40 / 26%)}
.aw-ov-slot-name{display:flex;align-items:center;gap:var(--kw-s-space-half);min-width:0}
.aw-ov-slot-detail .aw-ov-slot-num,.aw-ov-slot-row .aw-ov-slot-num{display:inline-flex;align-items:center;justify-content:center;flex:none;width:17px;height:17px;border-radius:var(--kw-s-radius-small);background:var(--kw-s-color-surface-primary);color:var(--ov-tone);font-size:11px;font-weight:var(--kw-s-weight-heading);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ov-tone) 35%,transparent)}
.aw-ov-slot-detail.is-hover,.aw-ov-slot-row.is-hover{background:color-mix(in srgb,var(--ov-tone) 10%,var(--kw-s-color-surface-sunken));box-shadow:inset 3px 0 0 var(--ov-tone),inset 0 0 0 1.5px var(--ov-tone)}
.aw-ov-slot-detail.is-hover .aw-ov-slot-num,.aw-ov-slot-row.is-hover .aw-ov-slot-num{background:var(--ov-tone);color:var(--kw-s-color-label-on-brand);box-shadow:none}
@keyframes aw-ov-box-in{from{opacity:0}to{opacity:1}}
.aw-ov-slot-detail-list{display:flex;flex-direction:column;gap:var(--kw-s-space-half)}
.aw-ov-slot-detail,.aw-ov-slot-row{display:flex;gap:var(--kw-s-space-half);padding:var(--kw-s-space-half) var(--kw-s-space-field);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-sunken);box-shadow:inset 3px 0 0 var(--ov-tone),inset 0 0 0 var(--kw-s-border-hairline) var(--kw-s-color-border-l1);transition:background .14s ease,box-shadow .14s ease;cursor:default}
.aw-ov-slot-detail{flex-direction:column}
.aw-ov-slot-row{flex-direction:row;align-items:center}
.aw-ov-slot-tone-dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--ov-tone)}
.aw-ov-slot-row-main{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1 1 auto}
.aw-ov-slot-row-main strong{font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-ov-slot-row-meta{font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-caption);color:var(--kw-s-color-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-ov-insp-tabs{flex:none;display:flex;align-items:center;padding-bottom:var(--kw-s-space-half);border-bottom:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)}
.aw-ov-insp-tabs .kw-tabs{flex:1 1 auto;min-width:0}
.aw-ov-insp-idle{display:flex;flex-direction:column;gap:var(--kw-s-space-half);padding:var(--kw-s-space-field);border-radius:var(--kw-s-radius-control);background:var(--kw-s-color-surface-sunken);box-shadow:inset 0 0 0 var(--kw-s-border-hairline) var(--kw-s-color-border-l1)}
.aw-ov-insp-idle strong{font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary)}
.aw-ov-insp-idle p{margin:0;font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-caption);color:var(--kw-s-color-label-tertiary)}
.aw-ov-slot-detail-head{display:flex;align-items:center;justify-content:space-between;gap:var(--kw-s-space-half)}
.aw-ov-slot-detail-head strong{font-size:var(--kw-s-font-caption);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary)}
.aw-ov-slot-detail-meta{font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-caption);color:var(--kw-s-color-label-tertiary)}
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
.aw-ov-cell-sub{display:block;padding-block-start:2px;font-size:var(--kw-s-font-caption);color:var(--kw-s-color-label-tertiary);max-width:20ch;overflow:hidden;text-overflow:ellipsis}
.aw-ov-matrix-section .aw-table-wrap{overscroll-behavior-x:contain}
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
  navSections?: unknown;
  navContext?: unknown;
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

function collectNavIconIds(sections: NavigationResolution['sections']): string[] {
  const ids: string[] = [];
  const visit = (node: { iconId?: string; children?: readonly unknown[] }): void => {
    if (node.iconId) ids.push(node.iconId);
    for (const child of node.children ?? []) visit(child as { iconId?: string; children?: readonly unknown[] });
  };
  for (const section of sections) for (const item of section.items) visit(item);
  return ids;
}

const navPreflightCache = new WeakMap<object, WeakSet<object>>();

function assertNavigationReady(layoutId: string, frontendDir: string, view: NavigationResolution): void {
  const capabilities = loadNavigationCapabilities(layoutId, frontendDir);
  if (!capabilities) throw new Error(`布局 ${layoutId} 缺少有效的 appearance/navigation.json（kaiwu.navigation-layout/1）`);
  if (navPreflightCache.get(capabilities)?.has(view)) return;
  const preflight = preflightNavigation(capabilities, view);
  if (!preflight.ok) throw new Error(`布局 ${layoutId} 无法承载当前导航：${preflight.diagnostics.map((item) => item.message).join('；')}`);
  let okViews = navPreflightCache.get(capabilities);
  if (!okViews) { okViews = new WeakSet(); navPreflightCache.set(capabilities, okViews); }
  okViews.add(view);
}

function rendererOf(ctx: AppContext): AppRenderer {
  return ctx.renderer ?? DEFAULT_APP_RENDERER;
}

/** 壳内联图标工厂：图标 id → 雪碧符号名解析 + 当前框架的 SVG 节点构造。 */
function shellIconFor(renderer: AppRenderer, frontendDir: string): ShellIconNode {
  return (iconId, iconOptions) => renderer.icon(resolveAppIconName(iconId, frontendDir), iconOptions);
}

/** 客户端入口包的固定路由；`server.ts` 以同一常量提供服务（按 ctx.renderer.clientEntry 出对应框架 bundle）。 */
export const APP_CLIENT_ROUTE = '/client.js';
export const PREVIEW_CLIENT_ROUTE = '/preview-client.js';

/** 按当前路由与参数解析导航，由布局绑定产出导航模型、由渲染器产出本框架标记（首屏与客户端切换共用）。 */
export function renderNavigationUpdate(
  ctx: AppContext,
  layoutId: string,
  routeId: string,
  params: Readonly<Record<string, string>> | undefined,
  frontendDir: string = DEFAULT_FRONTEND_DIR,
): Promise<NavigationFragment> {
  const paramsKey = params === undefined ? '' : JSON.stringify(Object.entries(params).sort());
  return memoizedAsync(
    `navigation:${contextFingerprint(ctx)}:${rendererOf(ctx).framework}:${layoutId}:${routeId}:${paramsKey}:${frontendDir}`,
    () => buildNavigationUpdate(ctx, layoutId, routeId, params, frontendDir),
  );
}

async function buildNavigationUpdate(
  ctx: AppContext,
  layoutId: string,
  routeId: string,
  params: Readonly<Record<string, string>> | undefined,
  frontendDir: string,
): Promise<NavigationFragment> {
  const renderer = rendererOf(ctx);
  const navHref = defaultNavHref(ctx);
  const view = appNavigation(ctx, { routeId, ...(params === undefined ? {} : { params }) });
  assertNavigationReady(layoutId, frontendDir, view);
  const binding = renderer.layout(layoutId);
  const icon = shellIconFor(renderer, frontendDir);
  const navModel = binding.navigationModel(view, navHref);
  const parts = binding.navigation(navModel, icon);
  const markup = async (nodes: readonly unknown[]): Promise<string> =>
    (await Promise.all(nodes.map((node) => renderer.hydrate(renderer.group(node))))).join('');
  return {
    primaryHtml: await markup(parts.primary),
    drawerHtml: await markup(parts.drawer),
    breadcrumbHtml: await markup(parts.breadcrumb),
    local: navModel.local,
    navSections: navModel.navSections,
    ...(navModel.navContext === undefined ? {} : { navContext: navModel.navContext }),
  };
}

function clientPayload(
  layout: string,
  model: Record<string, unknown>,
  route: string,
  boot: unknown,
  iconNames: Record<string, string>,
  page: unknown,
): unknown {
  const { page: _pageNode, overlay: _overlayNode, contentTracks: rawTracks, ...shellModel } = model as Record<string, unknown> & {
    contentTracks?: ContentTracksModel;
  };
  const contentTracks: ContentTracksModel | undefined = rawTracks;
  // 服务端造的框架元素一旦进载荷，JSON 化后只剩 {type,key,ref,props}，客户端当子节点用就会炸：
  // 载荷只发结构（分区、列轨道、每格归属），每格内容由客户端按同一份页面数据自己求。
  const tracks = contentTracks === undefined
    ? undefined
    : { ...contentTracks, cells: contentTracks.cells.map(({ node: _node, ...cell }) => cell) };
  return {
    layout,
    model: tracks === undefined ? shellModel : { ...shellModel, contentTracks: tracks },
    page,
    iconNames,
    boot,
    route,
  };
}

/** 唯一 Render Pipeline 的壳文档装配：AppShape 解析 → load 求值 → 模型装配 → 能力预检 → 薄绑定 → 序列化 → Document Envelope。 */
/** 分区投影在 content-tracks.ts：服务端与客户端共用同一份，避免两侧算出不同结构。 */
import { contentTracksFor, pageLayoutOf, type ContentTracksModel } from './content-tracks.ts';

export { contentTracksFor, pageLayoutOf };

export async function renderShellDocument(ctx: AppContext, options: RenderShellOptions = {}): Promise<string> {
  const renderer = rendererOf(ctx);
  const registry = appRegistry();
  const frontendDir = options.frontendDir ?? DEFAULT_FRONTEND_DIR;
  const layoutId = options.layoutId ?? 'console';
  const shellLayout = assertShellReady(appShellProfile(layoutId), frontendDir, layoutId);
  const layoutSource = loadShellLayout(layoutId, frontendDir).source;
  const binding = renderer.layout(layoutId, layoutSource ?? { declaration: shellLayout, record: { declaration: shellLayout }, algorithms: readShellAlgorithms(layoutId, frontendDir) });
  binding.assertPrimaryNavPlacement?.({
    side: regionSlots(shellLayout, 'side', 'desktop'),
    header: regionSlots(shellLayout, 'header', 'desktop'),
  });
  const requested = options.routeId;
  const routeId = requested && registry.routes.has(requested) ? requested : defaultRouteId();
  const navHref = defaultNavHref(ctx);
  const navView = appNavigation(ctx, { routeId, ...(options.params === undefined ? {} : { params: options.params }) });
  assertNavigationReady(layoutId, frontendDir, navView);

  const clientOnly = !RENDER_MODES[ctx.renderMode].emitsPageMarkup;
  const resolved = clientOnly ? null : await renderRouteWithData(ctx, routeId, options.params);
  const pageTitle = resolved === null ? await renderRouteTitle(ctx, routeId, options.params) : resolved.page.title;
  const pageNode = resolved === null ? null : resolved.page.view;
  assertPageLayoutUsage(resolved?.page ?? null);
  const pageLayoutId = pageLayoutOf(resolved?.page);
  const pageLoaded = resolved?.loaded ?? null;
  const pagePayload = clientOnly || pageLoaded === null ? null : { mode: 'data' as const, route: routeId, title: pageLoaded.title, data: pageLoaded.data };

  const brand = ctx.projection.brand;
  const summary = bottomStatus(ctx);
  const activeIconId = registry.routes.get(routeId)?.iconId ?? 'home';
  const routeIcons: Record<string, string> = {};
  for (const [id, route] of registry.routes) routeIcons[id] = resolveAppIconName(route.iconId ?? 'home', frontendDir);
  const boot = {
    route: routeId,
    layout: layoutId,
    title: pageTitle,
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
  const spriteIds = [
    ...SHELL_ICON_NAMES,
    'box',
    'folder',
    'file-text',
    'circle-check',
    'circle-alert',
    'moon',
    'layout-grid',
    ...collectNavIconIds(navView.sections),
    ...summary.items.map((item) => item.iconId),
    ...Array.from(registry.routes.values()).map((route) => route.iconId ?? 'home'),
  ];
  const spriteHtml = renderIconSprite(spriteIds, frontendDir);
  const iconNames: Record<string, string> = {};
  for (const name of spriteIds) iconNames[name] = resolveAppIconName(name, frontendDir);
  for (const [id, name] of Object.entries(routeIcons)) iconNames[id] = name;

  const contentTracks = contentTracksFor(binding, pageLayoutId, resolved?.page);
  const shellModel = binding.shellModel({
    brand,
    workspaceName: ctx.workspace?.name ?? '未打开工作区',
    projectCount: (ctx.workspace?.members ?? []).filter((member) => member.kind === 'project').length,
    nav: navView,
    hrefFor: navHref,
    routeHref: appHref(ctx, routeId, options.params),
    routeId,
    routeIconId: activeIconId,
    pageTitle,
    pageNode,
    ...(contentTracks === undefined ? {} : { contentTracks }),
    summaryItems: summary.items.map((item) => ({ level: item.level, stale: item.stale, iconId: item.iconId, label: item.label, detail: item.detail })),
  });
  const bodyMarkup = await renderer.hydrate(binding.shell({ ...shellModel, icon: shellIconFor(renderer, frontendDir) }));
  const withClient = options.clientScript !== false;
  return renderDocumentEnvelope({
    appName: brand.fullName,
    theme: 'cockpit',
    documentTitle: `${brand.internationalName} · ${pageTitle}`,
    stylesheets: layoutStylesheets(layoutId, frontendDir),
    inlineCss: appCss(),
    bodyPrefix: spriteHtml,
    rootHtml: withClient ? `<div id="kaiwu-root">${bodyMarkup}</div>` : bodyMarkup,
    payloads: [
      { globalName: 'window.__KAIWU_BOOT__', value: boot },
      ...(withClient ? [{ globalName: 'window.__KAIWU_APP__', value: clientPayload(layoutId, shellModel, routeId, boot, iconNames, pagePayload) }] : []),
    ],
    scripts: withClient ? [{ type: 'module', src: APP_CLIENT_ROUTE }] : [],
  });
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
  return `document:${contextFingerprint(ctx)}:${rendererOf(ctx).framework}:${options.layoutId ?? 'console'}:${options.routeId ?? ''}:${params}:${options.frontendDir ?? ''}:${options.clientScript === false ? 'off' : 'on'}`;
}

/** 同一份上下文的重复文档请求复用上次标记；命中只付一次 stat 校验，不重跑 React 装配。 */
export function renderShellDocumentCached(ctx: AppContext, options: RenderShellOptions = {}): Promise<string> {
  return memoizedAsync(documentRenderKey(ctx, options), () => renderShellDocument(ctx, options));
}
