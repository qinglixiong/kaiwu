/** 资产中心声明投影：直接从平台现行契约/布局/组件/主题/契约 manifest 读取，不维护第二份手写副本。 */
import fs from 'node:fs';
import path from 'node:path';
import { SHELL_SLOT_DEFINITIONS, placementsFrom } from '../../../public/contracts/shell-slots/src/index.ts';
import { shellFormsDir } from '../../../frontend/shells/registry.ts';
import { algorithmOfLayout, partitionLayoutOf } from '../../../frontend/shells/implementations/partition/src/declaration.ts';
import { evaluateSlots } from '../../../frontend/shells/implementations/partition/src/evaluation.ts';
import { minWidthAt } from '../../../frontend/shells/implementations/partition/src/breakpoint.ts';
import { memoized, trackReadDir, trackReadText } from '../../fs-track.ts';

export interface SlotBinding { breakpoint: string; region: string; /** 呈现形态是运行时由区角色与算法宽高定夺的，声明里没有这个字段。 */ presentation?: string; order?: number; anchor?: string }
export interface SlotProjection {
  id: string; group: string; label: string; description: string; baseline: boolean;
  layouts: Array<{ layout: string; title: string; state: string; bindings: SlotBinding[]; degradedTo?: string; degradedMode?: string; resolvedBindings?: SlotBinding[] }>;
}
/** 页面需求（由模块注册派生）：哪些页面要求哪些槽位，供资产中心显示"谁在用它"。 */
export interface PageRequirementView { id: string; title: string; requires: string[] }
export interface ShellProjection {
  id: string; title: string; description: string; version: string;
  /** 形态还是实现：带 layouts/*.json 的目录产出形态条目，具体外壳目录产出实现条目。 */
  form: boolean;
  /** 这条形态由哪个外壳包实现。 */
  implementation: string;
  /** 区只报物理事实：走向（row 横带 / column 竖条）与钉在哪一边，没有「这是侧栏」这类标签。 */
  regions: Array<{ id: string; label: string; axis: string; sticky?: string; description: string }>;
  /**
   * 这套外壳挂的布局：哪几个容器出现、怎么排、多宽。外壳只给容器池，布局才是可选档。
   * `minWidth` / `slots` / `unhostable` 是求值器算出来的事实，不是声明字段——总览直接读它，
   * 和预览页、真实页面同一份结论，不在展示层另算一遍。
   */
  layouts: Array<{
    id: string; title: string; description?: string;
    minWidth?: number; slots?: number; /** 桌面档里放不了这个槽位的条数。 */ unhostable?: number;
    /** 每个断点下求值器给出的落位与形态：总览的「落点与呈现」列直接读它，不在展示层自己挑形态。 */
    evaluated?: Readonly<Record<string, readonly SlotEvaluationView[]>>;
  }>;
  /** 默认布局：没点名时用它，等价于原来「开箱即用那套」。 */
  defaultLayout?: string;
  slots: Array<{ slot: string; state: string; bindings: SlotBinding[]; degradedTo?: string; degradedMode?: string; resolvedBindings?: SlotBinding[] }>;
  navigation: { presentation?: string; maxDepth?: number | null; localNav?: { state?: string; presentation?: string; maxDepth?: number | null } };
}
export interface ComponentPreviewView {
  id: string; title: string; description?: string; ends: string[];
}
export interface ComponentProjection {
  id: string; title: string; version: string; publicSurface: string[]; interactionModel?: string; maturity?: string;
  states: Array<{ name: string; declared: boolean }>; sizes: string[]; tokens: string[]; hasSkin: boolean;
  /** 组件声明里自己写明的已知缺口；资产中心只投影声明，不引用任何一次运行留下的截图。 */
  gaps: string[];
  /** 资产自己声明的活样例视图（manifest.preview.views）；没有就表示这组件还看不了实时样例。 */
  previews: ComponentPreviewView[];
}
export interface ThemeToken {
  name: string; group: string; label: string; light?: string; dark?: string;
}
export interface ThemeSubgroup { id: string; label: string; tokens: ThemeToken[] }
export interface ThemeGroup { id: string; label: string; tokens: ThemeToken[]; subgroups?: ThemeSubgroup[] }
export interface ThemeProjection {
  id: string; title: string; version: string; kind: string; selector: string;
  /** 主题自带的明暗模式；id 是 data-theme 属性值，label 是界面显示名。 */
  modes: Array<{ id: string; label: string; mode: 'light' | 'dark' }>;
  tokens: ThemeToken[]; groups: ThemeGroup[];
}
export interface ContractProjection {
  id: string; version: string; kind: string; publicSurface: string[];
  /** 契约标识（形如 kaiwu.shell-slots/2），从公开面里读到的协议名。 */
  schemaId?: string;
  dependencies: string[];
  /** 其它资产在 manifest 里声明的依赖里出现本契约的清单。 */
  dependents: Array<{ id: string; kind: string }>;
}
export interface BrandProjection {
  id: string; name: string; internationalName: string; fullName: string; markIconId: string; markDescription?: string; markSvg?: string;
  homeRoute?: string; railTitle?: string; projectSwitcherLabel?: string;
  source: string;
}
export interface AssetProjection {
  brand: BrandProjection; slots: SlotProjection[]; shells: ShellProjection[]; components: ComponentProjection[]; themes: ThemeProjection[]; contracts: ContractProjection[];
  /** 模块注册派生出的页面需求，用于反向显示槽位使用方与切壳缺位。 */
  pageRequirements: PageRequirementView[];
}

interface JsonRecord { [key: string]: unknown }
function isRecord(value: unknown): value is JsonRecord { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function readJson(file: string): JsonRecord | undefined {
  try { const raw = JSON.parse(trackReadText(file)); return isRecord(raw) ? raw : undefined; } catch { return undefined; }
}
function readDir(dir: string): fs.Dirent[] {
  try { return trackReadDir(dir); } catch { return []; }
}
function trackIsDirectory(target: string): boolean {
  try { return fs.statSync(target).isDirectory(); } catch { return false; }
}
function str(value: unknown, fallback = ''): string { return typeof value === 'string' ? value : fallback; }
function bool(value: unknown): boolean { return value === true; }
function bindingsOf(raw: unknown): SlotBinding[] {
  if (!isRecord(raw)) return [];
  return Object.entries(raw).flatMap(([breakpoint, value]) => {
    if (!isRecord(value) || typeof value.region !== 'string') return [];
    return [{
      breakpoint, region: value.region,
      ...(typeof value.presentation === 'string' ? { presentation: value.presentation } : {}),
      ...(typeof value.order === 'number' ? { order: value.order } : {}),
      ...(typeof value.anchor === 'string' ? { anchor: value.anchor } : {}),
    }];
  });
}
function cssProps(block: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) map.set(match[1]!, match[2]!.replace(/\s+/g, ' ').trim());
  return map;
}
function selectorBlock(css: string, selector: string): string {
  const start = css.indexOf(selector);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') { depth -= 1; if (depth === 0) return css.slice(open + 1, i); }
  }
  return '';
}


function projectShell(
  decl: JsonRecord, id: string, title: string, description: string, version: string,
  implementation: string, form: boolean, nav: JsonRecord | undefined,
  layouts: Array<{ id: string; title: string; description?: string }> = [],
  defaultLayout?: string,
): ShellProjection {
  const regions = Array.isArray(decl.regions) ? decl.regions.filter(isRecord).map((region) => ({
    id: str(region.id), label: str(region.label, str(region.id)), axis: str(region.axis),
    ...(typeof region.sticky === 'string' ? { sticky: region.sticky } : {}), description: str(region.description),
  })) : [];
  const slotsRaw = isRecord(decl.slots) ? decl.slots : {};
  const slots: ShellProjection['slots'] = Object.entries(slotsRaw).map(([slot, value]) => {
    const record = isRecord(value) ? value : {};
    const degradation = isRecord(record.degradation) ? record.degradation : undefined;
    return {
      slot, state: str(record.state, 'unsupported'), bindings: bindingsOf(record.binding),
      ...(degradation && typeof degradation.target === 'string' ? { degradedTo: degradation.target } : {}),
      ...(degradation && typeof degradation.mode === 'string' ? { degradedMode: degradation.mode } : {}),
    };
  });
  const slotsWithResolved = slots.map((slot) => {
    if (!slot.degradedTo) return slot;
    const target = slots.find((item) => item.slot === slot.degradedTo);
    return target ? { ...slot, resolvedBindings: target.resolvedBindings ?? target.bindings } : slot;
  });
  const primary = nav && isRecord(nav.primaryNav) ? nav.primaryNav : undefined;
  const local = primary && isRecord(primary.localNav) ? primary.localNav : undefined;
  // 变体声明不自带 navigation.json，主导航形态从它自己的槽位绑定里读，避免另写一份口径。
  const presentation = primary && typeof primary.presentation === 'string'
    ? primary.presentation
    : slots.find((slot) => slot.slot === 'primary-nav')?.bindings[0]?.presentation;
  return {
    id, title, description, version, form, implementation, regions, slots: slotsWithResolved,
    layouts,
    ...(defaultLayout === undefined || defaultLayout === '' ? {} : { defaultLayout }),
    navigation: {
      ...(presentation === undefined ? {} : { presentation }),
      ...(primary && (primary.maxDepth === null || typeof primary.maxDepth === 'number') ? { maxDepth: primary.maxDepth as number | null } : {}),
      ...(local ? { localNav: { ...(typeof local.state === 'string' ? { state: local.state } : {}), ...(typeof local.presentation === 'string' ? { presentation: local.presentation } : {}), ...(local.maxDepth === null || typeof local.maxDepth === 'number' ? { maxDepth: local.maxDepth as number | null } : {}) } } : {}),
    },
  };
}

/** 一条求值结论的展示面：只带界面要显示的字段，排除原因只报个数，不在 data 里塞整棵轨迹。 */
export interface SlotEvaluationView {
  readonly slot: string;
  readonly region: string;
  /** 不可承载时为空：界面据此说「这里放不了」，不拿最接近的声明冒充选中。 */
  readonly presentation?: string;
  /** 这里放不了这个槽位：没有可挂载的形态，界面说「放不了」，不拿最接近的声明冒充。 */
  readonly unhostable: boolean;
  readonly granted: number;
}

/** 一套布局的求值事实：最小可用宽（桌面档）+ 三个断点下每个槽位落哪、长什么样、是否被迫进承载位。 */
function evaluatedFacts(
  raw: unknown,
  docs: readonly unknown[],
  algorithmId: string,
): { minWidth?: number; slots?: number; unhostable?: number; evaluated?: Readonly<Record<string, readonly SlotEvaluationView[]>> } {
  try {
    // 外壳声明的算法必须整组给进来：只给一套会触发「登记了但没文件」的合法校验。
    const layout = partitionLayoutOf(raw, docs);
    const algorithm = algorithmOfLayout(layout, algorithmId);
    const desktop = evaluateSlots(layout, 'desktop', algorithm.id);
    const evaluated = Object.fromEntries((['desktop', 'tablet', 'mobile'] as const).map((breakpoint) => [
      breakpoint,
      evaluateSlots(layout, breakpoint, algorithm.id).map((item): SlotEvaluationView => ({
        slot: item.slot,
        region: item.region,
        ...(item.outcome.kind === 'infeasible' ? {} : { presentation: item.outcome.presentation }),
        unhostable: item.outcome.kind === 'infeasible',
        granted: item.granted?.length ?? 0,
      })),
    ]));
    return {
      minWidth: minWidthAt(layout, algorithm, 'desktop'),
      slots: desktop.length,
      unhostable: desktop.filter((item) => item.outcome.kind === 'infeasible').length,
      evaluated,
    };
  } catch {
    // 这一档的声明自己算不出来（比如没画内容区）：总览不显示编造的数字，让预览页如实报错。
    return {};
  }
}

/**
 * 外壳投影：一个形态一个资产。
 * `shells/forms/<id>/` 是形态资产——`form.json` 是声明（区域、槽位落区、轨道），
 * `manifest.json` 的 `preview.renderer` 说由哪个实现画；`shells/implementations/<name>/` 只有实现，不出投影。
 */
function loadShells(frontendDir: string): ShellProjection[] {
  const formsDir = shellFormsDir(frontendDir);
  const shells: ShellProjection[] = [];
  const claimed = new Set<string>();
  const entries = readDir(formsDir)
    .filter((item) => trackIsDirectory(path.join(formsDir, item.name)))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const base = path.join(formsDir, entry.name);
    const raw = readJson(path.join(base, 'form.json'));
    const manifest = readJson(path.join(base, 'manifest.json'));
    const decl = raw && isRecord(raw.declaration) ? raw.declaration : undefined;
    if (!decl) continue;
    const id = str(decl.layout, entry.name);
    if (claimed.has(id)) continue;
    claimed.add(id);
    const preview = manifest && isRecord(manifest.preview) ? manifest.preview : undefined;
    // 一套外壳可以挂多套布局，每套只用其中几个容器位（region-2 声明了侧栏/图标条/顶栏三个候选位，
    // 任何一套布局只用其中一个）。展示按默认布局真正出现的区来算，否则「2 区」会被算成 4 区。
    const defaultAlgorithm = str(decl.defaultLayout);
    const algorithmDoc = defaultAlgorithm === '' ? undefined : readJson(path.join(base, 'layouts', `${defaultAlgorithm}.json`));
    const areas = algorithmDoc && isRecord(algorithmDoc.grid) && Array.isArray(algorithmDoc.grid.areas)
      ? algorithmDoc.grid.areas.filter((row): row is string => typeof row === 'string')
      : [];
    const usedTokens = new Set(areas.join(' ').split(/\s+/).filter(Boolean));
    const scoped = usedTokens.size === 0 || !Array.isArray(decl.regions)
      ? decl
      : { ...decl, regions: decl.regions.filter((region) => isRecord(region) && typeof region.id === 'string' && usedTokens.has(region.id)) };
    // 布局清单直接从 `layouts/` 目录派生：目录里有几套就是几套，不在清单里另抄一遍。
    const layoutsDir = path.join(base, 'layouts');
    const layoutDocs = trackIsDirectory(layoutsDir)
      ? readDir(layoutsDir)
        .filter((item) => item.name.endsWith('.json'))
        .sort((a, b) => a.name.localeCompare(b.name))
        .flatMap((item) => {
          const doc = readJson(path.join(layoutsDir, item.name));
          return doc && typeof (doc as { id?: unknown }).id === 'string' ? [doc] : [];
        })
      : [];
    const layouts = layoutDocs
      .flatMap((doc) => {
          if (!doc || typeof (doc as { id?: unknown }).id !== 'string') return [];
          const id = (doc as { id: string }).id;
          // 求值事实随声明一起投影：最小可用宽由轨道派生，落位与被迫承载由求值器算，
          // 单档算不出来（资产非法）时这一档就不报数字，不拿猜测填。
          const facts = evaluatedFacts(raw, layoutDocs, id);
          return [{
            id,
            title: str((doc as { title?: unknown }).title, id),
            ...(typeof (doc as { description?: unknown }).description === 'string' && (doc as { description: string }).description !== '' ? { description: (doc as { description: string }).description } : {}),
            ...facts,
          }];
        });
    // 槽位落区与降级在算法档里，所以投影也按默认档合并后取数：外壳层只剩「能力上有没有」。
    const scopedSlots = algorithmDoc && isRecord(algorithmDoc)
      ? { ...scoped, slots: placementsFrom(algorithmDoc) }
      : scoped;
    shells.push(projectShell(
      scopedSlots, id, str(decl.title, id), str(decl.description), str(manifest?.version, '0.1.0'),
      str(preview?.renderer), true, undefined, layouts, defaultAlgorithm,
    ));
  }
  return shells;
}

/** 证据只认实际入库的截图与 manifest 里的成熟度声明，没有就不编造。 */
function loadPreviewViews(dir: string, manifest: JsonRecord): ComponentPreviewView[] {
  const preview = isRecord(manifest.preview) ? manifest.preview : undefined;
  const relative = preview && typeof preview.views === 'string' ? preview.views : undefined;
  if (!relative) return [];
  const raw = readJson(path.join(dir, relative));
  if (!raw || !Array.isArray(raw.views)) return [];
  const declaredEnds = isRecord(raw.ends) ? Object.keys(raw.ends) : [];
  return raw.views.flatMap((view): ComponentPreviewView[] => {
    if (!isRecord(view) || typeof view.id !== 'string' || typeof view.title !== 'string') return [];
    const storyEnds = Array.isArray(view.ends) && view.ends.length > 0
      ? view.ends.filter((end): end is string => typeof end === 'string')
      : declaredEnds;
    return [{
      id: view.id,
      title: view.title,
      ends: storyEnds,
      ...(typeof view.description === 'string' ? { description: view.description } : {}),
    }];
  });
}

function loadComponents(frontendDir: string): ComponentProjection[] {
  const dir = path.join(frontendDir, 'components');
  const entries: fs.Dirent[] = readDir(dir);
  const list: ComponentProjection[] = [];
  for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const manifest = readJson(path.join(dir, entry.name, 'manifest.json'));
    if (!manifest) continue;
    const appearance = readJson(path.join(dir, entry.name, 'appearance/appearance.json'));
    const statesRaw = appearance && isRecord(appearance.states) ? appearance.states : {};
    const states = Object.entries(statesRaw).map(([name, value]) => ({ name, declared: value !== 'not-applicable' }));
    const sizesRaw = appearance && isRecord(appearance.sizes) ? appearance.sizes : {};
    const sizes = Object.entries(sizesRaw).filter(([, value]) => value !== 'not-applicable').map(([name]) => name);
    const tokens = appearance && Array.isArray(appearance.tokens) ? appearance.tokens.filter((item): item is string => typeof item === 'string') : [];
    const maturityRaw = manifest.maturity && isRecord(manifest.maturity) ? manifest.maturity : undefined;
    const maturity = maturityRaw ? str(maturityRaw.level) : undefined;
    const gaps = maturityRaw && Array.isArray(maturityRaw.knownGaps)
      ? maturityRaw.knownGaps.filter((item): item is string => typeof item === 'string')
      : [];
    const id = str(manifest.capability, entry.name);
    list.push({
      id, title: str(manifest.title, id), version: str(manifest.version),
      publicSurface: Array.isArray(manifest.publicSurface) ? manifest.publicSurface.filter((item): item is string => typeof item === 'string') : [],
      ...(typeof manifest.interactionModel === 'string' ? { interactionModel: manifest.interactionModel } : {}),
      ...(maturity ? { maturity } : {}),
      states, sizes, tokens, hasSkin: appearance !== undefined && typeof appearance.component === 'string',
      gaps,
      previews: loadPreviewViews(path.join(dir, entry.name), manifest),
    });
  }
  return list;
}

/** 页面模板：读各模板包 manifest.pageTemplate 声明（区域、必备状态、多端折叠规则），不补默认值。 */

const TOKEN_GROUP_ORDER: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'color', label: '颜色' },
  { id: 'font-family', label: '字体' },
  { id: 'font', label: '字号' },
  { id: 'leading', label: '行高' },
  { id: 'weight', label: '字重' },
  { id: 'space', label: '间距' },
  { id: 'size', label: '尺寸' },
  { id: 'radius', label: '圆角' },
  { id: 'border', label: '边框' },
  { id: 'shadow', label: '阴影' },
  { id: 'motion', label: '动效' },
  { id: 'icon', label: '图标' },
  { id: 'effect', label: '效果' },
  { id: 'underline', label: '下划线' },
];
const TOKEN_WORD_LABELS: Readonly<Record<string, string>> = {
  brand: '品牌', fill: '填充', hover: '悬停', active: '按下', soft: '浅底', label: '文字', on: '之上',
  surface: '表面', canvas: '页面底', panel: '面板', raised: '卡片', sunken: '凹陷', popover: '浮层', solid: '实底',
  bg: '背景', base: '基础', layer: '层级', selected: '选中', input: '输入框', bubble: '气泡', menu: '菜单', send: '发送',
  state: '状态', success: '成功', warning: '警告', danger: '危险', info: '信息', border: '边框', focus: '焦点', icon: '图标',
  primary: '主要', secondary: '次要', tertiary: '辅助', caption: '说明', disabled: '禁用', link: '链接', nav: '导航',
  body: '正文', title: '标题', heading: '标题', page: '页面', emphasis: '强调', strong: '加粗', text: '文字', code: '代码',
  inline: '行内', stack: '纵向', field: '表单', card: '卡片', section: '区块', press: '按压', shift: '位移', half: '半个',
  hairline: '发丝', gap: '间隙', density: '密度', control: '控件', small: '小', medium: '中', large: '大', xs: '极小',
  sm: '小', md: '中', lg: '大', xl: '超大', pill: '胶囊', tight: '紧凑', normal: '常规', relaxed: '宽松', fast: '快',
  slow: '慢', duration: '时长', ease: '缓动', out: '淡出', spin: '旋转', blur: '模糊', float: '浮层', offset: '偏移',
  stroke: '描边', row: '行高', radius: '圆角', space: '间距', size: '尺寸', font: '字号', shadow: '阴影', motion: '动效',
  effect: '效果', underline: '下划线', weight: '字重', leading: '行高', family: '字体',
  inverse: '反色', mask: '遮罩', ring: '环', padding: '内边距', neutral: '中性', scrim: '遮罩', highlight: '高亮',
  borderless: '无边框', overlay: '浮层', translucent: '半透明', glass: '毛玻璃', divider: '分隔线', accent: '强调',
};
function tokenGroupOf(name: string): string {
  const rest = name.replace(/^--kw-s-/, '');
  if (rest.startsWith('font-family-')) return 'font-family';
  return rest.split('-')[0] ?? 'other';
}
function tokenLabelOf(name: string): string {
  const rest = name.replace(/^--kw-s-/, '');
  const raw = rest.startsWith('font-family-') ? rest.slice('font-family-'.length) : rest.replace(/^[a-z]+-/, '');
  const words = raw.split('-').filter(Boolean);
  const shown = words.map((word) => TOKEN_WORD_LABELS[word] ?? word).join(' ');
  return shown || rest;
}
function bodyProps(css: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const match of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) map.set(match[1]!, match[2]!.replace(/\s+/g, ' ').trim());
  return map;
}
function allBlocks(css: string, pattern: RegExp): string {
  let out = '';
  for (const match of css.matchAll(pattern)) out += `\n${match[1] ?? ''}`;
  return out;
}
function resolveCssValue(value: string, scope: Map<string, string>): string {
  let current = value.trim();
  for (let depth = 0; depth < 12; depth += 1) {
    let changed = false;
    current = current.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]+))?\)/g, (whole, name: string, fallback?: string) => {
      const next = scope.get(name) ?? fallback?.trim();
      if (next === undefined) return whole;
      changed = true;
      return next;
    });
    if (!changed || current.includes('var(')) {
      if (!current.includes('var(')) break;
    }
  }
  return current.trim();
}
const COLOR_FAMILY_DEFS: ReadonlyArray<{ id: string; label: string; prefixes: readonly string[]; strip?: readonly string[] }> = [
  { id: 'surface', label: '表面与背景', prefixes: ['--kw-s-color-bg-', '--kw-s-color-surface-', '--kw-s-color-input-', '--kw-s-color-bubble-', '--kw-s-color-menu-fill'], strip: ['背景', '表面'] },
  { id: 'text', label: '文字', prefixes: ['--kw-s-color-label-', '--kw-s-color-menu-icon'], strip: ['文字'] },
  { id: 'brand', label: '品牌与强调', prefixes: ['--kw-s-color-brand-', '--kw-s-color-send-', '--kw-s-color-link'], strip: ['品牌'] },
  { id: 'state', label: '状态', prefixes: ['--kw-s-color-state-'], strip: ['状态'] },
  { id: 'border', label: '边框与焦点', prefixes: ['--kw-s-color-border-', '--kw-s-color-focus-'], strip: ['边框'] },
];
function colorFamilyOf(name: string): string {
  const hit = COLOR_FAMILY_DEFS.find((family) => family.prefixes.some((prefix) => name.startsWith(prefix)));
  return hit?.id ?? 'other';
}
function buildColorSubgroups(tokens: ThemeToken[]): ThemeSubgroup[] {
  const colors = tokens.filter((token) => token.group === 'color');
  const defs = [...COLOR_FAMILY_DEFS.map((family) => ({ id: family.id, label: family.label, strip: family.strip ?? [] })), { id: 'other', label: '其他', strip: [] as readonly string[] }];
  return defs.map((def) => {
    const familyTokens = colors.filter((token) => colorFamilyOf(token.name) === def.id).map((token) => {
      let shortLabel = token.label;
      for (const word of def.strip) {
        if (shortLabel.startsWith(`${word} `)) {
          shortLabel = shortLabel.slice(word.length + 1).trim() || token.label;
          break;
        }
      }
      return { ...token, shortLabel };
    });
    const counts = new Map<string, number>();
    for (const token of familyTokens) counts.set(token.shortLabel, (counts.get(token.shortLabel) ?? 0) + 1);
    return {
      id: def.id, label: def.label,
      tokens: familyTokens.map(({ shortLabel, ...token }) => ({ ...token, label: (counts.get(shortLabel) ?? 0) > 1 ? token.label : shortLabel })),
    };
  }).filter((family) => family.tokens.length > 0);
}
/** 主题族：扫描 frontend/themes/*，每套主题自带浅深明暗模式，只覆写语义令牌。 */
function loadThemes(frontendDir: string): ThemeProjection[] {
  const tokensDir = path.join(frontendDir, 'tokens/cockpit-tokens/appearance');
  const tokensCss = (() => { try { return trackReadText(path.join(tokensDir, 'tokens.css')); } catch { return ''; } })();
  const textureCss = (() => { try { return trackReadText(path.join(tokensDir, 'texture.css')); } catch { return ''; } })();
  const themeRoot = path.join(frontendDir, 'themes');
  const rawProps = new Map<string, string>([...bodyProps(tokensCss), ...bodyProps(textureCss)]);
  const semanticBase = new Map<string, string>();
  for (const [name, value] of [...bodyProps(tokensCss), ...bodyProps(allBlocks(tokensCss, /:root\s*\{([^}]*)\}/g)), ...bodyProps(allBlocks(textureCss, /:root\s*\{([^}]*)\}/g))]) if (name.startsWith('--kw-s-')) semanticBase.set(name, value);
  const tokenDark = allBlocks(tokensCss, /\[data-theme='cockpit-dark'\]\s*\{([^}]*)\}/g) + allBlocks(textureCss, /\[data-theme='cockpit-dark'\]\s*\{([^}]*)\}/g);
  const list: ThemeProjection[] = [];
  for (const entry of readDir(themeRoot).filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const themeDir = path.join(themeRoot, entry.name);
    const manifest = readJson(path.join(themeDir, 'manifest.json'));
    const themeCss = (() => { try { return trackReadText(path.join(themeDir, 'appearance/theme.css')); } catch { return ''; } })();
    if (!manifest || !themeCss) continue;
    const selectorMatches = [...themeCss.matchAll(/\[data-theme='([^']+)'\]\s*\{([^}]*)\}/g)];
    if (selectorMatches.length === 0) continue;
    const lightMatch = selectorMatches.find((item) => !item[1]!.endsWith('-dark')) ?? selectorMatches[0]!;
    const darkMatch = selectorMatches.find((item) => item[1]!.endsWith('-dark'));
    const lightRaw = new Map<string, string>(bodyProps(lightMatch[2]!));
    const darkRaw = new Map<string, string>(bodyProps(darkMatch?.[2] ?? ''));
    for (const [name, value] of [...lightRaw, ...darkRaw]) rawProps.set(name, value);
    const lightScope = new Map<string, string>([...semanticBase, ...lightRaw]);
    const darkScope = new Map<string, string>([...semanticBase, ...bodyProps(tokenDark), ...darkRaw]);
    const names = [...new Set([...lightRaw.keys(), ...darkRaw.keys(), ...semanticBase.keys()])].filter((name) => name.startsWith('--kw-s-')).sort();
    const tokens: ThemeToken[] = names.map((name) => {
      const lightRawValue = lightScope.get(name);
      const darkRawValue = darkScope.get(name);
      return {
        name, group: tokenGroupOf(name), label: tokenLabelOf(name),
        ...(lightRawValue !== undefined ? { light: resolveCssValue(lightRawValue, new Map([...rawProps, ...lightScope])) } : {}),
        ...(darkRawValue !== undefined ? { dark: resolveCssValue(darkRawValue, new Map([...rawProps, ...darkScope])) } : {}),
      };
    });
    const groups: ThemeGroup[] = TOKEN_GROUP_ORDER.map((definition) => {
      const groupTokens = tokens.filter((token) => token.group === definition.id);
      return {
        ...definition, tokens: groupTokens,
        ...(definition.id === 'color' ? { subgroups: buildColorSubgroups(groupTokens) } : {}),
      };
    }).filter((group) => group.tokens.length > 0);
    const modes = selectorMatches.map((match, index) => ({
      id: match[1]!, mode: (match[1]!.endsWith('-dark') ? 'dark' : 'light') as 'light' | 'dark',
      label: match[1]!.endsWith('-dark') ? '深色' : index === 0 ? '浅色' : match[1]!,
    }));
    list.push({
      id: str(manifest.capability, entry.name), title: str(manifest.title, entry.name), version: str(manifest.version), kind: 'theme',
      selector: 'data-theme', modes, tokens, groups,
    });
  }
  return list;
}

function manifestDirs(frontendDir: string, resourcesRoot: string | undefined): string[] {
  const base = resourcesRoot === undefined
    ? path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..')
    : resourcesRoot;
  const roots = ['frontend', 'public/contracts', 'backend'].map((rel) => path.join(base, 'platform', rel));
  return roots.flatMap((root) => {
    const entries: fs.Dirent[] = readDir(root);
    return entries.filter((item) => item.isDirectory()).map((item) => path.join(root, item.name, 'manifest.json'));
  });
}

function stringsOf(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
}

function loadContracts(frontendDir: string, resourcesRoot: string | undefined): ContractProjection[] {
  const contractsDir = resourcesRoot === undefined
    ? path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../public/contracts')
    : path.join(resourcesRoot, 'platform/public/contracts');
  const entries: fs.Dirent[] = readDir(contractsDir);
  // 依赖方只从各资产自己的 manifest.dependencies 里读，不从代码 import 猜。
  const declared = manifestDirs(frontendDir, resourcesRoot).flatMap((file) => {
    const manifest = readJson(file);
    if (!manifest || !Array.isArray(manifest.dependencies)) return [];
    const id = str(manifest.capability, path.basename(path.dirname(file)));
    return manifest.dependencies
      .filter((item): item is string => typeof item === 'string')
      .map((dependency) => ({ dependency, dependents: { id, kind: str(manifest.kind) } }));
  });
  const list: ContractProjection[] = [];
  for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const manifest = readJson(path.join(contractsDir, entry.name, 'manifest.json'));
    if (!manifest || str(manifest.kind) !== 'contracts') continue;
    const id = str(manifest.capability, entry.name);
    const publicSurface = stringsOf(manifest.publicSurface);
    const schemaId = publicSurface.map((line) => /^kaiwu\.[\w.-]+\/\d+$/.exec(line)?.[0]).find((hit) => hit !== undefined);
    list.push({
      id, version: str(manifest.version), kind: str(manifest.kind), publicSurface,
      ...(schemaId === undefined ? {} : { schemaId }),
      dependencies: stringsOf(manifest.dependencies),
      dependents: declared.filter((item) => item.dependency === id).map((item) => item.dependents),
    });
  }
  return list;
}

function loadBrand(frontendDir: string): BrandProjection {
  const file = path.join(frontendDir, 'brand/kaiwu.brand.json');
  const raw = readJson(file) ?? {};
  const mark = isRecord(raw.mark) ? raw.mark : {};
  const shell = isRecord(raw.shell) ? raw.shell : {};
  const markIconId = str(mark.iconId, 'layout-grid');
  const markSvg = (() => { try { return trackReadText(path.join(frontendDir, `icons/svg-icons/appearance/svg/${markIconId}.svg`)).replace(/<!--[\s\S]*?-->/g, '').trim(); } catch { return undefined; } })();
  return {
    id: str(raw.id, 'kaiwu'), name: str(raw.name, '开物'), internationalName: str(raw.internationalName, 'Kaiwu'), fullName: str(raw.fullName, '开物 Kaiwu'),
    markIconId, ...(typeof mark.description === 'string' ? { markDescription: mark.description } : {}), ...(markSvg ? { markSvg } : {}),
    ...(typeof shell.homeRoute === 'string' ? { homeRoute: shell.homeRoute } : {}),
    ...(typeof shell.railTitle === 'string' ? { railTitle: shell.railTitle } : {}),
    ...(typeof shell.projectSwitcherLabel === 'string' ? { projectSwitcherLabel: shell.projectSwitcherLabel } : {}),
    source: 'platform/frontend/brand/kaiwu.brand.json',
  };
}

/** 主题族 + 明暗模式 → data-theme 属性值；找不到时回落默认主题，不静默造值。 */
export function themeAttributeOf(themes: readonly ThemeProjection[], themeId: string, mode: 'light' | 'dark'): string {
  const theme = themes.find((item) => item.id === themeId) ?? themes[0];
  const hit = theme?.modes.find((item) => item.mode === mode);
  return hit?.id ?? (mode === 'dark' ? 'cockpit-dark' : 'cockpit');
}

export function loadAssetProjection(frontendDir: string, resourcesRoot?: string, pageRequirements: readonly PageRequirementView[] = []): AssetProjection {
  const requirementsKey = JSON.stringify(pageRequirements);
  return memoized(`projection:${frontendDir}:${resourcesRoot ?? ''}:${requirementsKey}`, () => buildProjection(frontendDir, resourcesRoot, pageRequirements));
}

function buildProjection(frontendDir: string, resourcesRoot: string | undefined, pageRequirements: readonly PageRequirementView[]): AssetProjection {
  const shells = loadShells(frontendDir);
  const slots: SlotProjection[] = SHELL_SLOT_DEFINITIONS.map((definition) => ({
    id: definition.id, group: definition.group, label: definition.label, description: definition.description, baseline: definition.baseline,
    layouts: shells.flatMap((shell) => {
      const hit = shell.slots.find((slot) => slot.slot === definition.id);
      if (!hit) return [];
      const resolved = hit.degradedTo ? shell.slots.filter((slot) => slot.slot === hit.degradedTo) : [];
      return [{
        layout: shell.id, title: shell.title, state: hit.state, bindings: hit.bindings,
        ...(hit.degradedTo === undefined ? {} : { degradedTo: hit.degradedTo }),
        ...(hit.degradedMode === undefined ? {} : { degradedMode: hit.degradedMode }),
        ...(resolved.length > 0 ? { resolvedBindings: resolved.flatMap((slot) => slot.bindings) } : {}),
      }];
    }),
  }));
  return {
    brand: loadBrand(frontendDir), slots, shells, components: loadComponents(frontendDir), themes: loadThemes(frontendDir), contracts: loadContracts(frontendDir, resourcesRoot),
    pageRequirements: pageRequirements.map((requirement) => ({ id: requirement.id, title: requirement.title, requires: [...requirement.requires] })),
  };
}
