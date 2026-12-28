/** 资产中心声明投影：直接从平台现行契约/布局/组件/主题/契约 manifest 读取，不维护第二份手写副本。 */
import fs from 'node:fs';
import path from 'node:path';
import { SHELL_SLOT_DEFINITIONS } from '../../public/contracts/shell-slots/src/index.ts';

export interface SlotBinding { breakpoint: string; region: string; presentation: string; order?: number }
export interface SlotProjection {
  id: string; group: string; label: string; description: string; baseline: boolean;
  layouts: Array<{ layout: string; title: string; state: string; bindings: SlotBinding[]; degradedTo?: string; degradedMode?: string; resolvedBindings?: SlotBinding[] }>;
}
/** 页面需求（由模块注册派生）：哪些页面要求哪些槽位，供资产中心显示"谁在用它"。 */
export interface PageRequirementView { id: string; title: string; requires: string[] }
export interface ShellProjection {
  id: string; title: string; description: string; version: string;
  regions: Array<{ id: string; label: string; role: string; description: string }>;
  slots: Array<{ slot: string; state: string; bindings: SlotBinding[]; degradedTo?: string; degradedMode?: string; resolvedBindings?: SlotBinding[] }>;
  navigation: { presentation?: string; maxDepth?: number | null; localNav?: { state?: string; presentation?: string; maxDepth?: number | null } };
}
export interface ComponentEvidence {
  /** 已经入库的双端证据截图（文件名相对 platform/frontend/evidence/artifacts），带真实像素尺寸供页面占位。 */
  shots: Array<{ label: string; file: string; width?: number; height?: number }>;
  verifiedAt?: string;
  method?: string;
  knownGaps: string[];
}
export interface ComponentProjection {
  id: string; title: string; version: string; publicSurface: string[]; interactionModel?: string; maturity?: string;
  states: Array<{ name: string; declared: boolean }>; sizes: string[]; tokens: string[]; hasSkin: boolean;
  evidence?: ComponentEvidence;
}
export interface ThemeToken {
  name: string; group: string; label: string; light?: string; dark?: string;
}
export interface ThemeSubgroup { id: string; label: string; tokens: ThemeToken[] }
export interface ThemeGroup { id: string; label: string; tokens: ThemeToken[]; subgroups?: ThemeSubgroup[] }
export interface ThemeProjection {
  id: string; title: string; version: string; kind: string; selector: string;
  modes: Array<{ id: string; label: string }>;
  tokens: ThemeToken[]; groups: ThemeGroup[];
}
export interface ContractProjection {
  id: string; version: string; kind: string; publicSurface: string[];
  /** 契约标识（形如 kaiwu.shell-slots/1），从公开面里读到的协议名。 */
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
  try { const raw = JSON.parse(fs.readFileSync(file, 'utf8')); return isRecord(raw) ? raw : undefined; } catch { return undefined; }
}
function str(value: unknown, fallback = ''): string { return typeof value === 'string' ? value : fallback; }
function bool(value: unknown): boolean { return value === true; }
function bindingsOf(raw: unknown): Array<{ breakpoint: string; region: string; presentation: string; order?: number }> {
  if (!isRecord(raw)) return [];
  return Object.entries(raw).flatMap(([breakpoint, value]) => {
    if (!isRecord(value) || typeof value.region !== 'string' || typeof value.presentation !== 'string') return [];
    return [{ breakpoint, region: value.region, presentation: value.presentation, ...(typeof value.order === 'number' ? { order: value.order } : {}) }];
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

function loadShells(frontendDir: string): ShellProjection[] {
  const layoutsDir = path.join(frontendDir, 'layouts');
  let entries: fs.Dirent[] = [];
  try { entries = fs.readdirSync(layoutsDir, { withFileTypes: true }); } catch { return []; }
  const shells: ShellProjection[] = [];
  for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const caps = readJson(path.join(layoutsDir, entry.name, 'appearance/capabilities.json'));
    if (!caps) continue;
    const nav = readJson(path.join(layoutsDir, entry.name, 'appearance/navigation.json'));
    const regions = Array.isArray(caps.regions) ? caps.regions.filter(isRecord).map((region) => ({
      id: str(region.id), label: str(region.label, str(region.id)), role: str(region.role), description: str(region.description),
    })) : [];
    const slotsRaw = isRecord(caps.slots) ? caps.slots : {};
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
    shells.push({
      id: str(caps.layout, entry.name), title: str(caps.title, entry.name), description: str(caps.description), version: str(caps.version),
      regions, slots: slotsWithResolved,
      navigation: {
        ...(primary && typeof primary.presentation === 'string' ? { presentation: primary.presentation } : {}),
        ...(primary && (primary.maxDepth === null || typeof primary.maxDepth === 'number') ? { maxDepth: primary.maxDepth as number | null } : {}),
        ...(local ? { localNav: { ...(typeof local.state === 'string' ? { state: local.state } : {}), ...(typeof local.presentation === 'string' ? { presentation: local.presentation } : {}), ...(local.maxDepth === null || typeof local.maxDepth === 'number' ? { maxDepth: local.maxDepth as number | null } : {}) } } : {}),
      },
    });
  }
  return shells;
}

/** 证据只认实际入库的截图与 manifest 里的成熟度声明，没有就不编造。 */
/** 只读 PNG 头里的宽高：用于页面预留占位，避免截图加载后跳动。 */
function pngSize(file: string): { width: number; height: number } | undefined {
  try {
    const head = Buffer.alloc(24);
    const fd = fs.openSync(file, 'r');
    try { fs.readSync(fd, head, 0, 24, 0); } finally { fs.closeSync(fd); }
    if (head.toString('ascii', 1, 4) !== 'PNG') return undefined;
    return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
  } catch {
    return undefined;
  }
}

function componentEvidence(frontendDir: string, id: string, maturity: JsonRecord | undefined): ComponentEvidence | undefined {
  const shots = [
    { label: '桌面', file: `components-${id}-desktop.png` },
    { label: '手机', file: `components-${id}-mobile.png` },
  ].map((shot) => {
    const file = path.join(frontendDir, 'evidence/artifacts', shot.file);
    if (!fs.existsSync(file)) return undefined;
    const size = pngSize(file);
    return { ...shot, ...(size === undefined ? {} : size) };
  }).filter((shot): shot is { label: string; file: string; width?: number; height?: number } => shot !== undefined);
  const knownGaps = maturity && Array.isArray(maturity.knownGaps)
    ? maturity.knownGaps.filter((item): item is string => typeof item === 'string')
    : [];
  const verifiedAt = maturity ? str(maturity.verifiedAt) : '';
  const method = maturity ? str(maturity.evidence) : '';
  if (shots.length === 0 && knownGaps.length === 0 && !verifiedAt && !method) return undefined;
  return {
    shots,
    knownGaps,
    ...(verifiedAt ? { verifiedAt } : {}),
    ...(method ? { method } : {}),
  };
}

function loadComponents(frontendDir: string): ComponentProjection[] {
  const dir = path.join(frontendDir, 'components');
  let entries: fs.Dirent[] = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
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
    const id = str(manifest.capability, entry.name);
    const evidence = componentEvidence(frontendDir, id, maturityRaw);
    list.push({
      id, title: str(manifest.title, id), version: str(manifest.version),
      publicSurface: Array.isArray(manifest.publicSurface) ? manifest.publicSurface.filter((item): item is string => typeof item === 'string') : [],
      ...(typeof manifest.interactionModel === 'string' ? { interactionModel: manifest.interactionModel } : {}),
      ...(maturity ? { maturity } : {}),
      states, sizes, tokens, hasSkin: appearance !== undefined && typeof appearance.component === 'string',
      ...(evidence === undefined ? {} : { evidence }),
    });
  }
  return list;
}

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
function loadThemes(frontendDir: string): ThemeProjection[] {
  const tokensDir = path.join(frontendDir, 'tokens/cockpit-tokens/appearance');
  const tokensCss = (() => { try { return fs.readFileSync(path.join(tokensDir, 'tokens.css'), 'utf8'); } catch { return ''; } })();
  const textureCss = (() => { try { return fs.readFileSync(path.join(tokensDir, 'texture.css'), 'utf8'); } catch { return ''; } })();
  const themeDir = path.join(frontendDir, 'themes/cockpit-theme');
  const themeCss = (() => { try { return fs.readFileSync(path.join(themeDir, 'appearance/theme.css'), 'utf8'); } catch { return ''; } })();
  if (!themeCss) return [];
  const rawProps = new Map<string, string>([...bodyProps(tokensCss), ...bodyProps(textureCss)]);
  const semanticBase = new Map<string, string>();
  for (const [name, value] of [...bodyProps(tokensCss), ...bodyProps(allBlocks(tokensCss, /:root\s*\{([^}]*)\}/g)), ...bodyProps(allBlocks(textureCss, /:root\s*\{([^}]*)\}/g))]) if (name.startsWith('--kw-s-')) semanticBase.set(name, value);
  const tokenDark = allBlocks(tokensCss, /\[data-theme='cockpit-dark'\]\s*\{([^}]*)\}/g) + allBlocks(textureCss, /\[data-theme='cockpit-dark'\]\s*\{([^}]*)\}/g);
  const selectorMatches = [...themeCss.matchAll(/\[data-theme='([^']+)'\]\s*\{([^}]*)\}/g)];
  const lightBlock = selectorMatches[0]?.[2] ?? '';
  const darkBlock = selectorMatches.find((item) => item[1]!.endsWith('-dark'))?.[2] ?? '';
  const lightRaw = new Map<string, string>(bodyProps(lightBlock));
  const darkRaw = new Map<string, string>(bodyProps(darkBlock));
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
      ...definition,
      tokens: groupTokens,
      ...(definition.id === 'color' ? { subgroups: buildColorSubgroups(groupTokens) } : {}),
    };
  }).filter((group) => group.tokens.length > 0);
  const modes = selectorMatches.map((match, index) => ({ id: match[1]!, label: match[1]!.endsWith('-dark') ? '深色' : index === 0 ? '浅色' : match[1]! }));
  const manifest = readJson(path.join(themeDir, 'manifest.json'));
  return [{
    id: 'cockpit-theme', title: str(manifest?.title, '驾驶舱主题'), version: str(manifest?.version), kind: 'theme',
    selector: 'data-theme', modes, tokens, groups,
  }];
}

function manifestDirs(frontendDir: string, resourcesRoot: string | undefined): string[] {
  const base = resourcesRoot === undefined
    ? path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')
    : resourcesRoot;
  const roots = ['frontend', 'public/contracts', 'backend'].map((rel) => path.join(base, 'platform', rel));
  return roots.flatMap((root) => {
    let entries: fs.Dirent[] = [];
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return []; }
    return entries.filter((item) => item.isDirectory()).map((item) => path.join(root, item.name, 'manifest.json'));
  });
}

function stringsOf(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
}

function loadContracts(frontendDir: string, resourcesRoot: string | undefined): ContractProjection[] {
  const contractsDir = resourcesRoot === undefined
    ? path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../public/contracts')
    : path.join(resourcesRoot, 'platform/public/contracts');
  let entries: fs.Dirent[] = [];
  try { entries = fs.readdirSync(contractsDir, { withFileTypes: true }); } catch { return []; }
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
  const markSvg = (() => { try { return fs.readFileSync(path.join(frontendDir, `icons/svg-icons/appearance/svg/${markIconId}.svg`), 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim(); } catch { return undefined; } })();
  return {
    id: str(raw.id, 'kaiwu'), name: str(raw.name, '开物'), internationalName: str(raw.internationalName, 'Kaiwu'), fullName: str(raw.fullName, '开物 Kaiwu'),
    markIconId, ...(typeof mark.description === 'string' ? { markDescription: mark.description } : {}), ...(markSvg ? { markSvg } : {}),
    ...(typeof shell.homeRoute === 'string' ? { homeRoute: shell.homeRoute } : {}),
    ...(typeof shell.railTitle === 'string' ? { railTitle: shell.railTitle } : {}),
    ...(typeof shell.projectSwitcherLabel === 'string' ? { projectSwitcherLabel: shell.projectSwitcherLabel } : {}),
    source: 'platform/frontend/brand/kaiwu.brand.json',
  };
}

export function loadAssetProjection(frontendDir: string, resourcesRoot?: string, pageRequirements: readonly PageRequirementView[] = []): AssetProjection {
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
