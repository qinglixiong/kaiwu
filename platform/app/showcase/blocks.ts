/**
 * 资产详情区块：把"事实槽"装配成页面。
 *
 * 分工：facts.ts 负责从平台声明算出事实（唯一知道声明字段名的地方），本文件只把事实渲染成区块。
 * 区块只接收 AssetFacts，不读文件、不认声明字段名；新增一个声明字段时，改 facts 的一处映射即可，
 * 页面与区块不需要跟着改。每类资产在 ASSET_VIEWS 里登记启用哪些区块与顺序，不写自己的页面代码。
 */
import { badge, esc } from '../html.ts';
import { renderTabs } from '../../frontend/components/tabs/src/tabs.ts';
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

/** 验证证据：双端真实截图 + 这次验证怎么做的、什么时候做的 + 断言清单。 */
export interface EvidenceFact {
  heading: string;
  intro?: string | undefined;
  shots: Array<{ label: string; src: string; width?: number | undefined; height?: number | undefined; caption?: string | undefined }>;
  facts: Array<{ label: string; value: string }>;
  checks?: string[] | undefined;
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
  evidence?: EvidenceFact | undefined;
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

export type BlockId = 'identity' | 'distribution' | 'placements' | 'chains' | 'usage' | 'chips' | 'table' | 'dependencies' | 'specimens' | 'evidence' | 'provenance' | 'gaps';

/** 每类资产只登记区块清单与顺序；页面模板不写在模块里。 */
export const ASSET_VIEWS: Readonly<Record<AssetKind, readonly BlockId[]>> = Object.freeze({
  'slot-card': ['identity', 'distribution'],
  slot: ['identity', 'distribution', 'placements', 'chains', 'usage', 'provenance', 'gaps'],
  shell: ['identity', 'placements', 'table', 'usage', 'provenance', 'gaps'],
  component: ['identity', 'chips', 'evidence', 'dependencies', 'provenance', 'gaps'],
  theme: ['identity', 'specimens', 'table', 'provenance', 'gaps'],
  contract: ['identity', 'chips', 'usage', 'dependencies', 'provenance', 'gaps'],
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
  if (!('distribution' in facts)) return '';
  const distribution = facts.distribution;
  if (distribution.total === 0) return '';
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

function sketch(placement: PlacementFact, step: PlacementStep): string {
  const regions = step.regions.filter((region) => region.present);
  const columns = regions.filter((region) => region.layer === 'inline' && region.axis === 'column');
  const rows = regions.filter((region) => region.layer === 'inline' && region.axis !== 'column');
  const floating = regions.filter((region) => region.layer === 'floating');
  const chips = (region: SketchRegion): string => (region.occupants.length === 0
    ? ''
    : `<span class="aw-sketch-slots">${region.occupants.map((occupant) => `<span class="aw-sketch-chip${occupant.focus ? ' is-focus' : ''}">${esc(occupant.label)}</span>`).join('')}</span>`);
  const box = (region: SketchRegion): string => {
    const hit = region.id === step.regionId;
    return `<span class="aw-sketch-region is-${esc(region.role)}${hit ? ' is-hit' : ''}" data-region="${esc(region.id)}"><span class="aw-sketch-name">${esc(region.label)}</span>${chips(region)}</span>`;
  };
  const floatBox = (region: SketchRegion): string => {
    const hit = region.id === step.regionId;
    return `<span class="aw-sketch-float is-${esc(region.role)} is-${esc(region.edge)}${hit ? ' is-hit' : ''}" data-region="${esc(region.id)}"><span class="aw-sketch-name">${esc(region.label)}</span>${chips(region)}</span>`;
  };
  return `<figure class="aw-sketch" data-sketch="${esc(placement.carrierId)}">
    <div class="aw-sketches${columns.length > 0 ? ' has-column' : ''}">
      ${columns.length > 0 ? `<div class="aw-sketch-column">${columns.map(box).join('')}</div>` : ''}
      <div class="aw-sketch-flow">${rows.map(box).join('')}</div>
      ${floating.map(floatBox).join('')}
    </div>
    <figcaption class="aw-sketch-cap">${esc(step.caption ?? step.breakpointLabel)}</figcaption>
  </figure>`;
}

function placementsBlock(facts: AssetFacts): string {
  const placements = 'placements' in facts ? facts.placements : [];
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
  const chains = 'chains' in facts ? facts.chains : [];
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
  if (!('usage' in facts)) return '';
  const usage = facts.usage;
  const items = usage.items.map((item) => `<li><strong>${esc(item.label)}</strong>${item.note ? `<span class="kw-muted"> ${esc(item.note)}</span>` : ''}</li>`).join('');
  const empty = usage.items.length === 0 ? `<p class="kw-muted">${esc(usage.emptyNote ?? '当前没有声明使用方。')}</p>` : '';
  return section(usage.heading, '', `<ul class="aw-usage">${items}</ul>${empty}`);
}

/* ---------------- 区块：状态 ---------------- */

function chipsBlock(facts: AssetFacts): string {
  if (!('chips' in facts)) return '';
  const chips = facts.chips;
  const items = chips.items.length === 0
    ? `<span class="kw-muted">${esc(chips.emptyNote ?? '未声明')}</span>`
    : chips.items.map((chip) => badge(chip.declared === false ? `${chip.label} · 不适用` : chip.label)).join(' ');
  return section(chips.heading, '', `<p class="aw-chips">${items}</p>`);
}

/* ---------------- 区块：验证证据 ---------------- */

function evidenceBlock(facts: AssetFacts): string {
  if (!('evidence' in facts) || facts.evidence === undefined) return '';
  const evidence = facts.evidence;
  const shots = evidence.shots.map((shot) => `<figure class="aw-shot">
    <a class="aw-shot-open" href="${esc(shot.src)}" target="_blank" rel="noopener" title="在新窗口打开原图">
      <img src="${esc(shot.src)}" alt="${esc(`${shot.label}真实截图`)}"${shot.width && shot.height ? ` width="${shot.width}" height="${shot.height}"` : ''} loading="lazy" decoding="async">
    </a>
    <figcaption class="aw-shot-cap"><span>${esc(shot.label)}</span><span class="kw-muted">点开看原图</span></figcaption>
  </figure>`).join('');
  const factsList = evidence.facts.length > 0
    ? `<dl class="aw-fact-list">${evidence.facts.map((item) => `<div><dt>${esc(item.label)}</dt><dd>${esc(item.value)}</dd></div>`).join('')}</dl>`
    : '';
  const checks = evidence.checks && evidence.checks.length > 0
    ? `<ul class="aw-evidence-checks">${evidence.checks.map((check) => `<li>${esc(check)}</li>`).join('')}</ul>`
    : '';
  const intro = evidence.intro ? `<p class="kw-muted">${esc(evidence.intro)}</p>` : '';
  return section(evidence.heading, '', `${intro}<div class="aw-shots">${shots}</div>${factsList}${checks}`);
}

function tableBlock(facts: AssetFacts): string {
  if (!('table' in facts)) return '';
  const table = facts.table;
  const head = [`<th>${esc(table.labelHeader ?? '项目')}</th>`, ...table.columns.map((column) => `<th>${esc(column)}</th>`)].join('');
  const rows = table.rows.map((row) => `<tr><td><strong>${esc(row.label)}</strong></td>${row.cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('');
  const body = rows || `<tr><td colspan="${table.columns.length + 1}" class="kw-muted">${esc(table.emptyNote ?? '未声明')}</td></tr>`;
  const markup = `<div class="aw-table-wrap"><table class="kw-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  if (table.details) return `<section class="aw-block"><details class="aw-tech-details"><summary>${esc(table.heading)}</summary>${markup}</details></section>`;
  return section(table.heading, '', markup);
}

/* ---------------- 区块：依赖 ---------------- */

function dependenciesBlock(facts: AssetFacts): string {
  if (!('dependencies' in facts)) return '';
  const dependencies = facts.dependencies;
  if (dependencies.groups.length === 0) return '';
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
  return renderTabs({ key: kind, items, value: items[0]?.id ?? '', ariaLabel, level: secondary ? 'secondary' : 'primary' });
}

function specimensBlock(facts: AssetFacts): string {
  if (!('specimens' in facts)) return '';
  const specimens = facts.specimens;
  const prompt = specimens.prompt
    ? `<div class="aw-theme-prompt"><span class="kw-muted">对 AI 说</span><button type="button" class="aw-prompt-chip" data-copy-prompt="${esc(specimens.prompt)}" title="点击复制">${esc(specimens.prompt)}</button></div>`
    : '';
  if (!specimens.tabs) {
    const groups = specimens.groups.map((group) => `<div class="aw-specimen-group"><h4 class="kw-section-title">${esc(group.label)} <span class="kw-muted">${group.tokens.length}</span></h4>
      ${group.note ? `<p class="kw-muted aw-group-note">${esc(group.note)}</p>` : ''}
      <div class="aw-token-grid">${group.tokens.map((token) => tokenCard(token)).join('')}</div></div>`).join('');
    return section('外观标本', '', `${prompt}${groups || '<p class="kw-muted">该资产暂无可解析的外观声明。</p>'}`);
  }
  const typeRow = tabRow('theme-type', specimens.groups.map((group) => ({ id: group.id, label: group.label, count: group.tokens.length })), '变量类型');
  const panels = specimens.groups.map((group, index) => {
    const sub = group.subgroups && group.subgroups.length > 0;
    const body = sub
      ? `<div class="aw-color-panel">
        <div class="aw-color-head"><span class="kw-muted">${esc(group.note ?? specimens.intro ?? '')}</span></div>
        ${tabRow('color-family', group.subgroups!.map((item) => ({ id: item.id, label: item.label, count: item.tokens.length })), '颜色分类', true)}
        ${group.subgroups!.map((item, subIndex) => `<div class="aw-token-grid" role="tabpanel" id="color-family-panel-${esc(item.id)}" aria-labelledby="color-family-tab-${esc(item.id)}" data-kw-tabs-panel="color-family" data-kw-tabs-value="${esc(item.id)}" ${subIndex === 0 ? '' : 'hidden'}>${item.tokens.map((token) => tokenCard(token)).join('')}</div>`).join('')}
      </div>`
      : `${group.note ? `<p class="kw-muted aw-group-note">${esc(group.note)}</p>` : ''}<div class="aw-token-grid">${group.tokens.map((token) => tokenCard(token)).join('')}</div>`;
    return `<div class="aw-theme-panel" role="tabpanel" id="theme-type-panel-${esc(group.id)}" aria-labelledby="theme-type-tab-${esc(group.id)}" data-kw-tabs-panel="theme-type" data-kw-tabs-value="${esc(group.id)}" ${index === 0 ? '' : 'hidden'}>${body}</div>`;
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
  evidence: evidenceBlock,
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
