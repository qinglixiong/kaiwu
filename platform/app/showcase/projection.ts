/** 资产中心声明投影：直接从平台现行契约/布局/组件/主题/契约 manifest 读取，不维护第二份手写副本。 */
import fs from 'node:fs';
import path from 'node:path';
import { SHELL_SLOT_DEFINITIONS } from '../../public/contracts/shell-slots/src/index.ts';

export interface SlotBinding { breakpoint: string; region: string; presentation: string; order?: number }
export interface SlotProjection {
  id: string; group: string; label: string; description: string; baseline: boolean;
  layouts: Array<{ layout: string; title: string; state: string; bindings: SlotBinding[]; degradedTo?: string; resolvedBindings?: SlotBinding[] }>;
}
export interface ShellProjection {
  id: string; title: string; description: string; version: string;
  regions: Array<{ id: string; label: string; role: string; description: string }>;
  slots: Array<{ slot: string; state: string; bindings: SlotBinding[]; degradedTo?: string }>;
  navigation: { presentation?: string; maxDepth?: number | null; localNav?: { state?: string; presentation?: string; maxDepth?: number | null } };
}
export interface ComponentProjection {
  id: string; title: string; version: string; publicSurface: string[]; interactionModel?: string; maturity?: string;
  states: Array<{ name: string; declared: boolean }>; sizes: string[]; tokens: string[]; hasSkin: boolean;
}
export interface ThemeProjection {
  id: string; title: string; version: string; kind: string; tokens: Array<{ name: string; light?: string; dark?: string; value?: string }>;
}
export interface ContractProjection {
  id: string; version: string; kind: string; publicSurface: string[]; dependencies: number;
}
export interface BrandProjection {
  id: string; name: string; internationalName: string; fullName: string; markIconId: string; markDescription?: string; markSvg?: string;
  homeRoute?: string; railTitle?: string; projectSwitcherLabel?: string;
  colors: Array<{ token: string; name?: string; usage?: string; light?: string; dark?: string }>;
  typography: Array<{ token: string; name?: string; usage?: string; sample?: string; value?: string }>;
  scenarios: Array<{ id: string; title?: string; description?: string; tokens: string[] }>;
  source: string;
}
export interface AssetProjection {
  brand: BrandProjection; slots: SlotProjection[]; shells: ShellProjection[]; components: ComponentProjection[]; themes: ThemeProjection[]; contracts: ContractProjection[];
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
    const slots = Object.entries(slotsRaw).map(([slot, value]) => {
      const record = isRecord(value) ? value : {};
      const degradation = isRecord(record.degradation) ? record.degradation : undefined;
      return {
        slot, state: str(record.state, 'unsupported'), bindings: bindingsOf(record.binding),
        ...(degradation && typeof degradation.target === 'string' ? { degradedTo: degradation.target } : {}),
      };
    });
    const primary = nav && isRecord(nav.primaryNav) ? nav.primaryNav : undefined;
    const local = primary && isRecord(primary.localNav) ? primary.localNav : undefined;
    shells.push({
      id: str(caps.layout, entry.name), title: str(caps.title, entry.name), description: str(caps.description), version: str(caps.version),
      regions, slots,
      navigation: {
        ...(primary && typeof primary.presentation === 'string' ? { presentation: primary.presentation } : {}),
        ...(primary && (primary.maxDepth === null || typeof primary.maxDepth === 'number') ? { maxDepth: primary.maxDepth as number | null } : {}),
        ...(local ? { localNav: { ...(typeof local.state === 'string' ? { state: local.state } : {}), ...(typeof local.presentation === 'string' ? { presentation: local.presentation } : {}), ...(local.maxDepth === null || typeof local.maxDepth === 'number' ? { maxDepth: local.maxDepth as number | null } : {}) } } : {}),
      },
    });
  }
  return shells;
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
    const maturity = manifest.maturity && isRecord(manifest.maturity) ? str(manifest.maturity.level) : undefined;
    list.push({
      id: str(manifest.capability, entry.name), title: str(manifest.title, str(manifest.capability, entry.name)), version: str(manifest.version),
      publicSurface: Array.isArray(manifest.publicSurface) ? manifest.publicSurface.filter((item): item is string => typeof item === 'string') : [],
      ...(typeof manifest.interactionModel === 'string' ? { interactionModel: manifest.interactionModel } : {}),
      ...(maturity ? { maturity } : {}),
      states, sizes, tokens, hasSkin: appearance !== undefined && typeof appearance.component === 'string',
    });
  }
  return list;
}

function loadThemes(frontendDir: string): ThemeProjection[] {
  const list: ThemeProjection[] = [];
  const themeCss = (() => { try { return fs.readFileSync(path.join(frontendDir, 'themes/cockpit-theme/appearance/theme.css'), 'utf8'); } catch { return ''; } })();
  if (themeCss) {
    const light = cssProps(selectorBlock(themeCss, "[data-theme='cockpit']"));
    const dark = cssProps(selectorBlock(themeCss, "[data-theme='cockpit-dark']"));
    const names = [...new Set([...light.keys(), ...dark.keys()])].sort();
    const manifest = readJson(path.join(frontendDir, 'themes/cockpit-theme/manifest.json'));
    list.push({
      id: 'cockpit-theme', title: str(manifest?.title, '驾驶舱主题'), version: str(manifest?.version), kind: 'theme',
      tokens: names.map((name) => ({ name, ...(light.has(name) ? { light: light.get(name)! } : {}), ...(dark.has(name) ? { dark: dark.get(name)! } : {}) })),
    });
  }
  let tokensCss = '';
  try { tokensCss = fs.readFileSync(path.join(frontendDir, 'tokens/cockpit-tokens/appearance/tokens.css'), 'utf8'); } catch { tokensCss = ''; }
  if (tokensCss) {
    const props = cssProps(selectorBlock(tokensCss, ':root'));
    const manifest = readJson(path.join(frontendDir, 'tokens/cockpit-tokens/manifest.json'));
    list.push({
      id: 'cockpit-tokens', title: str(manifest?.title, '驾驶舱令牌'), version: str(manifest?.version), kind: 'tokens',
      tokens: [...props.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => ({ name, value })),
    });
  }
  return list;
}

function loadContracts(resourcesRoot: string | undefined): ContractProjection[] {
  const contractsDir = resourcesRoot === undefined
    ? path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../public/contracts')
    : path.join(resourcesRoot, 'platform/public/contracts');
  let entries: fs.Dirent[] = [];
  try { entries = fs.readdirSync(contractsDir, { withFileTypes: true }); } catch { return []; }
  const list: ContractProjection[] = [];
  for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const manifest = readJson(path.join(contractsDir, entry.name, 'manifest.json'));
    if (!manifest || str(manifest.kind) !== 'contracts') continue;
    list.push({
      id: str(manifest.capability, entry.name), version: str(manifest.version), kind: str(manifest.kind),
      publicSurface: Array.isArray(manifest.publicSurface) ? manifest.publicSurface.filter((item): item is string => typeof item === 'string') : [],
      dependencies: Array.isArray(manifest.dependencies) ? manifest.dependencies.length : 0,
    });
  }
  return list;
}

function loadBrand(frontendDir: string): BrandProjection {
  const file = path.join(frontendDir, 'brand/kaiwu.brand.json');
  const raw = readJson(file) ?? {};
  const mark = isRecord(raw.mark) ? raw.mark : {};
  const shell = isRecord(raw.shell) ? raw.shell : {};
  const themeCss = (() => { try { return fs.readFileSync(path.join(frontendDir, 'themes/cockpit-theme/appearance/theme.css'), 'utf8'); } catch { return ''; } })();
  const light = cssProps(selectorBlock(themeCss, "[data-theme='cockpit']"));
  const dark = cssProps(selectorBlock(themeCss, "[data-theme='cockpit-dark']"));
  const roleList = (value: unknown): Array<Record<string, unknown>> => Array.isArray(value)
    ? value.flatMap((item) => typeof item === 'string' ? [{ token: item }] : isRecord(item) ? [item] : [])
    : [];
  const colorRoles = roleList(raw.colorRoles ?? raw.colorTokens);
  const typographyRoles = roleList(raw.typographyRoles ?? raw.typographyTokens);
  const scenarioList = Array.isArray(raw.scenarios) ? raw.scenarios.filter(isRecord) : [];
  const markIconId = str(mark.iconId, 'layout-grid');
  const markSvg = (() => { try { return fs.readFileSync(path.join(frontendDir, `icons/svg-icons/appearance/svg/${markIconId}.svg`), 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim(); } catch { return undefined; } })();
  return {
    id: str(raw.id, 'kaiwu'), name: str(raw.name, '开物'), internationalName: str(raw.internationalName, 'Kaiwu'), fullName: str(raw.fullName, '开物 Kaiwu'),
    markIconId, ...(typeof mark.description === 'string' ? { markDescription: mark.description } : {}), ...(markSvg ? { markSvg } : {}),
    ...(typeof shell.homeRoute === 'string' ? { homeRoute: shell.homeRoute } : {}),
    ...(typeof shell.railTitle === 'string' ? { railTitle: shell.railTitle } : {}),
    ...(typeof shell.projectSwitcherLabel === 'string' ? { projectSwitcherLabel: shell.projectSwitcherLabel } : {}),
    colors: colorRoles.map((item) => {
      const token = str(item.token, '');
      return {
        token, ...(typeof item.name === 'string' ? { name: item.name } : {}), ...(typeof item.usage === 'string' ? { usage: item.usage } : {}),
        ...(light.has(token) ? { light: light.get(token)! } : {}), ...(dark.has(token) ? { dark: dark.get(token)! } : {}),
      };
    }).filter((item) => item.token !== ''),
    typography: typographyRoles.map((item) => {
      const token = str(item.token, '');
      return {
        token, ...(typeof item.name === 'string' ? { name: item.name } : {}), ...(typeof item.usage === 'string' ? { usage: item.usage } : {}),
        ...(typeof item.sample === 'string' ? { sample: item.sample } : {}),
        ...(light.has(token) ? { value: light.get(token)! } : dark.has(token) ? { value: dark.get(token)! } : {}),
      };
    }).filter((item) => item.token !== ''),
    scenarios: scenarioList.map((item) => ({
      id: str(item.id, ''), ...(typeof item.title === 'string' ? { title: item.title } : {}),
      ...(typeof item.description === 'string' ? { description: item.description } : {}),
      tokens: Array.isArray(item.tokens) ? item.tokens.filter((token): token is string => typeof token === 'string') : [],
    })).filter((item) => item.id !== ''),
    source: 'platform/frontend/brand/kaiwu.brand.json',
  };
}

export function loadAssetProjection(frontendDir: string, resourcesRoot?: string): AssetProjection {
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
        ...(resolved.length > 0 ? { resolvedBindings: resolved.flatMap((slot) => slot.bindings) } : {}),
      }];
    }),
  }));
  return { brand: loadBrand(frontendDir), slots, shells, components: loadComponents(frontendDir), themes: loadThemes(frontendDir), contracts: loadContracts(resourcesRoot) };
}
