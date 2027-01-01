/**
 * 资产中心总览：以真实外壳骨架作为唯一画布，把主题、槽位与外壳声明叠加在同一套真实界面上。
 *
 * 所有选项、计数、落点与状态都来自现行声明投影或活样例视图；页面不维护第二份资产清单，
 * 也不画与真实前端无关的示意图。外壳、主题与查看层变化后，页面只重新投影当前组合。
 */
import * as React from 'react';
import { ReactButton, ReactTabs } from '../../renderers/react/ui.ts';
import type { CascadeOption } from '../../../frontend/components/cascade-nav/index.ts';
import type { AssetPreviewEnd, AssetPreviewTheme } from '../../../public/contracts/asset-preview/src/index.ts';
import { SHELL_SLOT_DEFINITIONS, slotAnchorSelector } from '../../../public/contracts/shell-slots/src/index.ts';
import { allowsEntitlement } from '../../../public/contracts/template-instance/src/index.ts';
import { PAGE_LAYOUT_IDS } from '../../../public/contracts/page-layout/src/index.ts';
import type { TemplateCoordinates, TemplateEnd, TemplatePageLayout, TemplateThemeMode } from '../../../public/contracts/template-instance/src/index.ts';
import { LAYOUT_LABELS } from '../../layout-labels.ts';
import { dimensionsOf, resolveTemplateView } from '../../template-catalog/view.ts';
import type { TemplateInstance } from '../../../public/contracts/template-instance/src/index.ts';
import type { AssetProjection, ShellProjection, SlotBinding, ThemeToken } from '../model/projection.ts';
import type { ShowcaseCatalogView, ShowcaseEndView, ShowcaseAssetView } from '../index.ts';
import { phrase, stateTone } from '../model/glossary.ts';
import { linksHref, routePath, type RouteLinks } from '../../links.ts';

const h = React.createElement;

/**
 * 页面内链接出口：由页面把 `RouteLinks`（静态状态索引切片 + 路由目录基址）注入，
 * 组件不拼 URL。缺省回落到资产目录路由的目录路径，保证单独渲染该区块也不产出 hash 链接。
 */
export type { CatalogHref } from '../model/catalog-href.ts';
import { DEFAULT_CATALOG_HREF, type CatalogHref } from '../model/catalog-href.ts';

/* ---------------- 槽位 × 外壳覆盖矩阵（槽位目录复用） ---------------- */

const STATE_TONE: Readonly<Record<string, string>> = Object.freeze({
  positive: 'ok',
  caution: 'warn',
  muted: 'muted',
});

const SLOT_GROUP_ORDER = ['global', 'navigation', 'content'] as const;

/** 槽位在矩阵里的行序＝契约定义次序（分组内 order），与槽位目录、声明文件同源。 */
const SLOT_DEFINITION_ORDER: ReadonlyMap<string, number> = new Map(
  SHELL_SLOT_DEFINITIONS.map((definition, index) => [definition.id, index]),
);
const BASELINE_SLOT_IDS: ReadonlySet<string> = new Set(
  SHELL_SLOT_DEFINITIONS.filter((definition) => definition.baseline).map((definition) => definition.id),
);

/** 口径来自《设计系统与组件标准》§7.2 / §7.5，目录未建时不编视觉样例。 */
const PLANNED_PAGE_TEMPLATES = [
  { id: 'overview', label: '概览页' },
  { id: 'list', label: '列表页' },
  { id: 'detail', label: '详情页' },
  { id: 'form', label: '表单/编辑页' },
  { id: 'settings', label: '设置页' },
] as const;
const PLANNED_BLOCKS = ['页头与操作区', '筛选与搜索', '集合视图', '分页与批量操作', '概览摘要', '详情摘要', '表单区块', '设置分组导航', '状态视图', '确认与反馈'] as const;

function slotLabelOf(id: string): string {
  return SHELL_SLOT_DEFINITIONS.find((slot) => slot.id === id)?.label ?? id;
}

/** 呈现形态说人话：形态名是契约里的机器标识，界面上要能直接读出「它长成什么」。 */
const PRESENTATION_LABELS: Readonly<Record<string, string>> = Object.freeze({
  'main-content': '主内容',
  'page-header': '页头',
  'floating-layer': '浮层',
  'project-switcher': '项目切换',
  'account-menu': '账号栏',
  'search-field': '搜索框',
  'help-menu': '帮助入口',
  'settings-entry': '设置入口',
  'notifications-bell': '通知铃',
  'top-actions': '顶栏动作',
  'side-nav-tree': '导航树',
  'bottom-nav-icons': '底部图标条',
  'header-nav-button': '顶栏导航按钮',
  'nav-button': '导航按钮',
  'side-subnav': '二级树',
  'tab-strip': '页签条',
  'status-bar': '状态栏',
});

function presentationLabel(value: string): string {
  return PRESENTATION_LABELS[value] ?? value;
}

function desktopBindingOf(entry: { bindings: readonly { breakpoint: string; region: string; presentation?: string }[] }) {
  return entry.bindings.find((binding) => binding.breakpoint === 'desktop') ?? entry.bindings[0];
}

/** 槽位 × 外壳覆盖热力矩阵： statuses 直接来自每个外壳对槽位的声明，不推测。 */
export function renderSlotCoverageMatrix(projection: AssetProjection, catalogHref: CatalogHref = DEFAULT_CATALOG_HREF): React.ReactNode {  const shells = projection.shells.filter((item) => item.form);
  if (shells.length === 0 || projection.slots.length === 0) return null;
  const orderedSlots = [...projection.slots].sort((a, b) =>
    (SLOT_DEFINITION_ORDER.get(a.id) ?? 999) - (SLOT_DEFINITION_ORDER.get(b.id) ?? 999));
  const counts = { provided: 0, degraded: 0, unsupported: 0 };
  for (const slot of orderedSlots) {
    for (const shell of shells) {
      const state = shell.slots.find((item) => item.slot === slot.id)?.state ?? 'unsupported';
      if (state in counts) counts[state as keyof typeof counts] += 1;
    }
  }
  const head = h('tr', null,
    h('th', { scope: 'col' }, '语义槽位'),
    ...shells.map((shell) => h('th', { key: shell.id, scope: 'col' },
      h('a', { href: catalogHref({ asset: shell.id }) }, shell.title))));
  const rows = orderedSlots.map((slot) => {
    const cells = shells.map((shell) => {
      const entry = shell.slots.find((item) => item.slot === slot.id);
      const state = entry?.state ?? 'unsupported';
      const tone = STATE_TONE[stateTone(state)] ?? 'muted';
      const label = phrase('state', state);
      // 落区与呈现形态来自该形态自己的声明（desktop 档），也就是「槽位放在哪、长成什么」。
      const binding = entry === undefined ? undefined : desktopBindingOf(entry);
      const regionLabel = binding === undefined
        ? ''
        : shell.regions.find((region) => region.id === binding.region)?.label ?? binding.region;
      const note = entry?.degradedTo
        ? `由「${slotLabelOf(entry.degradedTo)}」承载`
        : binding === undefined
          // 底线槽位不承载才是缺陷；可选增强不承载是形态自己的取舍，两者不能用同一句话。
          ? BASELINE_SLOT_IDS.has(slot.id) ? '底线槽位缺位' : '可选增强，不承载'
          : binding.presentation === undefined
            // 形态不进声明：这里只说落在哪个区，真实长相以旁边那套实时预览为准。
            ? regionLabel
            : `${regionLabel} · ${presentationLabel(binding.presentation)}`;
      return h('td', { key: shell.id },
        h('span', { className: `aw-ov-cell is-${tone}`, title: note },
          h('i', { 'aria-hidden': 'true' }), label),
        h('span', { className: 'aw-ov-cell-sub' }, note));
    });
    return h('tr', { key: slot.id },
      h('th', { scope: 'row' },
        h('a', { href: catalogHref({ slot: slot.id }) }, slot.label),
        h('span', { className: 'aw-ov-row-sub' }, phrase('group', slot.group))),
      cells);
  });
  return h('section', { className: 'aw-ov-matrix-section' },
    h('div', { className: 'aw-block-head' },
      h('h3', { className: 'kw-section-title' }, '槽位 × 外壳覆盖矩阵'),
      h('span', { className: 'kw-muted' }, `${orderedSlots.length} 槽位 × ${shells.length} 外壳 · 提供 ${counts.provided} · 合并降级 ${counts.degraded} · 不支持 ${counts.unsupported}`)),
    h('div', { className: 'aw-table-wrap' },
      h('table', { className: 'aw-ov-matrix' },
        h('thead', null, head),
        h('tbody', null, rows))));
}

/* ---------------- 总览：真实外壳骨架上的分层可视化 ---------------- */

type OverviewLayer = 'app' | 'theme' | 'slot' | 'shell' | 'page-template' | 'block' | 'component' | 'contract';
type TopFacetId = 'app' | 'layout' | 'slot' | 'theme' | 'page-template' | 'block' | 'component' | 'contract';

interface TopFacetDef {
  id: TopFacetId;
  label: string;
  layer: OverviewLayer;
  subTabsKey: 'ov-shell' | 'ov-item';
}

/**
 * 一级资产大类，按「体系 → 库 → 地基」排列，不按技术件平铺：
 * 体系（应用外壳、槽位）空了应用就不成立；库（模板库、组件库、主题库）是每一级下的候选池，空了应用照常显示。
 * 区块库暂不作一级入口：平台还没有 blocks/ 资产与首个真实区块，一级入口只会是空壳。
 */
const TOP_FACETS: readonly [TopFacetDef, ...TopFacetDef[]] = Object.freeze([
  { id: 'layout', label: '布局', layer: 'shell', subTabsKey: 'ov-shell' },
  { id: 'slot', label: '槽位', layer: 'slot', subTabsKey: 'ov-item' },
  { id: 'app', label: '应用', layer: 'app', subTabsKey: 'ov-item' },
  { id: 'page-template', label: '模板库', layer: 'page-template', subTabsKey: 'ov-item' },
  { id: 'component', label: '组件库', layer: 'component', subTabsKey: 'ov-item' },
  { id: 'theme', label: '主题库', layer: 'theme', subTabsKey: 'ov-item' },
  { id: 'contract', label: '契约', layer: 'contract', subTabsKey: 'ov-item' },
]);

const FACET_ALIASES: Readonly<Record<string, TopFacetId>> = Object.freeze({
  outer: 'layout', shells: 'layout', shell: 'layout', region: 'layout', whole: 'layout', tokens: 'theme', slots: 'slot',
});

/** 没指定形态时默认落在哪一种：等价现网驾驶舱，五个区都在，不至于一进来就是全画布。 */
const DEFAULT_FORM_ID = 'header-tabs-sidebar-content-footer';

/** 一级第一项是「布局」，但进门先看应用本体：完整预览 + 五维。 */
const DEFAULT_FACET: TopFacetId = 'app';

/** 没有预览视图时的端切换口径，与平台现有外壳样例一致。 */
const PLATFORM_ENDS: readonly ShowcaseEndView[] = Object.freeze([
  { id: 'desktop' as AssetPreviewEnd, label: '桌面', width: 1440, height: 900 },
  { id: 'tablet' as AssetPreviewEnd, label: '平板', width: 1024, height: 768 },
  { id: 'mobile' as AssetPreviewEnd, label: '手机', width: 390, height: 844 },
]);


interface OverviewSlot {
  id: string;
  label: string;
  group: string;
  state: string;
  stateLabel: string;
  tone: 'ok' | 'warn' | 'muted';
  regionId: string;
  regionLabel: string;
  presentationLabel: string;
  order?: number;
  anchor?: string;
  degradedToLabel: string;
}

interface OverviewSummary {
  provided: number;
  degraded: number;
  unsupported: number;
}

function toneOf(state: string): OverviewSlot['tone'] {
  const tone = stateTone(state);
  return tone === 'positive' ? 'ok' : tone === 'caution' ? 'warn' : 'muted';
}

function bindingsFor(entry: ShellProjection['slots'][number]): readonly SlotBinding[] {
  return entry.state === 'degraded' && entry.resolvedBindings && entry.resolvedBindings.length > 0
    ? entry.resolvedBindings
    : entry.bindings;
}

function pickBinding(entry: ShellProjection['slots'][number], endId: string): SlotBinding | undefined {
  const bindings = bindingsFor(entry);
  if (bindings.length === 0) return undefined;
  return bindings.find((binding) => binding.breakpoint === endId)
    ?? bindings.find((binding) => binding.breakpoint === 'default')
    ?? bindings[0];
}

/** 锚点是平台外壳声明的 DOM 标记，跨端不变；优先取当前端绑定，回落到声明的默认锚点。 */
function pickAnchor(entry: ShellProjection['slots'][number], endId: string): string | undefined {
  const bindings = bindingsFor(entry);
  return pickBinding(entry, endId)?.anchor
    ?? bindings.find((binding) => binding.breakpoint === 'default')?.anchor;
}

function placementsOf(projection: AssetProjection, shell: ShellProjection, endId: string): { slots: OverviewSlot[]; summary: OverviewSummary } {
  const labels = new Map(projection.slots.map((slot) => [slot.id, slot.label]));
  const groups = new Map(projection.slots.map((slot) => [slot.id, slot.group]));
  const regionLabels = new Map(shell.regions.map((region) => [region.id, region.label]));
  const summary: OverviewSummary = { provided: 0, degraded: 0, unsupported: 0 };
  const slots = shell.slots.map((entry): OverviewSlot => {
    if (entry.state === 'provided') summary.provided += 1;
    else if (entry.state === 'degraded') summary.degraded += 1;
    else summary.unsupported += 1;
    const binding = entry.state === 'unsupported' ? undefined : pickBinding(entry, endId);
    const anchor = pickAnchor(entry, endId);
    const regionId = binding?.region ?? '';
    const degradedToLabel = entry.degradedTo ? (labels.get(entry.degradedTo) ?? entry.degradedTo) : '';
    return {
      id: entry.slot,
      label: labels.get(entry.slot) ?? slotLabelOf(entry.slot),
      group: groups.get(entry.slot) ?? '',
      state: entry.state,
      stateLabel: phrase('state', entry.state),
      tone: toneOf(entry.state),
      regionId,
      regionLabel: regionId ? (regionLabels.get(regionId) ?? regionId) : '',
      presentationLabel: binding && binding.presentation !== undefined ? phrase('presentation', binding.presentation) : '',
      ...(binding?.order === undefined ? {} : { order: binding.order }),
      ...(anchor === undefined ? {} : { anchor }),
      degradedToLabel,
    };
  });
  const regionOrder = new Map(shell.regions.map((region, index) => [region.id, index]));
  slots.sort((a, b) => {
    const ai = regionOrder.get(a.regionId) ?? 999;
    const bi = regionOrder.get(b.regionId) ?? 999;
    return ai - bi || (a.order ?? 999) - (b.order ?? 999) || a.label.localeCompare(b.label);
  });
  return { slots, summary };
}

function themeLabelOf(projection: AssetProjection, theme: AssetPreviewTheme, familyId?: string): string {
  const family = projection.themes.find((item) => item.id === familyId) ?? projection.themes[0];
  const modes = family?.modes ?? [];
  return modes.find((mode) => mode.mode === theme)?.label ?? (theme === 'dark' ? '深色' : '浅色');
}

/** 主题族的三枚代表色：品牌、画布、面板，用于主题卡片与检查器色标。 */
function themeSwatches(tokens: readonly ThemeToken[]): readonly string[] {
  const wanted = ['--kw-s-color-brand-fill', '--kw-s-color-surface-canvas', '--kw-s-color-surface-panel'];
  return wanted.map((name) => tokens.find((token) => token.name === name)?.light ?? 'transparent');
}

function inspector(ariaLabel: string, children: React.ReactNode): React.ReactElement {
  return h('aside', { className: 'aw-ov-inspector', 'data-aw-ov-inspector': '', 'aria-label': ariaLabel }, children);
}

/** 分区色板容量：与 render.ts 的 --kw-ov-tone-0..9 一一对应。 */
const REGION_TONE_COUNT = 10;

/** FNV-1a：把分区身份稳定映射到色板槽位，避免按展示顺序取色导致新增分区时已有颜色集体换位。 */
function regionToneHash(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % REGION_TONE_COUNT;
}

/** 按外壳声明顺序先到先占；哈希撞色时顺延到第一个空位，新增分区不重排已有分区的颜色。 */
export function regionTones(regions: readonly { id: string }[]): Record<string, number> {
  const used = new Set<number>();
  const tones: Record<string, number> = {};
  for (const region of regions) {
    const preferred = regionToneHash(region.id);
    if (used.size >= REGION_TONE_COUNT) {
      tones[region.id] = preferred;
      continue;
    }
    let tone = preferred;
    while (used.has(tone)) tone = (tone + 1) % REGION_TONE_COUNT;
    used.add(tone);
    tones[region.id] = tone;
  }
  return tones;
}

function toneStyle(tone: number | undefined): React.CSSProperties | undefined {
  return tone === undefined ? undefined : { '--ov-tone': `var(--kw-ov-tone-${tone})` } as React.CSSProperties;
}

function renderSlotInspector(placements: readonly OverviewSlot[], summary: OverviewSummary, selectedRegion: string, catalogHref: CatalogHref = DEFAULT_CATALOG_HREF, selectedSlotId = ''): React.ReactElement {
  const visible = selectedRegion === '' ? placements : placements.filter((slot) => slot.regionId === selectedRegion);
  const items = visible.map((slot) => h('a', {
    key: slot.id, className: `aw-ov-slot${slot.id === selectedSlotId ? ' is-active' : ''}`, href: catalogHref({ slot: slot.id }),
    'data-ov-slot': '', 'data-ov-item': slot.id, 'data-ov-slot-region': slot.regionId,
  },
    h('span', { className: 'aw-ov-slot-head' },
      h('strong', null, slot.label),
      h('span', { className: `aw-ov-chip is-${slot.tone}` }, slot.stateLabel)),
    h('span', { className: 'aw-ov-slot-meta' },
      slot.regionId
        ? `${slot.regionLabel} · ${slot.presentationLabel}${slot.degradedToLabel ? ` · 并入 ${slot.degradedToLabel}` : ''}`
        : '当前外壳没有可用落点')));
  return inspector('槽位落点', h(React.Fragment, null,
    h('header', { className: 'aw-ov-insp-head' },
      h('div', null,
        h('strong', null, '槽位落点'),
        h('span', { className: 'aw-ov-insp-sub' }, `${summary.provided} 提供 · ${summary.degraded} 降级 · ${summary.unsupported} 不支持`)),
      h('button', {
        type: 'button', className: 'aw-ov-clear', 'data-ov-region-clear': '',
        ...(selectedRegion === '' ? { hidden: true } : {}),
      }, '全部')),
    h('div', { className: 'aw-ov-slots' }, items)));
}

function renderShellInspector(
  shell: ShellProjection,
  placements: readonly OverviewSlot[],
  summary: OverviewSummary,
  catalogHref: CatalogHref = DEFAULT_CATALOG_HREF,
  selectedRegion = '',
  insp: 'region' | 'slot' = 'region',
  tones: Readonly<Record<string, number>> = {},
): React.ReactElement {
  const switcher = h('div', { className: 'aw-ov-insp-tabs', 'data-ov-insp-tabs': '' },
    h(ReactTabs, {
      level: 'secondary', tabsKey: 'ov-insp',
      items: [{ id: 'region', label: '按分区' }, { id: 'slot', label: '按槽位' }],
      value: insp, ariaLabel: '右侧详情视角', inline: true, disablePicker: true,
      onChange: (value: string): void => {
        if (typeof document === 'undefined') return;
        document.dispatchEvent(new CustomEvent('kw:tabs-change', { detail: { key: 'ov-insp', value } }));
      },
    }));

  if (insp === 'slot') {
    const rows = placements
      .map((slot, idx) => ({ slot, num: idx + 1 }))
      .filter(({ slot }) => slot.state !== 'unsupported')
      .map(({ slot, num }) => {
        const metaText = slot.regionId
          ? `${slot.regionLabel} · ${slot.presentationLabel}${slot.degradedToLabel ? ` · 并入 ${slot.degradedToLabel}` : ''}`
          : '当前外壳没有可用落点';
        return h('div', {
          key: slot.id,
          className: `aw-ov-slot-row${slot.state === 'degraded' ? ' is-degraded' : ''}`,
          'data-ov-slot-item': slot.id,
          'data-ov-slot-region': slot.regionId,
          style: toneStyle(tones[slot.regionId]),
        },
          h('span', { className: 'aw-ov-slot-num' }, String(num)),
          h('span', { className: 'aw-ov-slot-tone-dot', 'aria-hidden': 'true' }),
          h('div', { className: 'aw-ov-slot-row-main' },
            h('strong', null, slot.label),
            h('span', { className: 'aw-ov-slot-row-meta' }, metaText)),
          h('span', { className: `aw-ov-chip is-${slot.tone}` }, slot.stateLabel));
      });
    return inspector('全部槽位', h(React.Fragment, null,
      h('header', { className: 'aw-ov-insp-head' },
        h('div', null,
          h('strong', null, '全部槽位'),
          h('span', { className: 'aw-ov-insp-sub' }, `${rows.length} 个槽位 · ${summary.provided} 提供 / ${summary.degraded} 降级`)),
        h('a', { className: 'kw-link aw-ov-insp-link', href: catalogHref({ asset: shell.id }) }, '详情')),
      switcher,
      h('div', { className: 'aw-ov-slot-detail-list' }, rows)));
  }

  const activeRegionMeta = selectedRegion !== '' ? shell.regions.find((region) => region.id === selectedRegion) : undefined;
  if (activeRegionMeta !== undefined) {
    const regionSlots = placements.filter((slot) => slot.regionId === selectedRegion && slot.state !== 'unsupported');
    const cards = regionSlots.map((slot, idx) => {
      const metaText = `${slot.presentationLabel || '当前外壳无落点'}${slot.degradedToLabel ? ` · 并入 ${slot.degradedToLabel}` : ''}`;
      return h('div', {
        key: slot.id, className: `aw-ov-slot-detail${slot.state === 'degraded' ? ' is-degraded' : ''}`,
        'data-ov-slot-item': slot.id,
        style: toneStyle(tones[selectedRegion]),
      },
        h('div', { className: 'aw-ov-slot-detail-head' },
          h('div', { className: 'aw-ov-slot-name' },
            h('span', { className: 'aw-ov-slot-num' }, String(idx + 1)),
            h('strong', null, slot.label)),
          h('span', { className: `aw-ov-chip is-${slot.tone}` }, slot.stateLabel)),
        h('div', { className: 'aw-ov-slot-detail-meta' }, metaText));
    });
    return inspector(`${activeRegionMeta.label}槽位明细`, h(React.Fragment, null,
      h('header', { className: 'aw-ov-insp-head' },
        h('div', null,
          h('strong', null, activeRegionMeta.label),
          h('span', { className: 'aw-ov-insp-sub' }, `${regionSlots.length} 个槽位`)),
        h('div', { className: 'aw-ov-insp-actions' },
          h('button', { type: 'button', className: 'aw-ov-clear', 'data-ov-region-clear': '' }, '全部'),
          h('a', { className: 'kw-link aw-ov-insp-link', href: catalogHref({ asset: shell.id }) }, '详情'))),
      switcher,
      h('div', { className: 'aw-ov-slot-detail-list' }, cards)));
  }

  // 分区在画布上已有居中水印标注，右侧不再重复列分区清单；只给可操作引导与统计。
  return inspector('外壳详情', h(React.Fragment, null,
    h('header', { className: 'aw-ov-insp-head' },
      h('div', null,
        h('strong', null, shell.title),
        h('span', { className: 'aw-ov-insp-sub' }, `${shell.regions.length} 个分区 · ${placements.length} 个槽位`)),
      h('a', { className: 'kw-link aw-ov-insp-link', href: catalogHref({ asset: shell.id }) }, '详情')),
    switcher,
    h('div', { className: 'aw-ov-insp-idle' },
      h('strong', null, '点画布上的分区查看槽位'),
      h('p', null, `${summary.provided} 提供 · ${summary.degraded} 降级 · ${summary.unsupported} 不支持`))));
}

function renderPageTemplateInspector(projection: AssetProjection, showcase: readonly ShowcaseCatalogView[], catalogHref: CatalogHref = DEFAULT_CATALOG_HREF): React.ReactElement {
  const built = projection.pageTemplates.map((template) => {
    const catalogView = showcase.find((item) => item.asset === template.id);
    const assetView = catalogView?.views[0];
    const href = assetView
      ? catalogHref({ asset: template.id, view: assetView.id })
      : catalogHref({ asset: template.id });
    return h('a', { key: template.id, className: 'aw-ov-slot', href, 'data-ov-item': template.id },
      h('span', { className: 'aw-ov-slot-head' },
        h('strong', null, template.title),
        h('span', { className: 'aw-ov-chip is-ok' }, `${template.regions.length} 区域 · ${template.states.length} 状态`)),
      h('span', { className: 'aw-ov-slot-meta' }, `${template.id} · v${template.version} · ${template.previews.length} 个活样例`));
  });
  const planned = PLANNED_PAGE_TEMPLATES.filter((entry) => !projection.pageTemplates.some((template) => template.type === entry.id));
  const plannedRows = planned.map((entry) => h('div', {
    key: entry.id, className: 'aw-ov-region-item', 'data-ov-item': entry.label,
  }, h('span', { className: 'aw-ov-region-item-head' }, h('strong', null, entry.label), h('em', null, '待建'))));
  return inspector('页面模板', h(React.Fragment, null,
    h('header', { className: 'aw-ov-insp-head' },
      h('div', null,
        h('strong', null, '页面模板'),
        h('span', { className: 'aw-ov-insp-sub' }, `${projection.pageTemplates.length} 个已建 · ${planned.length} 类待建`))),
    built.length > 0
      ? h('div', { className: 'aw-ov-slots' }, built)
      : h('p', { className: 'aw-ov-shell-desc' }, '标准 §7.2 已定下 5 类页面模板；目录未建前骨架上不编造视觉样例，点击画布上的待建贴片可核对口径。'),
    plannedRows.length > 0 ? h('div', { className: 'aw-ov-region-list' }, plannedRows) : null,
    h('p', { className: 'aw-ov-insp-foot' }, '点已建模板看多端活样例；待建类型只保留口径，不编视觉样例')));
}

function renderPlannedInspector(title: string, items: readonly string[], section: string): React.ReactElement {
  const list = items.map((item) => h('div', { key: item, className: 'aw-ov-region-item', 'data-ov-item': item },
    h('span', { className: 'aw-ov-region-item-head' }, h('strong', null, item), h('em', null, '待建'))));
  return inspector(title, h(React.Fragment, null,
    h('header', { className: 'aw-ov-insp-head' },
      h('div', null, h('strong', null, title), h('span', { className: 'aw-ov-insp-sub' }, '口径已定 · 目录待建'))),
    h('p', { className: 'aw-ov-shell-desc' }, `标准 ${section} 已定下这些类型；目录未建前骨架上不编造视觉样例，点击画布上的待建贴片可核对口径。`),
    h('div', { className: 'aw-ov-region-list' }, list)));
}

interface AppDimension {
  key: string;
  ariaLabel: string;
  items: readonly { id: string; label: string }[];
  value: string;
}

/** 「应用」一级的右侧检查器：把当前应用在五个封闭维度上的当前值与可换数量摊开，切换只改一维。 */
function renderAppInspector(dimensions: readonly AppDimension[]): React.ReactElement {
  const list = dimensions.map((dim) => h('div', { key: dim.key, className: 'aw-ov-region-item', 'data-aw-ov-dim': dim.key },
    h('span', { className: 'aw-ov-region-item-head' },
      h('strong', null, dim.ariaLabel),
      h('em', null, `${dim.items.length} 可换`)),
    h('span', { className: 'aw-ov-insp-sub' }, `当前 ${dim.items.find((item) => item.id === dim.value)?.label ?? dim.value}`)));
  return inspector('应用维度', h(React.Fragment, null,
    h('header', { className: 'aw-ov-insp-head' },
      h('div', null, h('strong', null, '应用'), h('span', { className: 'aw-ov-insp-sub' }, '五个封闭维度的当前值'))),
    h('p', { className: 'aw-ov-shell-desc' }, '切换只改这一维，其余维度保持当前值；换整个应用去模板库。'),
    ...list));
}

function renderComponentInspector(projection: AssetProjection, showcase: readonly ShowcaseCatalogView[], catalogHref: CatalogHref = DEFAULT_CATALOG_HREF): React.ReactElement {
  const items = projection.components.map((component) => {
    const view = showcase.find((item) => item.asset === component.id);
    const firstView = view?.views[0];
    const href = firstView
      ? catalogHref({ asset: component.id, view: firstView.id })
      : catalogHref({ component: component.id });
    const storyCount = view?.views.length ?? 0;
    const chip = storyCount > 0
      ? h('span', { className: 'aw-ov-chip is-ok' }, `${storyCount} 活样例`)
      : h('span', { className: 'aw-ov-chip is-muted' }, '无视觉样例');
    return h('a', { key: component.id, className: 'aw-ov-slot', href, 'data-ov-item': component.id },
      h('span', { className: 'aw-ov-slot-head' }, h('strong', null, component.title), chip),
      h('span', { className: 'aw-ov-slot-meta' }, `${component.states.length} 个声明状态 · v${component.version}`));
  });
  return inspector('基础组件', h(React.Fragment, null,
    h('header', { className: 'aw-ov-insp-head' },
      h('div', null,
        h('strong', null, '基础组件'),
        h('span', { className: 'aw-ov-insp-sub' }, `${projection.components.length} 个真实登记组件`))),
    h('div', { className: 'aw-ov-slots' }, items),
    h('p', { className: 'aw-ov-insp-foot' }, '点组件看真实运行的活样例，不贴静态截图')));
}

function renderContractInspector(projection: AssetProjection, catalogHref: CatalogHref = DEFAULT_CATALOG_HREF): React.ReactElement {
  const items = projection.contracts.map((contract) => h('a', {
    key: contract.id, className: 'aw-ov-slot', href: catalogHref({ contract: contract.id }), 'data-ov-item': contract.id,
  },
    h('span', { className: 'aw-ov-slot-head' },
      h('strong', null, contract.schemaId ?? contract.id),
      h('span', { className: 'aw-ov-chip is-muted' }, `${contract.publicSurface.length} 公开项`)),
    h('span', { className: 'aw-ov-slot-meta' }, contract.id)));
  return inspector('契约与绑定', h(React.Fragment, null,
    h('header', { className: 'aw-ov-insp-head' },
      h('div', null,
        h('strong', null, '契约与绑定'),
        h('span', { className: 'aw-ov-insp-sub' }, `${projection.contracts.length} 份公开协议`))),
    h('p', { className: 'aw-ov-shell-desc' }, '这一层不画视觉：它决定骨架各区域、导航与预览如何接线，只展示协议身份与公开面。'),
    h('div', { className: 'aw-ov-slots' }, items)));
}


function renderChain(projection: AssetProjection, shell: ShellProjection, summary: OverviewSummary, themeTitle: string, themeLabel: string, catalogHref: CatalogHref = DEFAULT_CATALOG_HREF): React.ReactElement {
  const theme = projection.themes[0];
  const themeText = `${themeTitle} · ${themeLabel}`;
  const firstComponent = projection.components[0];
  const firstContract = projection.contracts[0];
  const parts: React.ReactNode[] = [
    h('a', { key: 'shell', className: 'aw-ov-chain-node', href: catalogHref({ asset: shell.id }) },
      h('b', null, shell.title), h('span', null, `v${shell.version} · 外壳`)),
    h('span', { key: 'regions', className: 'aw-ov-chain-node' },
      h('b', null, shell.regions.length), h('span', null, '个区域')),
    h('a', { key: 'slots', className: 'aw-ov-chain-node', href: catalogHref({ view: 'catalog' }) },
      h('b', null, `${shell.slots.length} 个槽位`),
      h('span', null, `${summary.provided} 提供 · ${summary.degraded} 降级 · ${summary.unsupported} 不支持`)),
    theme
      ? h('a', { key: 'theme', className: 'aw-ov-chain-node', href: catalogHref({ 'theme-id': theme.id }) },
          h('b', null, themeText), h('span', null, '主题'))
      : h('span', { key: 'theme', className: 'aw-ov-chain-node' }, h('b', null, themeText), h('span', null, '主题')),
  ];
  if (firstComponent || firstContract) {
    parts.push(h('span', { key: 'pairs', className: 'aw-ov-chain-node' },
      h('b', null, `${projection.components.length} 组件 · ${projection.contracts.length} 契约`), h('span', null, '配套资产')));
  }
  // 并列事实摘要，不画依赖顺序箭头：第二级七个资产面之间不是先后关系。
  return h('footer', { className: 'aw-ov-chain', 'aria-label': '当前外壳的并列资产概览' }, parts);
}

/** 骨架之外的紧凑直达索引：不抢画布主线，供需要逐个进入槽位详情时使用。 */
function renderSlotDirectory(projection: AssetProjection, catalogHref: CatalogHref = DEFAULT_CATALOG_HREF): React.ReactElement {
  const groups = [...new Set(projection.slots.map((slot) => slot.group))];
  const ordered = ['global', 'navigation', 'content', ...groups].filter((group, index, list) => list.indexOf(group) === index);
  const sections = ordered.map((group) => {
    const slots = projection.slots.filter((slot) => slot.group === group).sort((a, b) => a.id.localeCompare(b.id));
    const chips = slots.map((slot) => h('a', {
      key: slot.id, className: 'aw-ov-dir-chip', href: catalogHref({ slot: slot.id }),
    }, h('strong', null, slot.label), h('code', null, slot.id)));
    return h('div', { key: group, className: 'aw-ov-dir-group' },
      h('span', null, phrase('group', group)), h('div', null, chips));
  });
  return h('details', { className: 'aw-ov-directory' },
    h('summary', null, `槽位目录 · ${projection.slots.length} 个语义槽位`),
    h('div', { className: 'aw-ov-directory-body' }, sections));
}

/** 第三级候选：完全由第二级并列面决定，口径与检查器同源，不另造清单。 */
function facetItems(
  facet: OverviewLayer,
  projection: AssetProjection,
  shell: ShellProjection,
  themes: readonly AssetPreviewTheme[],
  endId: string,
): CascadeOption[] {
  switch (facet) {
    case 'theme': return projection.themes.map((item) => ({ id: item.id, label: item.title }));
    case 'slot': return placementsOf(projection, shell, endId).slots.map((slot) => ({ id: slot.id, label: slot.label }));
    case 'shell': return shell.regions.map((region) => ({ id: region.id, label: region.label }));
    case 'page-template': {
      const built = projection.pageTemplates.map((template) => ({ id: template.id, label: template.title }));
      const planned = PLANNED_PAGE_TEMPLATES
        .filter((entry) => !projection.pageTemplates.some((template) => template.type === entry.id))
        .map((entry) => ({ id: entry.label, label: entry.label }));
      return [...built, ...planned];
    }
    case 'block': return PLANNED_BLOCKS.map((id) => ({ id, label: id }));
    case 'component': return projection.components.map((component) => ({ id: component.id, label: component.title }));
    case 'contract': return projection.contracts.map((contract) => ({ id: contract.id, label: contract.schemaId ?? contract.id }));
    case 'app': return [];
  }
}

/** 主题检查器：列出全部真实主题族及其自带明暗模式，点选即把主题族加载到预览画布。 */
function renderThemeInspector(
  projection: AssetProjection,
  activeFamily: string,
  catalogHref: CatalogHref = DEFAULT_CATALOG_HREF,
): React.ReactElement {
  const families = projection.themes;
  const rows = families.map((family) => {
    const swatches = themeSwatches(family.tokens);
    const active = family.id === activeFamily;
    return h('div', {
      key: family.id, className: `aw-ov-theme-card${active ? ' is-active' : ''}`,
      'data-ov-theme-family': family.id, 'aria-current': active ? 'true' : undefined,
      onClick: (): void => {
        if (typeof document === 'undefined') return;
        document.dispatchEvent(new CustomEvent('kw:tabs-change', { detail: { key: 'ov-theme-family', value: family.id } }));
      },
    },
      h('div', { className: 'aw-ov-theme-swatches', 'aria-hidden': 'true' },
        ...swatches.map((color, index) => h('i', { key: index, style: { background: color } }))),
      h('div', { className: 'aw-ov-theme-main' },
        h('strong', null, family.title),
        h('span', { className: 'aw-ov-theme-meta' },
          `${family.modes.map((mode) => mode.label).join(' / ')} · ${family.tokens.length} 项语义令牌`)),
      h('a', {
        className: 'aw-ov-theme-link', href: catalogHref({ 'theme-id': family.id }),
        onClick: (event: MouseEvent): void => event.stopPropagation(),
      }, '令牌'));
  });
  return inspector('主题族', h('div', { className: 'aw-ov-theme-inspector', 'data-aw-ov-theme-inspector': '' },
    h('div', { className: 'aw-ov-insp-head' },
      h('strong', null, `主题族 · ${families.length} 套`),
      h('span', { className: 'aw-ov-insp-sub' }, '每套自带浅深模式；换主题只换视觉令牌，不改外壳与槽位')),
    h('div', { className: 'aw-ov-theme-list' }, ...rows)));
}

/** 资产总览：逐级胶囊收拢导航（第 1 行展开第 2 行、第 2 行展开第 3 行）+ 真实外壳骨架画布。 */
export function renderOverview(
  projection: AssetProjection,
  showcase: readonly ShowcaseCatalogView[],
  params: Readonly<Record<string, string>> = {},
  catalogHref: CatalogHref = DEFAULT_CATALOG_HREF,
  templateCatalog: { instances: readonly TemplateInstance[]; errors: readonly string[] } = { instances: [], errors: [] },
): React.ReactElement {
  const dimensions = dimensionsOf(projection);
  const coordinatesPatch: Partial<TemplateCoordinates> = {};
  if (params.shell) coordinatesPatch.shell = params.shell;
  if (params.theme) coordinatesPatch.themeMode = params.theme as TemplateThemeMode;
  if (params.end) coordinatesPatch.ends = [params.end as TemplateEnd];
  if (params.page) coordinatesPatch.pageTemplate = params.page;
  if (params.pageLayout) coordinatesPatch.pageLayout = params.pageLayout as TemplatePageLayout;
  // 未从模板库选中实例时，预览区展示平台活样例；只有显式选中某套实例才载入其实例坐标与案例内容变量。
  const templateView = params.instance === undefined || params.instance === ''
    ? { ok: true, errors: [] as readonly string[], coordinates: undefined, instance: undefined, caseItem: undefined }
    : resolveTemplateView({
      instances: templateCatalog.instances, dimensions,
      instanceId: params.instance, caseId: params.case, coordinatesPatch,
    });
  // 未指定时落在等价现网的五区形态上：全画布会让人误以为「界面什么都没了」。
  const initialShell = projection.shells.find((item) => item.id === (templateView.coordinates?.shell ?? params.shell))
    ?? projection.shells.find((item) => item.form && item.id === DEFAULT_FORM_ID)
    ?? projection.shells[0];
  if (!initialShell) {
    return h('section', { className: 'aw-ov-empty' },
      h('div', { className: 'kw-empty' }, h('p', null, '还没有登记应用外壳资产。')));
  }
  // 布局形态由某个外壳实现，预览视图也归那个实现：选「顶栏 + 页签 + 侧栏 + 内容 + 底栏」就是看 console 的活样例。
  const catalog = showcase.find((item) => item.asset === initialShell.implementation)
    ?? showcase.find((item) => item.asset === initialShell.id);
  // 一个实现可以承载多种形态：先按形态挑它自己的视图，别让切片永远只播第一条。
  const storyOfForm = catalog?.views.find((item) => item.props?.form === initialShell.id);
  const view: ShowcaseAssetView | undefined = catalog?.renderable
    ? (storyOfForm ?? catalog.views.find((item) => item.id === 'overview') ?? catalog.views[0])
    : undefined;
  const themes: readonly AssetPreviewTheme[] = view && view.themes.length > 0 ? view.themes : ['light', 'dark'];
  // 没有预览视图时端切换仍在：三端是平台口径，不该等某个实现的样例才有。
  const ends: readonly ShowcaseEndView[] = view?.ends.length ? view.ends : PLATFORM_ENDS;
  const initialEnd: ShowcaseEndView | undefined = ends.find((item) => item.id === params.end)
    ?? ends.find((item) => item.id === view?.defaultEnd)
    ?? ends[0];

  const shell = initialShell;
  const rawFacetParam = params.facet ?? params.layer ?? '';
  const aliased = FACET_ALIASES[rawFacetParam] ?? rawFacetParam;
  const activeTop: TopFacetDef = TOP_FACETS.find((item) => item.id === (aliased || DEFAULT_FACET)) ?? TOP_FACETS[0];
  const layer = activeTop.layer;
  const selectedRegionParam = params.region ?? '';
  const insp: 'region' | 'slot' = params.insp === 'slot' ? 'slot' : 'region';
  const item = params.item ?? '';
  const preferredTheme = params.theme ?? templateView.coordinates?.themeMode;
  const theme: AssetPreviewTheme = themes.includes(preferredTheme as AssetPreviewTheme)
    ? preferredTheme as AssetPreviewTheme
    : (view?.defaultTheme ?? 'light');
  const themeFamily = params.themeFamily !== undefined && projection.themes.some((item) => item.id === params.themeFamily)
    ? params.themeFamily
    : (templateView.instance?.coordinates.theme ?? projection.themes[0]?.id ?? 'cockpit-theme');
  const activeTheme = projection.themes.find((item) => item.id === themeFamily) ?? projection.themes[0];
  const themeTitle = activeTheme?.title ?? '主题';
  const themeLabel = themeLabelOf(projection, theme, themeFamily);
  const { slots: placements, summary } = placementsOf(projection, shell, initialEnd?.id ?? 'desktop');
  const regionMeta = shell.regions.map((region) => ({
    id: region.id,
    label: region.label,
    count: placements.filter((slot) => slot.regionId === region.id).length,
  }));
  const tones = regionTones(shell.regions);

  // 槽位一级下选中某个槽位时自动聚焦其落点区域；显式 region 参数优先。
  const slotHit = layer === 'slot' && item ? placements.find((slot) => slot.id === item) : undefined;
  const effectiveRegion = selectedRegionParam || (slotHit?.regionId ?? '');

  const endId = initialEnd?.id ?? 'desktop';
  const subItems: { id: string; label: string }[] = (() => {
    switch (activeTop.id) {
      case 'app': return [];
      case 'layout': return projection.shells.filter((item) => item.form).map((item) => ({ id: item.id, label: item.title }));
      case 'slot': return [{ id: '__all', label: '全部槽位' }, ...facetItems('slot', projection, shell, themes, endId)];
      case 'theme': return facetItems('theme', projection, shell, themes, endId);
      default: return facetItems(layer, projection, shell, themes, endId);
    }
  })();
  const subValue = (() => {
    switch (activeTop.id) {
      case 'layout': return shell.id;
      case 'slot': return slotHit ? slotHit.id : '__all';
      case 'theme': return themeFamily;
      default: return item || subItems[0]?.id || '';
    }
  })();

  const themeItems = (activeTheme?.modes ?? []).map((mode) => ({ id: mode.mode, label: mode.label }));
  const pageLayoutId: TemplatePageLayout = templateView.coordinates?.pageLayout
    ?? (params.pageLayout as TemplatePageLayout | undefined)
    ?? 'single';
  const pageTemplateId = templateView.coordinates?.pageTemplate ?? params.page ?? (projection.pageTemplates[0]?.id ?? '');
  /**
   * 「应用」一级的维度条：五个封闭维度各是一组候选，当前值即该应用已应用的那一项。
   * 候选只从平台声明派生（外壳投影 / 页面形态投影 / 分区契约 / 主题族 / 主题自带明暗），实例不能扩充维度。
   */
  const appDimensions: readonly AppDimension[] = [
    { key: 'ov-dim-shell', ariaLabel: '布局', items: projection.shells.filter((item) => item.form).map((item) => ({ id: item.id, label: item.title })), value: shell.id },
    { key: 'ov-dim-page', ariaLabel: '页面分区', items: PAGE_LAYOUT_IDS.map((id) => ({ id, label: LAYOUT_LABELS[id] })), value: pageLayoutId },
    { key: 'ov-dim-template', ariaLabel: '页面形态', items: projection.pageTemplates.map((item) => ({ id: item.id, label: item.title })), value: pageTemplateId },
    { key: 'ov-dim-theme', ariaLabel: '主题族', items: projection.themes.map((item) => ({ id: item.id, label: item.title })), value: themeFamily },
    { key: 'ov-dim-mode', ariaLabel: '明暗', items: themeItems, value: theme },
  ];
  const controls = h('div', { className: 'aw-ov-controls', 'data-aw-ov-controls': '' },
    h('div', { className: 'aw-ov-row', 'data-aw-ov-row': '0' },
      h(ReactTabs, {
        level: 'secondary', tabsKey: 'ov-top', items: TOP_FACETS.map((item) => ({ id: item.id, label: item.label })),
        value: activeTop.id, ariaLabel: '资产一级分类', inline: true, disablePicker: true,
        onChange: (value: string): void => {
          if (typeof document === 'undefined') return;
          document.dispatchEvent(new CustomEvent('kw:tabs-change', { detail: { key: 'ov-top', value } }));
        },
        onReselect: (): void => {
          if (typeof document === 'undefined') return;
          document.dispatchEvent(new CustomEvent('kw:ov-toggle-sub'));
        },
      }),
      h('button', {
        type: 'button', className: 'aw-ov-library-btn', 'data-aw-ov-library': '',
        onClick: (): void => {
          if (typeof document === 'undefined') return;
          document.dispatchEvent(new CustomEvent('kw:ov-open-library'));
        },
      }, '模板库')),
    activeTop.id === 'app'
      ? h('div', { className: 'aw-ov-row', 'data-aw-ov-row': '1', 'data-ov-sub-row': '', 'data-aw-ov-dims': '' },
          ...appDimensions.map((dim) => h(ReactTabs, {
            key: dim.key,
            level: 'secondary', tabsKey: dim.key, items: dim.items, value: dim.value,
            ariaLabel: dim.ariaLabel, inline: true, disablePicker: true,
            onChange: (value: string): void => {
              if (typeof document === 'undefined') return;
              document.dispatchEvent(new CustomEvent('kw:tabs-change', { detail: { key: dim.key, value } }));
            },
          })))
      : h('div', { className: 'aw-ov-row', 'data-aw-ov-row': '1', 'data-ov-sub-row': '' },
      h(ReactTabs, {
        level: 'secondary', tabsKey: activeTop.id === 'theme' ? 'ov-theme-family' : activeTop.subTabsKey,
        items: subItems, value: subValue, ariaLabel: `${activeTop.label}子项`,
        inline: true, disablePicker: true,
        onChange: (value: string): void => {
          if (typeof document === 'undefined') return;
          const key = activeTop.id === 'theme' ? 'ov-theme-family' : activeTop.subTabsKey;
          document.dispatchEvent(new CustomEvent('kw:tabs-change', { detail: { key, value } }));
        },
      })));

  const deviceIcons: Readonly<Record<string, string>> = Object.freeze({
    desktop: 'M3 4h18v11H3zM8 19h8M12 15v4',
    tablet: 'M6 3h12v18H6zM11 18h2',
    mobile: 'M8 2h8v20H8zM11 18.5h2',
  });
  const deviceButtons = ends.map((entry) => h('button', {
    key: entry.id, type: 'button', className: `aw-ov-device-btn${entry.id === initialEnd?.id ? ' is-active' : ''}`,
    'data-ov-device': entry.id, 'data-kw-tabs': 'ov-end', 'aria-label': entry.label, 'aria-pressed': String(entry.id === initialEnd?.id),
    title: entry.label,
    onClick: (): void => {
      if (typeof document === 'undefined') return;
      document.dispatchEvent(new CustomEvent('kw:tabs-change', { detail: { key: 'ov-end', value: entry.id } }));
    },
  }, h('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
    h('path', { d: deviceIcons[entry.id] ?? deviceIcons['desktop']! }))));
  const baseFrameSrc = view && initialEnd
    ? ((view.previewUrls[theme] && view.previewUrls[theme][initialEnd.id]) || view.previewUrl)
    : '';
  const frameParams = [
    ...(themeFamily !== projection.themes[0]?.id ? [`themeFamily=${encodeURIComponent(themeFamily)}`] : []),
    ...(params.case ? [`case=${encodeURIComponent(params.case)}`] : []),
  ];
  const frameSrc = baseFrameSrc === '' || frameParams.length === 0
    ? baseFrameSrc
    : `${baseFrameSrc}${baseFrameSrc.includes('?') ? '&' : '?'}${frameParams.join('&')}`;
  const instance = templateView.instance;
  const instanceErrors = [...templateCatalog.errors, ...templateView.errors];
  const stagebar = h('div', { className: 'aw-ov-stagebar' },
    h('div', { className: 'aw-ov-context', 'data-aw-ov-context': '' },
      h('strong', null, shell.title),
      h('span', { className: 'aw-ov-version' }, `v${shell.version}`),
      h('span', { className: 'aw-ov-sep' }, '·'),
      h('span', null, themeTitle),
      instance ? h('span', { className: 'aw-ov-loaded-instance', 'data-aw-ov-loaded-instance': instance.id }, instance.title) : null),
    h('div', { className: 'aw-ov-endbar' },
      h(ReactTabs, {
        level: 'secondary', tabsKey: 'ov-theme', items: themeItems, value: theme, ariaLabel: '主题明暗模式', inline: true, disablePicker: true,
        onChange: (value: string): void => {
          if (typeof document === 'undefined') return;
          document.dispatchEvent(new CustomEvent('kw:tabs-change', { detail: { key: 'ov-theme', value } }));
        },
      }),
      ends.length > 0 ? h('div', { className: 'aw-ov-devices', role: 'group', 'aria-label': '预览端' }, ...deviceButtons) : null,
      frameSrc !== '' && (!instance || allowsEntitlement(instance.provenance.license.entitlement, 'preview'))
        ? h('a', { className: 'aw-ov-fullscreen', 'data-aw-ov-fullscreen': '', href: frameSrc, target: '_blank', rel: 'noopener noreferrer' }, '全屏试玩')
        : h('span', { className: 'aw-ov-fullscreen is-locked' }, '全屏试玩需授权')));
  const canvas = view && initialEnd
    ? h('div', { className: 'aw-ov-canvas', 'data-aw-ov-canvas': '' },
        h('div', { className: 'aw-ov-frame', 'data-aw-ov-frame': '' },
          h('div', { className: 'aw-ov-viewport', 'data-aw-ov-viewport': '' },
            h('iframe', {
              'data-aw-ov-iframe': '', 'data-aw-end': initialEnd.id, 'data-aw-w': initialEnd.width, 'data-aw-h': initialEnd.height,
              src: frameSrc, width: initialEnd.width, height: initialEnd.height,
              title: `${shell.title} · ${initialEnd.label}`, loading: 'eager',
            }),
            h('div', { className: 'aw-ov-overlay', 'data-aw-ov-overlay': '' }))))
      : h('div', { className: 'aw-ov-canvas', 'data-aw-ov-canvas': '' },
          h('div', { className: 'kw-empty' }, h('p', null, catalog ? '这套外壳还没有登记可运行的活样例视图。' : '没有找到这套外壳的活样例。')));

  const extras = layer === 'app'
    ? renderAppInspector(appDimensions)
    : layer === 'theme'
    ? renderThemeInspector(projection, themeFamily, catalogHref)
    : layer === 'slot'
      ? renderSlotInspector(placements, summary, effectiveRegion, catalogHref, item)
      : layer === 'shell'
        ? renderShellInspector(shell, placements, summary, catalogHref, selectedRegionParam, insp, tones)
        : layer === 'page-template'
          ? renderPageTemplateInspector(projection, showcase, catalogHref)
          : layer === 'block'
            ? renderPlannedInspector('业务区块 / 模式', PLANNED_BLOCKS, '§7.5')
            : layer === 'component'
              ? renderComponentInspector(projection, showcase, catalogHref)
              : renderContractInspector(projection, catalogHref);

  const slotAnchors = placements.map((slot) => ({
    id: slot.id, label: slot.label, regionId: slot.regionId, state: slot.state,
    anchorSelector: slot.anchor === undefined ? '' : slotAnchorSelector(slot.anchor),
  }));
  const data = JSON.stringify({ regions: regionMeta, tones, item, selectedRegion: selectedRegionParam, slots: slotAnchors }).replace(/</g, '\\u003c');
  return h('section', {
    className: 'aw-ov', 'data-aw-ov-root': '', 'data-aw-ov-layer': layer, 'data-aw-ov-top': activeTop.id, 'data-aw-ov-shell': shell.id,
    'data-aw-ov-region': selectedRegionParam, 'data-aw-ov-insp': insp, 'data-aw-ov-theme': theme,
    'data-aw-ov-theme-family': themeFamily, 'data-aw-ov-page-layout': pageLayoutId, 'aria-label': '资产总览',
  },
    controls,
    h('div', { className: 'aw-ov-stage', 'data-aw-ov-stage': '' },
      stagebar,
      instanceErrors.length > 0
        ? h('div', { className: 'aw-ov-instance-error', 'data-aw-ov-instance-error': '' }, instanceErrors.join('；'))
        : null,
      h('div', { className: 'aw-ov-body has-inspector' }, canvas, extras)),
    h('details', { className: 'aw-ov-directory', 'data-ov-chain-details': '' },
      h('summary', null, `资产链摘要 · ${summary.provided} 提供 / ${summary.degraded} 降级`),
      renderChain(projection, shell, summary, themeTitle, themeLabel, catalogHref)),
    renderSlotDirectory(projection, catalogHref),
    h('script', { type: 'application/json', 'data-aw-ov-data': '', dangerouslySetInnerHTML: { __html: data } }));
}
