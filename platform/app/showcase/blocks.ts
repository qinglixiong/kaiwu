/**
 * 资产详情区块：把"事实槽"装配成页面。
 *
 * 分工：facts.ts 负责从平台声明算出事实（唯一知道声明字段名的地方），本文件只把事实渲染成区块。
 * 区块只接收 AssetFacts，不读文件、不认声明字段名；新增一个声明字段时，改 facts 的一处映射即可，
 * 页面与区块不需要跟着改。每类资产在 ASSET_VIEWS 里登记启用哪些区块与顺序，不写自己的页面代码。
 */
import { badge, esc } from '../html.ts';
import { phrase, stateTone } from './glossary.ts';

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

export interface SketchRegion { id: string; label: string; role: string }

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
}

export interface PlacementFact {
  carrierId: string;
  carrierTitle: string;
  state: string;
  stateLabel: string;
  regions: SketchRegion[];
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

export interface StateTableFact {
  heading: string;
  /** 首列（行名）的标题，默认"项目"。 */
  labelHeader?: string | undefined;
  columns: string[];
  rows: Array<{ label: string; cells: string[] }>;
  emptyNote?: string;
  /** 长表收进折叠区，默认只露出人话结论。 */
  details?: boolean | undefined;
}

export interface DependencyFact { groups: Array<{ label: string; items: string[] }>; details?: boolean | undefined; heading?: string | undefined }

export interface ProvenanceFact {
  note?: string | undefined;
  rows: Array<{ label: string; value: string }>;
  source?: string | undefined;
}

export interface SpecimenToken { name: string; label: string; group: string; light?: string; dark?: string }
export interface SpecimenGroup { id: string; label: string; tokens: SpecimenToken[]; subgroups?: Array<{ id: string; label: string; tokens: SpecimenToken[] }> }

export interface AssetFacts {
  kind: AssetKind;
  id: string;
  identity: FactIdentity;
  distribution?: DistributionFact | undefined;
  placements?: PlacementFact[] | undefined;
  usage?: UsageFact | undefined;
  chains?: ChainFact[] | undefined;
  chips?: { heading: string; items: StatusChip[]; emptyNote?: string | undefined } | undefined;
  table?: StateTableFact | undefined;
  dependencies?: DependencyFact | undefined;
  specimens?: { groups: SpecimenGroup[]; modes: string[]; intro?: string | undefined; prompt?: string | undefined; tabs?: boolean | undefined } | undefined;
  provenance?: ProvenanceFact | undefined;
  gaps: string[];
}

export type BlockId = 'identity' | 'distribution' | 'placements' | 'chains' | 'usage' | 'chips' | 'table' | 'dependencies' | 'specimens' | 'provenance' | 'gaps';

/** 每类资产只登记区块清单与顺序；页面模板不写在模块里。 */
export const ASSET_VIEWS: Readonly<Record<AssetKind, readonly BlockId[]>> = Object.freeze({
  'slot-card': ['identity', 'distribution'],
  slot: ['identity', 'distribution', 'placements', 'chains', 'usage', 'provenance', 'gaps'],
  shell: ['identity', 'placements', 'table', 'usage', 'provenance', 'gaps'],
  component: ['identity', 'chips', 'dependencies', 'provenance', 'gaps'],
  theme: ['identity', 'specimens', 'table', 'provenance', 'gaps'],
  contract: ['identity', 'dependencies', 'provenance', 'gaps'],
});

const STATE_BADGE_TONE: Readonly<Record<string, 'ok' | 'warn' | 'danger' | 'neutral'>> = Object.freeze({
  positive: 'ok', caution: 'warn', muted: 'neutral',
});

function stateBadge(state: string): string {
  return badge(phrase('state', state), STATE_BADGE_TONE[stateTone(state)] ?? 'neutral');
}

function section(heading: string, note: string, body: string): string {
  const noteHtml = note ? `<span class="kw-muted">${esc(note)}</span>` : '';
  return `<section class="aw-block"><div class="aw-block-head"><h3 class="kw-section-title">${esc(heading)}</h3>${noteHtml}</div>${body}</section>`;
}

/* ---------------- 区块：身份 ---------------- */

function identityBlock(facts: AssetFacts): string {
  const { identity } = facts;
  const mark = identity.markSvg ? `<span class="aw-brand-mark" aria-hidden="true">${identity.markSvg}</span>` : '';
  const badges = identity.badges.map((item) => item.tone === 'brand'
    ? `<span class="aw-brand-pill">${esc(item.label)}</span>`
    : badge(item.label, item.tone === 'muted' ? 'neutral' : 'neutral')).join('');
  const eyebrow = identity.eyebrow ? `<span class="aw-eyebrow">${esc(identity.eyebrow)}</span>` : '';
  return `<section class="aw-block aw-block--identity">
    <div class="aw-brand-hero">
      ${mark}
      <div class="aw-brand-id">
        ${eyebrow}
        <h2 class="aw-hero-title" id="showcase-title">${identity.href ? `<a class="aw-title-link" href="${esc(identity.href)}">${esc(identity.title)}</a>` : esc(identity.title)}</h2>
        ${identity.oneLine ? `<p class="kw-muted">${esc(identity.oneLine)}</p>` : ''}
      </div>
      ${badges}
      ${identity.identifier && identity.href ? `<code class="aw-card-ident">${esc(identity.identifier)}</code>` : ''}
    </div>
  </section>`;
}

/* ---------------- 区块：存在性分布 ---------------- */

function distributionBlock(facts: AssetFacts): string {
  const distribution = facts.distribution;
  if (!distribution || distribution.total === 0) return '';
  const bars = distribution.slices.filter((slice) => slice.count > 0).map((slice) => {
    const width = Math.round((slice.count / distribution.total) * 100);
    const tip = `${slice.label}：${slice.carriers.join('、') || '—'}${slice.carrierIds.length > 0 ? `（${slice.carrierIds.join('、')}）` : ''}`;
    return `<span class="aw-dist-seg is-${esc(slice.state)}" style="flex:${width}" title="${esc(tip)}"><span class="aw-sr">${esc(tip)}</span></span>`;
  }).join('');
  const legend = distribution.slices.map((slice) => `<span class="aw-dist-key"><i class="aw-dist-dot is-${esc(slice.state)}" aria-hidden="true"></i>${esc(slice.label)} ${slice.count}</span>`).join('');
  const body = `<p class="aw-dist-sentence">${esc(distribution.sentence)}</p>
    <div class="aw-dist-bar" role="img" aria-label="${esc(distribution.sentence)}">${bars}</div>
    <div class="aw-dist-legend">${legend}</div>`;
  return facts.kind === 'slot-card' ? `<section class="aw-block">${body}</section>` : section('在各套外壳里的分布', '', body);
}

/* ---------------- 区块：位置证据（区域骨架 + 并排对比） ---------------- */

const ROLE_FLEX: Readonly<Record<string, number>> = Object.freeze({ side: 1, header: 0, tabs: 0, content: 2, footer: 0, overlay: 1, drawer: 1, custom: 1 });

function sketch(placement: PlacementFact, step: PlacementStep): string {
  const ordered = [...placement.regions];
  const side = ordered.filter((region) => region.role === 'side');
  const center = ordered.filter((region) => ['header', 'tabs', 'content', 'footer'].includes(region.role));
  const aside = ordered.filter((region) => !['side', 'header', 'tabs', 'content', 'footer'].includes(region.role));
  const box = (region: SketchRegion, extraClass = ''): string => {
    const hit = region.id === step.regionId;
    return `<span class="aw-sketch-region is-${esc(region.role)}${hit ? ' is-hit' : ''}${extraClass}" data-region="${esc(region.id)}">${esc(region.label)}${hit ? '<em class="aw-sketch-hit">这里</em>' : ''}</span>`;
  };
  const centerHtml = center.map((region) => box(region)).join('');
  return `<figure class="aw-sketch" data-sketch="${esc(placement.carrierId)}">
    <div class="aw-sketches">
      ${side.map((region) => box(region)).join('')}
      <div class="aw-sketch-center">${centerHtml}</div>
      ${aside.map((region) => box(region)).join('')}
    </div>
    <figcaption class="aw-sketch-cap">${esc(step.caption ?? step.breakpointLabel)}</figcaption>
  </figure>`;
}

function placementsBlock(facts: AssetFacts): string {
  const placements = facts.placements ?? [];
  if (placements.length === 0) return '';
  const columns = placements.map((placement) => {
    const sketches = placement.steps.map((step) => sketch(placement, step)).join('');
    const note = placement.note ? `<p class="kw-muted">${esc(placement.note)}</p>` : '';
    return `<article class="aw-compare-col">
      <header class="aw-compare-head"><strong>${esc(placement.carrierTitle)}</strong>${stateBadge(placement.state)}</header>
      ${sketches || '<p class="kw-muted">这套外壳没有声明落点。</p>'}
      ${note}
    </article>`;
  }).join('');
  return section(facts.kind === 'shell' ? '区域与槽位落点' : '在界面中的位置', '按各套外壳的现行声明自动生成', `<div class="aw-compare">${columns}</div>`);
}

/* ---------------- 区块：降级链 ---------------- */

function chainsBlock(facts: AssetFacts): string {
  const chains = facts.chains ?? [];
  if (chains.length === 0) return '';
  const items = chains.map((chain) => `<li class="aw-chain">
    <span class="aw-chain-node">${esc(chain.from)}</span>
    <span class="aw-chain-arrow" aria-hidden="true">→</span>
    <span class="aw-chain-node is-target">${esc(chain.to)}</span>
    <span class="aw-chain-mode">${esc(chain.modeLabel)}</span>
    <span class="kw-muted">${esc(chain.humanLine)}</span>
  </li>`).join('');
  return section('没有它的时候落到哪里', '', `<ul class="aw-chain-list">${items}</ul>`);
}

/* ---------------- 区块：使用方 ---------------- */

function usageBlock(facts: AssetFacts): string {
  const usage = facts.usage;
  if (!usage) return '';
  const items = usage.items.map((item) => `<li><strong>${esc(item.label)}</strong>${item.note ? `<span class="kw-muted"> ${esc(item.note)}</span>` : ''}</li>`).join('');
  const empty = usage.items.length === 0 ? `<p class="kw-muted">${esc(usage.emptyNote ?? '当前没有声明使用方。')}</p>` : '';
  return section(usage.heading, '', `<ul class="aw-usage">${items}</ul>${empty}`);
}

/* ---------------- 区块：状态 ---------------- */

function chipsBlock(facts: AssetFacts): string {
  const chips = facts.chips;
  if (!chips) return '';
  const items = chips.items.length === 0
    ? `<span class="kw-muted">${esc(chips.emptyNote ?? '未声明')}</span>`
    : chips.items.map((chip) => badge(chip.declared === false ? `${chip.label} · 不适用` : chip.label)).join(' ');
  return section(chips.heading, '', `<p class="aw-chips">${items}</p>`);
}

function tableBlock(facts: AssetFacts): string {
  const table = facts.table;
  if (!table) return '';
  const head = [`<th>${esc(table.labelHeader ?? '项目')}</th>`, ...table.columns.map((column) => `<th>${esc(column)}</th>`)].join('');
  const rows = table.rows.map((row) => `<tr><td><strong>${esc(row.label)}</strong></td>${row.cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('');
  const body = rows || `<tr><td colspan="${table.columns.length + 1}" class="kw-muted">${esc(table.emptyNote ?? '未声明')}</td></tr>`;
  const markup = `<div class="aw-table-wrap"><table class="kw-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  if (table.details) return `<section class="aw-block"><details class="aw-tech-details"><summary>${esc(table.heading)}</summary>${markup}</details></section>`;
  return section(table.heading, '', markup);
}

/* ---------------- 区块：依赖 ---------------- */

function dependenciesBlock(facts: AssetFacts): string {
  const dependencies = facts.dependencies;
  if (!dependencies || dependencies.groups.length === 0) return '';
  const groups = dependencies.groups.map((group) => `<div class="aw-dep-group"><h4 class="kw-section-title">${esc(group.label)}</h4>
    <p class="aw-dep-items">${group.items.length > 0 ? group.items.map((item) => `<code>${esc(item)}</code>`).join(' ') : '<span class="kw-muted">未声明</span>'}</p></div>`).join('');
  const heading = dependencies.heading ?? '依赖';
  if (dependencies.details) return `<section class="aw-block"><details class="aw-tech-details"><summary>${esc(heading)}（专业查看）</summary>${groups}</details></section>`;
  return section(heading, '', groups);
}

/* ---------------- 区块：外观标本（主题、字体、色阶等） ---------------- */

function specimen(token: SpecimenToken): string {
  const variable = `var(${token.name})`;
  switch (token.group) {
    case 'color':
      return `<span class="aw-token-color" style="background:${token.light && token.dark ? `linear-gradient(90deg, ${esc(token.light)} 50%, ${esc(token.dark)} 50%)` : variable}" aria-hidden="true"></span>`;
    case 'font-family':
      return `<span class="aw-token-specimen aw-token-font-family" style="font-family:${variable}">开物 Aa</span>`;
    case 'font':
      return `<span class="aw-token-specimen" style="font-size:${variable};line-height:1">Aa</span>`;
    case 'leading':
      return `<span class="aw-token-specimen aw-token-leading" style="line-height:${variable}">文字行高<br>样例对照</span>`;
    case 'weight':
      return `<span class="aw-token-specimen" style="font-weight:${variable}">文字粗细</span>`;
    case 'space':
      return `<span class="aw-token-track"><span class="aw-token-bar" style="width:${variable}" aria-hidden="true"></span></span>`;
    case 'size':
      return `<span class="aw-token-track"><span class="aw-token-box" style="height:${variable}" aria-hidden="true"></span></span>`;
    case 'radius':
      return `<span class="aw-token-specimen aw-token-radius" style="border-radius:${variable}" aria-hidden="true"></span>`;
    case 'border':
      return `<span class="aw-token-track"><span class="aw-token-border" style="border-top-width:${variable}" aria-hidden="true"></span></span>`;
    case 'shadow':
      return `<span class="aw-token-track is-tall"><span class="aw-token-shadow" style="box-shadow:${variable}" aria-hidden="true"></span></span>`;
    case 'motion':
      return token.name.includes('ease')
        ? `<span class="aw-token-track is-tall"><span class="aw-token-dot" style="animation-timing-function:${variable}" aria-hidden="true"></span></span>`
        : `<span class="aw-token-track is-tall"><span class="aw-token-dot" style="animation-duration:${variable}" aria-hidden="true"></span></span>`;
    case 'icon':
      return token.name.includes('stroke')
        ? `<span class="aw-token-specimen">线宽 ${esc(token.light ?? '—')}</span>`
        : `<span class="aw-token-track"><span class="aw-token-icon" style="width:${variable};height:${variable}" aria-hidden="true"></span></span>`;
    case 'effect':
      return `<span class="aw-token-track is-tall"><span class="aw-token-effect" style="filter:blur(${variable})" aria-hidden="true"></span></span>`;
    case 'underline':
      return `<span class="aw-token-specimen aw-token-underline" style="text-underline-offset:${variable}">下划线文字</span>`;
    default:
      return `<span class="aw-token-specimen">${esc(token.light ?? '—')}</span>`;
  }
}

function tokenCard(token: SpecimenToken): string {
  const tip = `${token.name} · 浅色 ${token.light ?? '—'} · 深色 ${token.dark ?? '—'}`;
  return `<article class="aw-token-card">
    <div class="aw-token-stage">${specimen(token)}</div>
    <div class="aw-token-meta"><strong>${esc(token.label)}</strong></div>
    <button type="button" class="aw-info-btn aw-tip" aria-label="查看${esc(token.label)}的技术参数" data-tip="${esc(tip)}">i</button>
  </article>`;
}

function tabRow(kind: string, items: ReadonlyArray<{ id: string; label: string; count?: number }>, ariaLabel: string, secondary = false): string {
  const buttons = items.map((item, index) => `<button type="button" class="aw-tab" role="tab" id="${esc(kind)}-tab-${esc(item.id)}" data-tab-value="${esc(item.id)}" data-tab-label="${esc(item.label)}"${item.count === undefined ? '' : ` data-tab-count="${item.count}"`} aria-selected="${index === 0}" aria-controls="${esc(kind)}-panel-${esc(item.id)}"><span class="aw-tab-label">${esc(item.label)}</span>${item.count === undefined ? '' : `<span class="aw-tab-count">${item.count}</span>`}</button>`).join('');
  const gridIcon = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2" y="2" width="4.5" height="4.5" rx="1"/><rect x="9.5" y="2" width="4.5" height="4.5" rx="1"/><rect x="2" y="9.5" width="4.5" height="4.5" rx="1"/><rect x="9.5" y="9.5" width="4.5" height="4.5" rx="1"/></svg>';
  const prevIcon = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3.5 5.5 8 10 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const nextIcon = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return `<div class="kw-row aw-tab-row${secondary ? ' is-secondary' : ''}" data-tab-row="${esc(kind)}">
    <button type="button" class="aw-tab-expand" data-tab-expand aria-label="展开全部${esc(ariaLabel)}" aria-expanded="false" title="展开全部">${gridIcon}</button>
    <div class="aw-tab-track" role="tablist" aria-label="${esc(ariaLabel)}" data-tab-track>${buttons}</div>
    <button type="button" class="aw-tab-nav prev" data-tab-nav="-1" aria-label="向左滚动${esc(ariaLabel)}" title="向左">${prevIcon}</button>
    <button type="button" class="aw-tab-nav next" data-tab-nav="1" aria-label="向右滚动${esc(ariaLabel)}" title="向右">${nextIcon}</button>
    <div class="aw-tab-popover" data-tab-popover hidden></div>
  </div>`;
}

function specimensBlock(facts: AssetFacts): string {
  const specimens = facts.specimens;
  if (!specimens) return '';
  const prompt = specimens.prompt
    ? `<div class="aw-theme-prompt"><span class="kw-muted">对 AI 说</span><button type="button" class="aw-prompt-chip" data-copy-prompt="${esc(specimens.prompt)}" title="点击复制">${esc(specimens.prompt)}</button></div>`
    : '';
  if (!specimens.tabs) {
    const groups = specimens.groups.map((group) => `<div class="aw-specimen-group"><h4 class="kw-section-title">${esc(group.label)} <span class="kw-muted">${group.tokens.length}</span></h4>
      <div class="aw-token-grid">${group.tokens.map((token) => tokenCard(token)).join('')}</div></div>`).join('');
    return section('外观标本', '', `${prompt}${groups || '<p class="kw-muted">该资产暂无可解析的外观声明。</p>'}`);
  }
  const typeRow = tabRow('theme-type', specimens.groups.map((group) => ({ id: group.id, label: group.label, count: group.tokens.length })), '变量类型');
  const panels = specimens.groups.map((group, index) => {
    const sub = group.subgroups && group.subgroups.length > 0;
    const body = sub
      ? `<div class="aw-color-panel">
        <div class="aw-color-head"><span class="kw-muted">${esc(specimens.intro ?? '')}</span></div>
        ${tabRow('color-family', group.subgroups!.map((item) => ({ id: item.id, label: item.label, count: item.tokens.length })), '颜色分类', true)}
        ${group.subgroups!.map((item, subIndex) => `<div class="aw-token-grid" role="tabpanel" id="color-family-panel-${esc(item.id)}" aria-labelledby="color-family-tab-${esc(item.id)}" data-tab-panel="color-family" data-tab-value="${esc(item.id)}" ${subIndex === 0 ? '' : 'hidden'}>${item.tokens.map((token) => tokenCard(token)).join('')}</div>`).join('')}
      </div>`
      : `<div class="aw-token-grid">${group.tokens.map((token) => tokenCard(token)).join('')}</div>`;
    return `<div class="aw-theme-panel" role="tabpanel" id="theme-type-panel-${esc(group.id)}" aria-labelledby="theme-type-tab-${esc(group.id)}" data-tab-panel="theme-type" data-tab-value="${esc(group.id)}" ${index === 0 ? '' : 'hidden'}>${body}</div>`;
  }).join('');
  return `<section class="aw-block aw-theme-page">${prompt}${typeRow}${panels || '<p class="kw-muted">该资产暂无可解析的外观声明。</p>'}</section>`;
}

/* ---------------- 区块：来源与契约 ---------------- */

function provenanceBlock(facts: AssetFacts): string {
  const provenance = facts.provenance;
  if (!provenance) return '';
  const rows = provenance.rows.map((row) => `<tr><th>${esc(row.label)}</th><td>${row.value}</td></tr>`).join('');
  const source = provenance.source ? `<p class="kw-muted">直接投影自 <code>${esc(provenance.source)}</code>；平台声明变化后本页自动同步，页面不维护手写副本。</p>` : '';
  const note = provenance.note ? `<p class="kw-muted">${esc(provenance.note)}</p>` : '';
  return `<details class="aw-tech-details"><summary>技术信息（专业查看）</summary>${note}${source}${rows ? `<table class="kw-table"><tbody>${rows}</tbody></table>` : ''}</details>`;
}

/* ---------------- 区块：缺口 ---------------- */

function gapsBlock(facts: AssetFacts): string {
  if (facts.gaps.length === 0) return '';
  const items = facts.gaps.map((gap) => `<li>${esc(gap)}</li>`).join('');
  return section('还没声明清楚的部分', '', `<ul class="aw-gaps">${items}</ul>`);
}

const BLOCK_RENDERERS: Readonly<Record<BlockId, (facts: AssetFacts) => string>> = Object.freeze({
  identity: identityBlock,
  distribution: distributionBlock,
  placements: placementsBlock,
  chains: chainsBlock,
  usage: usageBlock,
  chips: chipsBlock,
  table: tableBlock,
  dependencies: dependenciesBlock,
  specimens: specimensBlock,
  provenance: provenanceBlock,
  gaps: gapsBlock,
});

/** 按资产的视图配置装配区块；未知区块直接跳过，不让一条配置错误拖垮整页。 */
export function renderAssetView(facts: AssetFacts, options: { blocks?: readonly BlockId[]; variant?: string } = {}): string {
  const blocks = options.blocks ?? ASSET_VIEWS[facts.kind] ?? [];
  const body = blocks
    .map((id) => BLOCK_RENDERERS[id]?.(facts) ?? '')
    .filter((html) => html !== '')
    .join('');
  const variant = options.variant ? ` aw-detail--${esc(options.variant)}` : '';
  return `<section class="kw-stack asset-workbench aw-detail${variant}" data-aw-root aria-labelledby="showcase-title" data-aw-view="${esc(facts.kind)}">${body}</section>`;
}

/** 区块清单，供检查核对"没有死区块、没有未登记区块"。 */
export const BLOCK_IDS: readonly BlockId[] = Object.freeze(Object.keys(BLOCK_RENDERERS) as BlockId[]);
