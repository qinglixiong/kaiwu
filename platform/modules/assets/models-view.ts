/**
 * 「运行与配置」画布视图：只消费平台标准资产（Tabs / Badge 与资产总览 .aw-ov 标准容器），
 * 不写任何内联装饰样式、不堆说明段落；选中状态全部由 URL 参数驱动，预检不通过时回落到合法基准组合。
 */
import * as React from 'react';
import type { ModelRealizationEntry, TargetConfig } from '../../public/contracts/model-system/src/index.ts';
import { resolveTargetConfig } from '../../public/contracts/model-system/src/index.ts';
import { APP_SHAPES } from '../../app/app-shapes/index.ts';
import { createAppShapeCombinationChecker } from '../../model/registry/switch.ts';
import { RBadge, ReactTabs, REmptyState } from '../../app/renderers/react/ui.ts';
import type { ShowcaseCatalogView, ShowcaseStoryView } from '../../app/showcase/index.ts';
import {
  DEFAULT_BASELINE_CONFIG,
  buildPreviewCatalog,
  parseConfigsFromParams,
} from './models-switch-preview.ts';

const h = React.createElement;

const SHELL_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'console', label: '控制台应用' },
  { id: 'topnav', label: '顶栏应用' },
  { id: 'template-list', label: '列表页' },
];

const DIM_ROWS: ReadonlyArray<{ dimension: 'framework' | 'renderMode' | 'storage' | 'deployTarget'; tabsKey: string; ariaLabel: string }> = [
  { dimension: 'framework', tabsKey: 'rcfg-framework', ariaLabel: '前端框架' },
  { dimension: 'renderMode', tabsKey: 'rcfg-render', ariaLabel: '渲染方式' },
  { dimension: 'storage', tabsKey: 'rcfg-storage', ariaLabel: '存储方式' },
  { dimension: 'deployTarget', tabsKey: 'rcfg-deploy', ariaLabel: '部署目标' },
];

const SHORT_LABELS: Readonly<Record<string, string>> = {
  react: 'React', vue: 'Vue',
  ssr: '服务端渲染', csr: '纯前端渲染', static: '静态导出',
  'file-store': '文件存储', 'sqlite-store': 'SQLite', 'web-store': 'Web 存储',
  cloudflare: 'Cloudflare 边缘', 'node-host': 'Node 服务器',
};

export function configOptionLabel(id: string, status?: string): string {
  const base = SHORT_LABELS[id] ?? id;
  return status === 'reserved' ? `${base}（预留）` : base;
}

export interface RuntimeConfigSelection {
  readonly shellId: string;
  readonly shellTitle: string;
  readonly target: TargetConfig;
  readonly fallbackApplied: boolean;
  readonly catalog: readonly ModelRealizationEntry[];
  readonly story: ShowcaseStoryView;
  readonly theme: 'light' | 'dark';
  readonly end: ShowcaseStoryView['ends'][number];
  readonly frameSrc: string;
  readonly briefMarkdown: string;
}

function checkTarget(target: TargetConfig, catalog: readonly ModelRealizationEntry[]): TargetConfig | null {
  const checkCombination = createAppShapeCombinationChecker(Object.values(APP_SHAPES));
  const res = resolveTargetConfig(target, catalog, { checkCombination });
  return res.ok ? target : null;
}

export function buildRuntimeConfigBrief(target: TargetConfig, catalog: readonly ModelRealizationEntry[], shellId: string): string {
  const rows: ReadonlyArray<readonly [string, string, string | undefined]> = [
    ['framework', '前端框架', target.framework],
    ['renderMode', '渲染方式', target.renderMode],
    ['storage', '存储方式', target.storage],
    ['deployTarget', '部署目标', target.deployTarget],
    ['host', '运行宿主', target.host],
  ];
  const lines = ['# Kaiwu 运行与配置简报', `预览形态资产：${shellId}`];
  for (const [slot, label, id] of rows) {
    if (!id) continue;
    const match = catalog.find((e) => e.slot === slot && e.id === id);
    lines.push(`- ${label} ${slot}: ${id}${match ? ` → 实现入口 ${match.entrypoint}（${match.status}）` : ''}`);
  }
  lines.push('组合预检：已通过平台 resolveTargetConfig 与 APP_SHAPES 组合规则校验。');
  lines.push('约束：切换框架/存储/部署时只重生成受控骨架（node platform/tools/switch-target.ts），不要改写 src/business 下的手写业务逻辑，不得把预留实现静默降级为其他实现。');
  return lines.join('\n');
}

export function resolveRuntimeConfigSelection(
  showcase: readonly ShowcaseCatalogView[],
  realizations: readonly ModelRealizationEntry[],
  params: Readonly<Record<string, string>>,
): RuntimeConfigSelection | null {
  const availableShells = SHELL_OPTIONS.filter((opt) => {
    const item = showcase.find((s) => s.asset === opt.id);
    return Boolean(item && item.renderable && item.stories.length > 0);
  });
  if (availableShells.length === 0) return null;

  const catalog = buildPreviewCatalog(realizations);
  const fallbackTarget = checkTarget(DEFAULT_BASELINE_CONFIG, catalog) ?? DEFAULT_BASELINE_CONFIG;
  const requestedTarget = parseConfigsFromParams(params).target;
  const validTarget = checkTarget(requestedTarget, catalog);
  const target = validTarget ?? fallbackTarget;

  const requestedShell = params['mShell'] ?? 'console';
  const shellOpt = availableShells.find((o) => o.id === requestedShell) ?? availableShells[0]!;
  const catalogItem = showcase.find((s) => s.asset === shellOpt.id)!;
  const story = catalogItem.stories[0]!;

  const theme = story.themes.includes(params['theme'] as 'light' | 'dark')
    ? (params['theme'] as 'light' | 'dark')
    : (story.themes.includes('light') ? 'light' : story.defaultTheme);
  const defaultEnd = story.ends.find((e) => e.id === 'desktop') ?? story.ends[0]!;
  const end = story.ends.find((e) => e.id === params['ends']) ?? defaultEnd;
  const frameSrc = story.previewUrls[theme]?.[end.id] ?? story.previewUrl;

  return {
    shellId: shellOpt.id,
    shellTitle: shellOpt.label,
    target,
    fallbackApplied: validTarget === null,
    catalog,
    story,
    theme,
    end,
    frameSrc,
    briefMarkdown: buildRuntimeConfigBrief(target, catalog, shellOpt.id),
  };
}

/** 页签点击只广播标准导航事件；参数校验与 URL 补丁由 RuntimeConfigCanvasHost 统一处理。 */
function requestTabsChange(key: string, value: string): void {
  if (typeof document === 'undefined') return;
  document.dispatchEvent(new CustomEvent('kw:tabs-change', { detail: { key, value } }));
}

/**
 * 同一份实现投影成三面：`all` 是单栏原样（上配置、下画布）；
 * `controls` / `preview` 给双栏用——左栏配置、右栏活预览，两栏各自滚动。
 * 不写第二套视图：分栏只决定「哪一半落哪个格子」。
 */
export type RuntimeConfigPart = 'all' | 'controls' | 'preview';

export function renderRuntimeConfigView(
  showcase: readonly ShowcaseCatalogView[],
  realizations: readonly ModelRealizationEntry[],
  params: Readonly<Record<string, string>>,
  part: RuntimeConfigPart = 'all',
): React.ReactElement {
  const selection = resolveRuntimeConfigSelection(showcase, realizations, params);
  if (!selection) return h(REmptyState, { message: '当前资产目录中还没有可运行的应用预览。' });

  const { target, catalog, theme, end, story, frameSrc } = selection;

  const COMPACT_LABELS: Readonly<Record<string, string>> = {
    ssr: '服务端', csr: '纯前端', static: '静态',
    'file-store': '文件', 'web-store': 'Web', cloudflare: 'Cloudflare', 'node-host': 'Node',
  };
  const group = (key: string, label: string, tabs: React.ReactElement): React.ReactElement =>
    h('span', { key, className: 'kw-inline', 'data-rcfg-row': key },
      h('span', { className: 'aw-ov-context' }, label),
      tabs);

  const controlRows = h('div', { className: 'kw-inline', 'data-rcfg-controls': '' },
    group('shell', '界面', h(ReactTabs, {
      tabsKey: 'rcfg-shell', items: [{ id: 'console', label: '控制台' }, { id: 'topnav', label: '顶栏' }, { id: 'template-list', label: '列表' }],
      value: selection.shellId, ariaLabel: '预览界面形态', inline: true, disablePicker: true,
      onChange: (value: string): void => requestTabsChange('rcfg-shell', value),
    })),
    ...DIM_ROWS.map((row) => {
      const entries = catalog.filter((e) => e.slot === row.dimension);
      if (entries.length === 0) return null;
      return group(row.dimension, ({ framework: '框架', renderMode: '渲染', storage: '存储', deployTarget: '部署' } as const)[row.dimension], h(ReactTabs, {
        tabsKey: row.tabsKey,
        items: entries.map((e) => ({ id: e.id, label: (e.status === 'reserved' ? `${COMPACT_LABELS[e.id] ?? e.id}（预留）` : (COMPACT_LABELS[e.id] ?? configOptionLabel(e.id))) })),
        value: target[row.dimension] ?? '', ariaLabel: row.ariaLabel, inline: true, disablePicker: true, level: 'secondary',
        onChange: (value: string): void => requestTabsChange(row.tabsKey, value),
      }));
    }));

  const stagebar = h('div', { className: 'aw-ov-stagebar' },
    h('div', { className: 'aw-ov-context', 'data-rcfg-precheck': 'ok' },
      h('strong', null, selection.shellTitle),
      h('span', { className: 'aw-ov-sep', 'aria-hidden': 'true' }, '·'),
      h('span', null, configOptionLabel(target.framework ?? '')),
      h('span', { className: 'aw-ov-sep', 'aria-hidden': 'true' }, '·'),
      h('span', null, configOptionLabel(target.renderMode ?? '')),
      h('span', { className: 'aw-ov-sep', 'aria-hidden': 'true' }, '·'),
      h('span', null, configOptionLabel(target.storage ?? '')),
      h('span', { className: 'aw-ov-sep', 'aria-hidden': 'true' }, '·'),
      h('span', null, configOptionLabel(target.deployTarget ?? '')),
      h(RBadge, { tone: 'ok' }, '组合可用')),
    h('div', { className: 'aw-ov-endbar' },
      h(ReactTabs, {
        tabsKey: 'rcfg-theme', items: [{ id: 'light', label: '浅色' }, { id: 'dark', label: '深色' }],
        value: theme, ariaLabel: '预览明暗', inline: true, disablePicker: true,
        onChange: (value: string): void => requestTabsChange('rcfg-theme', value),
      }),
      story.ends.length > 1
        ? h(ReactTabs, {
            tabsKey: 'rcfg-end', items: story.ends.map((item) => ({ id: item.id, label: item.label })),
            value: end.id, ariaLabel: '预览端', inline: true, disablePicker: true,
            onChange: (value: string): void => requestTabsChange('rcfg-end', value),
          })
        : null,
      h('div', { className: 'aw-ov-endbar', 'data-rcfg-copy-slot': '' })));

  const jsonData = JSON.stringify({ target, catalog, brief: selection.briefMarkdown }).replace(/</g, '\\u003c');

  const stage = h('div', { className: 'aw-ov-stage' },
    stagebar,
    h('div', { className: 'aw-ov-body' },
      h('div', { className: 'aw-ov-canvas', 'data-aw-ov-canvas': '' },
        h('div', { className: 'aw-ov-frame' },
          h('div', { className: 'aw-ov-viewport', 'data-rcfg-viewport': '' },
            h('iframe', {
              'data-rcfg-iframe': '', 'data-aw-ov-iframe': '', 'data-rcfg-end': end.id, 'data-aw-w': end.width, 'data-aw-h': end.height,
              src: frameSrc, width: end.width, height: end.height,
              title: `${selection.shellTitle}活预览`, loading: 'eager',
            }))))));

  // 客户端脚本跟着控制行走：它读的就是这半边的选择状态。
  const script = h('script', { type: 'application/json', 'data-rcfg-data': '', dangerouslySetInnerHTML: { __html: jsonData } });

  return h('section', {
    className: part === 'all' ? 'aw-ov' : `aw-ov aw-ov--only-${part}`,
    'data-rcfg-root': '', 'data-rcfg-shell': selection.shellId, 'data-rcfg-part': part,
    'data-rcfg-fallback': selection.fallbackApplied ? 'true' : 'false', 'aria-label': '运行与配置',
  },
    part === 'preview' ? null : controlRows,
    part === 'controls' ? null : stage,
    part === 'preview' ? null : script);
}
