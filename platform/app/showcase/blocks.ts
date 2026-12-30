/**
 * 资产详情区块：把"事实槽"装配成页面。
 *
 * 分工：facts.ts 负责从平台声明算出事实（唯一知道声明字段名的地方），本文件只把事实渲染成区块。
 * 区块只接收 AssetFacts，不读文件、不认声明字段名；新增一个声明字段时，改 facts 的一处映射即可，
 * 页面与区块不需要跟着改。每类资产在 ASSET_VIEWS 里登记启用哪些区块与顺序，不写自己的页面代码。
 */
import * as React from 'react';
import { RBadge, ReactTabs, ReactTable } from '../renderers/react/ui.ts';
import { staticColumn } from '../ui.ts';
import { phrase, stateTone } from './glossary.ts';

const h = React.createElement;

export type AssetKind = 'slot' | 'slot-card' | 'shell' | 'component' | 'theme' | 'contract';

export interface FactBadge { label: string; tone?: 'brand' | 'neutral' | 'muted' }

export interface FactIdentity {
  eyebrow?: string;
  title: string;
  oneLine?: string | undefined;
  badges: FactBadge[];
  markSvg?: string | undefined;
  /** 标题右侧的 ID 标识；只在技术层与折叠里露出，主标题保持人话。 */
  identifier?: string | undefined;
  /** 目录卡片等需要整块可点：标题成为链接，卡片本身不嵌套第二套结构。 */
  href?: string | undefined;
}

export interface SketchOccupant { label: string; focus: boolean }

/** 一个物理区域的骨架盒子：角色排布语义（inline/floating、走向、贴边）+ 本次落点里它承载谁。 */
export interface SketchRegion {
  id: string;
  label: string;
  role: string;
  layer: 'inline' | 'floating';
  axis?: 'column' | 'row';
  edge: 'start' | 'end';
  occupants: SketchOccupant[];
  present: boolean;
}

/** 一种落点：同一区域 + 同一形态 + 同一顺位，覆盖若干断点。 */
export interface PlacementStep {
  breakpoints: string[];
  breakpointLabel: string;
  regionId: string;
  regionLabel: string;
  presentationLabel: string;
  order?: number;
  humanLine: string;
  /** 该落点实际承载它的槽位（降级时为下游槽位）；标题用于说明"合并进谁"。 */
  carrierNote?: string | undefined;
  /** 覆盖示意图下的说明文字（外壳区域布局等没有具体落点时使用）。 */
  caption?: string | undefined;
  /** 这次落点里的区域占用，决定骨架画什么、谁被点亮。 */
  regions: SketchRegion[];
}

export interface PlacementFact {
  carrierId: string;
  carrierTitle: string;
  state: string;
  stateLabel: string;
  steps: PlacementStep[];
  note?: string;
}

export interface DistributionFact {
  total: number;
  sentence: string;
  slices: Array<{ state: string; label: string; count: number; carriers: string[]; carrierIds: string[] }>;
}

export interface UsageFact {
  heading: string;
  items: Array<{ label: string; note?: string }>;
  emptyNote?: string | undefined;
}

export interface ChainFact { label: string; from: string; to: string; modeLabel: string; humanLine: string }

export interface StatusChip { label: string; note?: string; declared?: boolean }

export type FactInline = string | { code: string };
/** 事实表格单元格：一段内联文本、等宽代码值、同一行片段拼接（parts）或按行堆叠（lines）。 */
export type FactCell = FactInline | { parts: FactCell[] } | { lines: FactCell[] };

export interface StateTableFact {
  heading: string;
  /** 首列（行名）的标题，默认"项目"。 */
  labelHeader?: string | undefined;
  columns: string[];
  rows: Array<{ label: string; cells: FactCell[] }>;
  emptyNote?: string;
  /** 长表收进折叠区，默认只露出人话结论。 */
  details?: boolean | undefined;
}

export interface DependencyFact { groups: Array<{ label: string; items: string[] }>; details?: boolean | undefined; heading?: string | undefined }

export interface ProvenanceFact {
  note?: string | undefined;
  rows: Array<{ label: string; value: FactCell }>;
  source?: string | undefined;
}

export interface SpecimenToken { name: string; label: string; group: string; light?: string; dark?: string }
export interface SpecimenGroup {
  id: string;
  label: string;
  tokens: SpecimenToken[];
  /** 这一组怎么看：色卡看两侧取值、字号看实际大小、间距看刻度……每组一句，不共用总说明。 */
  note?: string | undefined;
  subgroups?: Array<{ id: string; label: string; tokens: SpecimenToken[] }>;
}

export interface StateChipFact { heading: string; items: StatusChip[]; emptyNote?: string | undefined }
export interface SpecimensFact { groups: SpecimenGroup[]; modes: string[]; intro?: string | undefined; prompt?: string | undefined; tabs?: boolean | undefined }

/** 活样例：组件自己声明的故事，直接跑同一份组件代码，随代码变化。 */
export interface PreviewFact {
  heading: string;
  intro?: string | undefined;
  contrast?: string | undefined;
  stories: Array<{ title: string; description?: string | undefined; href: string; ends: string[] }>;
}

/** 各类资产共有的事实位：身份、来源、缺口。 */
interface FactBase {
  id: string;
  identity: FactIdentity;
  provenance?: ProvenanceFact | undefined;
  gaps: string[];
}

/** 以下六个类型就是"该类资产必须提供哪些事实"。构造期缺字段直接类型报错，
 *  渲染期只按 kind 取用；新增一类资产时，先在这里登记它必须提供的事实。 */
export interface SlotFacts extends FactBase {
  kind: 'slot';
  distribution: DistributionFact;
  placements: PlacementFact[];
  chains: ChainFact[];
  usage: UsageFact;
}

export interface SlotCardFacts extends FactBase {
  kind: 'slot-card';
  distribution: DistributionFact;
}

export interface ShellFacts extends FactBase {
  kind: 'shell';
  placements: PlacementFact[];
  usage: UsageFact;
  table: StateTableFact;
  provenance: ProvenanceFact;
}

export interface ComponentFacts extends FactBase {
  kind: 'component';
  chips: StateChipFact;
  preview?: PreviewFact | undefined;
  dependencies: DependencyFact;
  provenance: ProvenanceFact;
}

export interface ThemeFacts extends FactBase {
  kind: 'theme';
  specimens: SpecimensFact;
  table: StateTableFact;
  provenance: ProvenanceFact;
}

export interface ContractFacts extends FactBase {
  kind: 'contract';
  chips: StateChipFact;
  dependencies: DependencyFact;
  usage: UsageFact;
  provenance: ProvenanceFact;
}

export type AssetFacts = SlotFacts | SlotCardFacts | ShellFacts | ComponentFacts | ThemeFacts | ContractFacts;

export type BlockId = 'identity' | 'distribution' | 'placements' | 'chains' | 'usage' | 'chips' | 'table' | 'dependencies' | 'specimens' | 'preview' | 'provenance' | 'gaps';

/** 每类资产只登记区块清单与顺序；页面模板不写在模块里。 */
export const ASSET_VIEWS: Readonly<Record<AssetKind, readonly BlockId[]>> = Object.freeze({
  'slot-card': ['identity', 'distribution'],
  slot: ['identity', 'distribution', 'placements', 'chains', 'usage', 'provenance', 'gaps'],
  shell: ['identity', 'placements', 'table', 'usage', 'provenance', 'gaps'],
  component: ['identity', 'chips', 'preview', 'dependencies', 'provenance', 'gaps'],
  theme: ['identity', 'specimens', 'table', 'provenance', 'gaps'],
  contract: ['identity', 'chips', 'usage', 'dependencies', 'provenance', 'gaps'],
});

const STATE_BADGE_TONE: Readonly<Record<string, 'ok' | 'warn' | 'danger' | 'neutral'>> = Object.freeze({
  positive: 'ok', caution: 'warn', muted: 'neutral',
});

function stateBadge(state: string): React.ReactElement {
  return h(RBadge, { tone: STATE_BADGE_TONE[stateTone(state)] ?? 'neutral' }, phrase('state', state));
}

function section(heading: string, note: string, body: React.ReactNode): React.ReactElement {
  return h('section', { className: 'aw-block' },
    h('div', { className: 'aw-block-head' },
      h('h3', { className: 'kw-section-title' }, heading),
      note ? h('span', { className: 'kw-muted' }, note) : null),
    body);
}

/* ---------------- 区块：身份 ---------------- */

function identityBlock(facts: AssetFacts): React.ReactElement {
  const { identity } = facts;
  const mark = identity.markSvg
    ? h('span', { className: 'aw-brand-mark', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: identity.markSvg } })
    : null;
  const badges = identity.badges.map((item, index) => item.tone === 'brand'
    ? h('span', { key: index, className: 'aw-brand-pill' }, item.label)
    : h(RBadge, { key: index, tone: 'neutral' }, item.label));
  const eyebrow = identity.eyebrow ? h('span', { className: 'aw-eyebrow' }, identity.eyebrow) : null;
  return h('section', { className: 'aw-block aw-block--identity' },
    h('div', { className: 'aw-brand-hero' },
      mark,
      h('div', { className: 'aw-brand-id' },
        eyebrow,
        h('h2', { className: 'aw-hero-title', id: 'showcase-title' },
          identity.href ? h('a', { className: 'aw-title-link', href: identity.href }, identity.title) : identity.title),
        identity.oneLine ? h('p', { className: 'kw-muted' }, identity.oneLine) : null),
      badges,
      identity.identifier && identity.href ? h('code', { className: 'aw-card-ident' }, identity.identifier) : null));
}

/* ---------------- 区块：存在性分布 ---------------- */

function distributionBlock(facts: AssetFacts): React.ReactNode {
  if (!('distribution' in facts)) return null;
  const distribution = facts.distribution;
  if (distribution.total === 0) return null;
  const segments = distribution.slices.filter((slice) => slice.count > 0).map((slice) => {
    const width = Math.round((slice.count / distribution.total) * 100);
    const tip = `${slice.label}：${slice.carriers.join('、') || '—'}${slice.carrierIds.length > 0 ? `（${slice.carrierIds.join('、')}）` : ''}`;
    return h('span', { key: slice.state, className: `aw-dist-seg is-${slice.state}`, style: { flex: width }, title: tip },
      h('span', { className: 'aw-sr' }, tip));
  });
  const legend = distribution.slices.map((slice) => h('span', { key: slice.state, className: 'aw-dist-key' },
    h('i', { className: `aw-dist-dot is-${slice.state}`, 'aria-hidden': 'true' }),
    `${slice.label} ${slice.count}`));
  const body = h(React.Fragment, null,
    h('p', { className: 'aw-dist-sentence' }, distribution.sentence),
    h('div', { className: 'aw-dist-bar', role: 'img', 'aria-label': distribution.sentence }, segments),
    h('div', { className: 'aw-dist-legend' }, legend));
  return facts.kind === 'slot-card'
    ? h('section', { className: 'aw-block' }, body)
    : section('在各套外壳里的分布', '', body);
}

/* ---------------- 区块：位置证据（区域骨架 + 并排对比） ---------------- */

function sketch(placement: PlacementFact, step: PlacementStep): React.ReactElement {
  const regions = step.regions.filter((region) => region.present);
  const columns = regions.filter((region) => region.layer === 'inline' && region.axis === 'column');
  const rows = regions.filter((region) => region.layer === 'inline' && region.axis !== 'column');
  const floating = regions.filter((region) => region.layer === 'floating');
  const chips = (region: SketchRegion): React.ReactNode => region.occupants.length === 0
    ? null
    : h('span', { className: 'aw-sketch-slots' }, region.occupants.map((occupant, index) => h('span', {
        key: index, className: `aw-sketch-chip${occupant.focus ? ' is-focus' : ''}`,
      }, occupant.label)));
  const box = (region: SketchRegion): React.ReactElement => {
    const hit = region.id === step.regionId;
    return h('span', {
      key: region.id, className: `aw-sketch-region is-${region.role}${hit ? ' is-hit' : ''}`, 'data-region': region.id,
    }, h('span', { className: 'aw-sketch-name' }, region.label), chips(region));
  };
  const floatBox = (region: SketchRegion): React.ReactElement => {
    const hit = region.id === step.regionId;
    return h('span', {
      key: region.id, className: `aw-sketch-float is-${region.role} is-${region.edge}${hit ? ' is-hit' : ''}`, 'data-region': region.id,
    }, h('span', { className: 'aw-sketch-name' }, region.label), chips(region));
  };
  return h('figure', { className: 'aw-sketch', 'data-sketch': placement.carrierId },
    h('div', { className: `aw-sketches${columns.length > 0 ? ' has-column' : ''}` },
      columns.length > 0 ? h('div', { className: 'aw-sketch-column' }, columns.map(box)) : null,
      h('div', { className: 'aw-sketch-flow' }, rows.map(box)),
      floating.map(floatBox)),
    h('figcaption', { className: 'aw-sketch-cap' }, step.caption ?? step.breakpointLabel));
}

function placementsBlock(facts: AssetFacts): React.ReactNode {
  const placements = 'placements' in facts ? facts.placements : [];
  if (placements.length === 0) return null;
  const columns = placements.map((placement) => h('article', { key: placement.carrierId, className: 'aw-compare-col' },
    h('header', { className: 'aw-compare-head' },
      h('strong', null, placement.carrierTitle), stateBadge(placement.state)),
    placement.steps.length > 0
      ? placement.steps.map((step, index) => h(React.Fragment, { key: index }, sketch(placement, step)))
      : h('p', { className: 'kw-muted' }, '这套外壳没有声明落点。'),
    placement.note ? h('p', { className: 'kw-muted' }, placement.note) : null));
  return section(facts.kind === 'shell' ? '区域与槽位落点' : '在界面中的位置', '按各套外壳的现行声明自动生成', h('div', { className: 'aw-compare' }, columns));
}

/* ---------------- 区块：降级链 ---------------- */

function chainsBlock(facts: AssetFacts): React.ReactNode {
  const chains = 'chains' in facts ? facts.chains : [];
  if (chains.length === 0) return null;
  const items = chains.map((chain, index) => h('li', { key: index, className: 'aw-chain' },
    h('span', { className: 'aw-chain-node' }, chain.from),
    h('span', { className: 'aw-chain-arrow', 'aria-hidden': 'true' }, '→'),
    h('span', { className: 'aw-chain-node is-target' }, chain.to),
    h('span', { className: 'aw-chain-mode' }, chain.modeLabel),
    h('span', { className: 'kw-muted' }, chain.humanLine)));
  return section('没有它的时候落到哪里', '', h('ul', { className: 'aw-chain-list' }, items));
}

/* ---------------- 区块：使用方 ---------------- */

function usageBlock(facts: AssetFacts): React.ReactNode {
  if (!('usage' in facts)) return null;
  const usage = facts.usage;
  const items = usage.items.map((item, index) => h('li', { key: index },
    h('strong', null, item.label),
    item.note ? h('span', { className: 'kw-muted' }, ' ', item.note) : null));
  const empty = usage.items.length === 0
    ? h('p', { className: 'kw-muted' }, usage.emptyNote ?? '当前没有声明使用方。')
    : null;
  return section(usage.heading, '', h(React.Fragment, null, h('ul', { className: 'aw-usage' }, items), empty));
}

/* ---------------- 区块：状态 ---------------- */

function chipsBlock(facts: AssetFacts): React.ReactNode {
  if (!('chips' in facts)) return null;
  const chips = facts.chips;
  const items = chips.items.length === 0
    ? h('span', { className: 'kw-muted' }, chips.emptyNote ?? '未声明')
    : chips.items.flatMap((chip, index) => {
        const node = h(RBadge, { key: `chip-${index}`, tone: 'neutral' }, chip.declared === false ? `${chip.label} · 不适用` : chip.label);
        return index === 0 ? [node] : [' ', node];
      });
  return section(chips.heading, '', h('p', { className: 'aw-chips' }, items));
}

/* ---------------- 区块：验证证据 ---------------- */

function previewBlock(facts: AssetFacts): React.ReactNode {
  if (!('preview' in facts) || facts.preview === undefined) return null;
  const preview = facts.preview;
  const intro = preview.intro ? h('p', { className: 'kw-muted' }, preview.intro) : null;
  const links = preview.stories.map((story) => h('li', { key: story.href },
    h('a', { className: 'aw-preview-link', href: story.href },
      h('strong', null, story.title),
      h('span', { className: 'kw-muted' }, story.ends.map((end) => phrase('breakpoint', end)).join(' · ')),
      story.description ? h('span', { className: 'aw-preview-desc' }, story.description) : null,
      h('span', { className: 'aw-preview-go' }, '打开样例 →'))));
  const contrast = preview.contrast ? h('p', { className: 'aw-group-note' }, preview.contrast) : null;
  return section(preview.heading, '', h(React.Fragment, null,
    intro,
    h('ul', { className: 'aw-previews' }, links),
    contrast));
}

/** 事实单元格 → React 节点：文本直接作为子节点，代码值走 code，parts 同行拼接，lines 逐行堆叠。 */
function factCellNode(cell: FactCell, key?: number): React.ReactNode {
  if (typeof cell === 'string') return cell;
  if ('code' in cell) return h('code', { key }, cell.code);
  if ('parts' in cell) return h(React.Fragment, { key }, cell.parts.map((part, index) => factCellNode(part, index)));
  const children: React.ReactNode[] = [];
  cell.lines.forEach((line, index) => {
    if (index > 0) children.push(h('br', { key: `br-${index}` }));
    children.push(factCellNode(line, index));
  });
  return h(React.Fragment, { key }, children);
}

function tableBlock(facts: AssetFacts): React.ReactNode {
  if (!('table' in facts)) return null;
  const table = facts.table;
  const markup = h(ReactTable, {
    columns: [
      staticColumn('label', table.labelHeader ?? '项目'),
      ...table.columns.map((column, index) => staticColumn(`c${index}`, column)),
    ],
    rows: table.rows.map((row, rowIndex) => {
      const record: Record<string, unknown> = { id: `row-${rowIndex}`, label: row.label };
      row.cells.forEach((cell, cellIndex) => { record[`c${cellIndex}`] = cell; });
      return record;
    }),
    rowKey: 'id',
    emptyText: table.emptyNote ?? '未声明',
    'aria-label': table.heading,
    renderCell: (row: Record<string, unknown>, col: { field: string }) => col.field === 'label'
      ? h('strong', null, String(row['label']))
      : factCellNode(row[col.field] as FactCell),
  });
  if (table.details) {
    return h('section', { className: 'aw-block' },
      h('details', { className: 'aw-tech-details' },
        h('summary', null, table.heading),
        markup));
  }
  return section(table.heading, '', markup);
}

/* ---------------- 区块：依赖 ---------------- */

function dependenciesBlock(facts: AssetFacts): React.ReactNode {
  if (!('dependencies' in facts)) return null;
  const dependencies = facts.dependencies;
  if (dependencies.groups.length === 0) return null;
  const groups = dependencies.groups.map((group, index) => h('div', { key: index, className: 'aw-dep-group' },
    h('h4', { className: 'kw-section-title' }, group.label),
    h('p', { className: 'aw-dep-items' }, group.items.length > 0
      ? group.items.map((item, itemIndex) => h('code', { key: itemIndex }, item))
      : h('span', { className: 'kw-muted' }, '未声明'))));
  const heading = dependencies.heading ?? '依赖';
  if (dependencies.details) {
    return h('section', { className: 'aw-block' },
      h('details', { className: 'aw-tech-details' },
        h('summary', null, `${heading}（专业查看）`),
        groups));
  }
  return section(heading, '', groups);
}

/* ---------------- 区块：外观标本（主题、字体、色阶等） ---------------- */

function specimen(token: SpecimenToken): React.ReactElement {
  const variable = `var(${token.name})`;
  switch (token.group) {
    case 'color':
      return h('span', {
        className: 'aw-token-color',
        style: { background: token.light && token.dark ? `linear-gradient(90deg, ${token.light} 50%, ${token.dark} 50%)` : variable },
        'aria-hidden': 'true',
      });
    case 'font-family':
      return h('span', { className: 'aw-token-specimen aw-token-font-family', style: { fontFamily: variable } }, '开物 Aa');
    case 'font':
      return h('span', { className: 'aw-token-specimen', style: { fontSize: variable, lineHeight: 1 } }, 'Aa');
    case 'leading':
      return h('span', { className: 'aw-token-specimen aw-token-leading', style: { lineHeight: variable } }, '文字行高', h('br'), '样例对照');
    case 'weight':
      return h('span', { className: 'aw-token-specimen', style: { fontWeight: variable } }, '文字粗细');
    case 'space':
      return h('span', { className: 'aw-token-track' }, h('span', { className: 'aw-token-bar', style: { width: variable }, 'aria-hidden': 'true' }));
    case 'size':
      return h('span', { className: 'aw-token-track' }, h('span', { className: 'aw-token-box', style: { height: variable }, 'aria-hidden': 'true' }));
    case 'radius':
      return h('span', { className: 'aw-token-specimen aw-token-radius', style: { borderRadius: variable }, 'aria-hidden': 'true' });
    case 'border':
      return h('span', { className: 'aw-token-track' }, h('span', { className: 'aw-token-border', style: { borderTopWidth: variable }, 'aria-hidden': 'true' }));
    case 'shadow':
      return h('span', { className: 'aw-token-track is-tall' }, h('span', { className: 'aw-token-shadow', style: { boxShadow: variable }, 'aria-hidden': 'true' }));
    case 'motion':
      return token.name.includes('ease')
        ? h('span', { className: 'aw-token-track is-tall' }, h('span', { className: 'aw-token-dot', style: { animationTimingFunction: variable }, 'aria-hidden': 'true' }))
        : h('span', { className: 'aw-token-track is-tall' }, h('span', { className: 'aw-token-dot', style: { animationDuration: variable }, 'aria-hidden': 'true' }));
    case 'icon':
      return token.name.includes('stroke')
        ? h('span', { className: 'aw-token-specimen' }, `线宽 ${token.light ?? '—'}`)
        : h('span', { className: 'aw-token-track' }, h('span', { className: 'aw-token-icon', style: { width: variable, height: variable }, 'aria-hidden': 'true' }));
    case 'effect':
      return h('span', { className: 'aw-token-track is-tall' }, h('span', { className: 'aw-token-effect', style: { filter: `blur(${variable})` }, 'aria-hidden': 'true' }));
    case 'underline':
      return h('span', { className: 'aw-token-specimen aw-token-underline', style: { textUnderlineOffset: variable } }, '下划线文字');
    default:
      return h('span', { className: 'aw-token-specimen' }, token.light ?? '—');
  }
}

function tokenCard(token: SpecimenToken): React.ReactElement {
  const tip = `${token.name} · 浅色 ${token.light ?? '—'} · 深色 ${token.dark ?? '—'}`;
  return h('article', { className: 'aw-token-card' },
    h('div', { className: 'aw-token-stage' }, specimen(token)),
    h('div', { className: 'aw-token-meta' }, h('strong', null, token.label)),
    h('button', {
      type: 'button', className: 'aw-info-btn aw-tip', 'aria-label': `查看${token.label}的技术参数`, 'data-tip': tip,
    }, 'i'));
}

function tabRow(kind: string, items: ReadonlyArray<{ id: string; label: string; count?: number }>, ariaLabel: string, secondary = false): React.ReactElement {
  return h(ReactTabs, { tabsKey: kind, items, value: items[0]?.id ?? '', ariaLabel, level: secondary ? 'secondary' : 'primary' });
}

function specimensBlock(facts: AssetFacts): React.ReactNode {
  if (!('specimens' in facts)) return null;
  const specimens = facts.specimens;
  const prompt = specimens.prompt
    ? h('div', { className: 'aw-theme-prompt' },
      h('span', { className: 'kw-muted' }, '对 AI 说'),
      h('button', { type: 'button', className: 'aw-prompt-chip', 'data-copy-prompt': specimens.prompt, title: '点击复制' }, specimens.prompt))
    : null;
  if (!specimens.tabs) {
    const groups = specimens.groups.map((group) => h('div', { key: group.id, className: 'aw-specimen-group' },
      h('h4', { className: 'kw-section-title' }, group.label, ' ', h('span', { className: 'kw-muted' }, group.tokens.length)),
      group.note ? h('p', { className: 'kw-muted aw-group-note' }, group.note) : null,
      h('div', { className: 'aw-token-grid' }, group.tokens.map((token, index) => h(React.Fragment, { key: index }, tokenCard(token))))));
    return section('外观标本', '', h(React.Fragment, null,
      prompt,
      groups.length > 0 ? groups : h('p', { className: 'kw-muted' }, '该资产暂无可解析的外观声明。')));
  }
  const typeRow = tabRow('theme-type', specimens.groups.map((group) => ({ id: group.id, label: group.label, count: group.tokens.length })), '变量类型');
  const panels = specimens.groups.map((group, index) => {
    const sub = group.subgroups && group.subgroups.length > 0;
    const body = sub
      ? h('div', { className: 'aw-color-panel' },
          h('div', { className: 'aw-color-head' }, h('span', { className: 'kw-muted' }, group.note ?? specimens.intro ?? '')),
          tabRow('color-family', group.subgroups!.map((item) => ({ id: item.id, label: item.label, count: item.tokens.length })), '颜色分类', true),
          group.subgroups!.map((item, subIndex) => h('div', {
            key: item.id, className: 'aw-token-grid', role: 'tabpanel', id: `color-family-panel-${item.id}`,
            'aria-labelledby': `color-family-tab-${item.id}`, 'data-kw-tabs-panel': 'color-family',
            'data-kw-tabs-value': item.id, hidden: subIndex !== 0,
          }, item.tokens.map((token, tokenIndex) => h(React.Fragment, { key: tokenIndex }, tokenCard(token))))))
      : h(React.Fragment, null,
          group.note ? h('p', { className: 'kw-muted aw-group-note' }, group.note) : null,
          h('div', { className: 'aw-token-grid' }, group.tokens.map((token, tokenIndex) => h(React.Fragment, { key: tokenIndex }, tokenCard(token)))));
    return h('div', {
      key: group.id, className: 'aw-theme-panel', role: 'tabpanel', id: `theme-type-panel-${group.id}`,
      'aria-labelledby': `theme-type-tab-${group.id}`, 'data-kw-tabs-panel': 'theme-type',
      'data-kw-tabs-value': group.id, hidden: index !== 0,
    }, body);
  });
  return h('section', { className: 'aw-block aw-theme-page' },
    prompt,
    typeRow,
    panels.length > 0 ? panels : h('p', { className: 'kw-muted' }, '该资产暂无可解析的外观声明。'));
}

/* ---------------- 区块：来源与契约 ---------------- */

function provenanceBlock(facts: AssetFacts): React.ReactNode {
  const provenance = facts.provenance;
  if (!provenance) return null;
  const rows = provenance.rows.map((row, index) => h(React.Fragment, { key: index },
    h('dt', null, row.label),
    h('dd', null, factCellNode(row.value))));
  const source = provenance.source
    ? h('p', { className: 'kw-muted' }, '直接投影自 ', h('code', null, provenance.source), '；平台声明变化后本页自动同步，页面不维护手写副本。')
    : null;
  const note = provenance.note ? h('p', { className: 'kw-muted' }, provenance.note) : null;
  return h('details', { className: 'aw-tech-details' },
    h('summary', null, '技术信息（专业查看）'),
    note,
    source,
    rows.length > 0 ? h('dl', { className: 'kw-dl' }, rows) : null);
}

/* ---------------- 区块：缺口 ---------------- */

function gapsBlock(facts: AssetFacts): React.ReactNode {
  if (facts.gaps.length === 0) return null;
  return section('还没声明清楚的部分', '', h('ul', { className: 'aw-gaps' },
    facts.gaps.map((gap, index) => h('li', { key: index }, gap))));
}

const BLOCK_RENDERERS: Readonly<Record<BlockId, (facts: AssetFacts) => React.ReactNode>> = Object.freeze({
  identity: identityBlock,
  distribution: distributionBlock,
  placements: placementsBlock,
  chains: chainsBlock,
  usage: usageBlock,
  chips: chipsBlock,
  preview: previewBlock,
  table: tableBlock,
  dependencies: dependenciesBlock,
  specimens: specimensBlock,
  provenance: provenanceBlock,
  gaps: gapsBlock,
});

/** 按资产的视图配置装配区块；未知区块直接跳过，不让一条配置错误拖垮整页。 */
export function renderAssetView(facts: AssetFacts, options: { blocks?: readonly BlockId[]; variant?: string } = {}): React.ReactElement {
  const blocks = options.blocks ?? ASSET_VIEWS[facts.kind] ?? [];
  const body = blocks.map((id, index) => {
    const node = BLOCK_RENDERERS[id]?.(facts);
    return node === null || node === undefined ? null : h(React.Fragment, { key: id }, node);
  });
  const variant = options.variant ? ` aw-detail--${options.variant}` : '';
  return h('section', {
    className: `kw-stack asset-workbench aw-detail${variant}`,
    'data-aw-root': '', 'aria-labelledby': 'showcase-title', 'data-aw-view': facts.kind,
  }, body);
}

/** 区块清单，供检查核对"没有死区块、没有未登记区块"。 */
export const BLOCK_IDS: readonly BlockId[] = Object.freeze(Object.keys(BLOCK_RENDERERS) as BlockId[]);
