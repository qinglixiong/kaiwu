/**
 * 前端模型边界加载器（唯一允许读 fs 的地方）：从 manifest、真实绑定文件与平台登记表读取事实，
 * 组装成纯投影输入 FrontendSourceData。不复制状态常量，状态一律来自源文件。
 */
import fs from 'node:fs';
import path from 'node:path';
import { RENDERERS } from '../../app/renderers/index.ts';
import { CLIENT_RUNTIMES } from '../../app/clients/index.ts';
import { RENDER_MODES } from '../../app/render-modes/index.ts';
import { SHELL_ADAPTERS } from '../../app/shell-adapters/index.ts';
import { SHELL_SLOT_DEFINITIONS } from '../../public/contracts/shell-slots/src/index.ts';
import type {
  BindingSlotFact, FrontendSourceData, IconSetInput, LayoutInput, PackageInput, PackageManifestBase,
  PageTemplateInput, RegistryEntryInput, ThemeInput, TokenInput,
} from './types.ts';
import type { ModelFragment } from '../shared/index.ts';
import { projectFrontendModels } from './project.ts';

const EXPORT_RE = /\bexport\s+(?:async\s+)?(?:function|const|class|default)\b/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function readJson(file: string): Record<string, unknown> | null {
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return isRecord(raw) ? raw : null;
  } catch {
    return null;
  }
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function scanBindings(absDir: string, repoRoot: string, frameworks: ReadonlySet<string>): BindingSlotFact[] {
  if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) return [];
  return fs.readdirSync(absDir)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts') && !f.endsWith('.test.ts') && frameworks.has(f.slice(0, -3)))
    .sort()
    .map((f) => {
      const abs = path.join(absDir, f);
      const content = fs.readFileSync(abs, 'utf8');
      return {
        framework: f.slice(0, -3),
        status: EXPORT_RE.test(content) ? 'available' : 'reserved',
        relPath: path.relative(repoRoot, abs).split(path.sep).join('/'),
      };
    });
}

function toBase(repoRoot: string, relDir: string, raw: Record<string, unknown>): PackageManifestBase {
  const maturityObj = isRecord(raw.maturity) ? raw.maturity : null;
  return {
    dirName: relDir.split('/').pop()!,
    relDir,
    manifestPath: `${relDir}/manifest.json`,
    capability: typeof raw.capability === 'string' ? raw.capability : relDir.split('/').pop()!,
    title: typeof raw.title === 'string' ? raw.title : relDir.split('/').pop()!,
    kind: typeof raw.kind === 'string' ? raw.kind : '',
    version: typeof raw.version === 'string' ? raw.version : '0.0.0',
    maturity: maturityObj && typeof maturityObj.level === 'string' ? maturityObj.level : null,
    contractSurface: typeof raw.contractSurface === 'string' ? raw.contractSurface : null,
    publicSurface: asStringArray(raw.publicSurface),
    dependencies: asStringArray(raw.dependencies),
  };
}

export function loadFrontendSourceData(repoRoot: string): FrontendSourceData {
  const feRoot = path.join(repoRoot, 'platform/frontend');
  const pkg = (sub: string, id: string): PackageManifestBase => {
    const relDir = `platform/frontend/${sub}/${id}`;
    const raw = readJson(path.join(repoRoot, relDir, 'manifest.json')) ?? {};
    return toBase(repoRoot, relDir, raw);
  };

  const listSubdirs = (sub: string): string[] => {
    const abs = path.join(feRoot, sub);
    if (!fs.existsSync(abs)) return [];
    return fs.readdirSync(abs).filter((name) => {
      if (name.startsWith('.')) return false;
      const dir = path.join(abs, name);
      return fs.statSync(dir).isDirectory() && fs.existsSync(path.join(dir, 'manifest.json'));
    }).sort();
  };

  const frameworkIds = new Set(Object.keys(RENDERERS));
  const components = listSubdirs('components').map((id) => {
    const base = pkg('components', id);
    const bindings = scanBindings(path.join(feRoot, 'components', id, 'src/bindings'), repoRoot, frameworkIds);
    return { base, bindings };
  });

  const tokens: TokenInput[] = listSubdirs('tokens').map((id) => {
    const base = pkg('tokens', id);
    const cssPath = path.join(feRoot, 'tokens', id, 'appearance/tokens.css');
    const css = fs.existsSync(cssPath) ? fs.readFileSync(cssPath, 'utf8') : '';
    const tokenPrefix = '--kw-';
    const found = css.match(/--kw-[a-zA-Z0-9-]+\s*:/g) ?? [];
    const uniqueNames = new Set(found.map((m) => m.slice(0, m.indexOf(':')).trim()));
    return { base, tokenPrefix: tokenPrefix.slice(0, -1), tokenCount: uniqueNames.size };
  });

  const themes: ThemeInput[] = listSubdirs('themes').map((id) => {
    const base = pkg('themes', id);
    const raw = readJson(path.join(repoRoot, base.manifestPath)) ?? {};
    const overrides = isRecord(raw.tokenOverrides) ? raw.tokenOverrides : {};
    const schemes = ['light', 'dark']
      .filter((s) => isRecord(overrides[s]))
      .map((s) => ({ scheme: s, overrideCount: Object.keys(overrides[s] as Record<string, unknown>).length }));
    return { base, schemes };
  });

  const iconSets: IconSetInput[] = listSubdirs('icons').map((id) => {
    const base = pkg('icons', id);
    const namesPath = path.join(feRoot, 'icons', id, 'data/names.txt');
    const names = fs.existsSync(namesPath) ? fs.readFileSync(namesPath, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [];
    return { base, iconCount: new Set(names).size };
  });

  const layouts: LayoutInput[] = listSubdirs('layouts').map((id) => {
    const base = pkg('layouts', id);
    const cap = readJson(path.join(feRoot, 'layouts', id, 'appearance/capabilities.json')) ?? {};
    const nav = readJson(path.join(feRoot, 'layouts', id, 'appearance/navigation.json')) ?? {};
    const slotsObj = isRecord(cap.slots) ? cap.slots : {};
    const slotStates: Record<string, string> = {};
    for (const [k, v] of Object.entries(slotsObj)) slotStates[k] = isRecord(v) && typeof v.state === 'string' ? v.state : 'provided';
    const regions = Array.isArray(cap.regions) ? cap.regions.filter(isRecord).map((r) => String(r.id)) : [];
    const featuresObj = isRecord(cap.features) ? cap.features : {};
    const primaryNav = isRecord(nav.primaryNav) ? nav.primaryNav : {};
    const localNav = isRecord(primaryNav.localNav) ? primaryNav.localNav : {};
    return {
      base,
      adapter: typeof cap.adapter === 'string' ? cap.adapter : 'native',
      slotStates,
      regionIds: regions,
      features: Object.keys(featuresObj),
      bindings: scanBindings(path.join(feRoot, 'layouts', id, 'src/bindings'), repoRoot, frameworkIds),
      navPresentation: typeof primaryNav.presentation === 'string' ? primaryNav.presentation : null,
      navLocalState: typeof localNav.state === 'string' ? localNav.state : null,
    };
  });

  const templates: PageTemplateInput[] = listSubdirs('templates').map((id) => {
    const base = pkg('templates', id);
    const raw = readJson(path.join(repoRoot, base.manifestPath)) ?? {};
    const pt = isRecord(raw.pageTemplate) ? raw.pageTemplate : {};
    const regions = Array.isArray(pt.regions) ? pt.regions.filter(isRecord).map((r) => ({ id: String(r.id), label: String(r.label ?? r.id) })) : [];
    return {
      base,
      templateType: typeof pt.type === 'string' ? pt.type : id,
      regions,
      states: asStringArray(pt.states),
    };
  });

  const renderers: RegistryEntryInput[] = Object.entries(RENDERERS).map(([id, entry]) => ({
    id,
    status: entry.status,
    source: { path: 'platform/app/renderers/index.ts', selector: `RENDERERS.${id}` },
    facts: { framework: entry.framework },
  }));

  const clientRuntimes: RegistryEntryInput[] = Object.entries(CLIENT_RUNTIMES).map(([id, entry]) => ({
    id,
    status: entry.status,
    source: { path: 'platform/app/clients/index.ts', selector: `CLIENT_RUNTIMES.${id}` },
    facts: { framework: entry.framework, shellEntry: entry.shellEntry, consoleEntry: entry.consoleEntry, previewEntry: entry.previewEntry },
  }));

  const renderModes: RegistryEntryInput[] = Object.entries(RENDER_MODES).map(([id, entry]) => ({
    id,
    status: 'available',
    source: { path: 'platform/app/render-modes/index.ts', selector: `RENDER_MODES.${id}` },
    facts: { mode: entry.mode, emitsPageMarkup: entry.emitsPageMarkup, usesStaticIndex: entry.usesStaticIndex },
  }));

  const shellAdapters: RegistryEntryInput[] = Object.entries(SHELL_ADAPTERS).map(([id, entry]) => ({
    id,
    status: entry.status,
    source: { path: 'platform/app/shell-adapters/index.ts', selector: `SHELL_ADAPTERS.${id}` },
    facts: { kind: entry.kind, hostShape: entry.hostShape },
  }));

  return {
    tokens,
    themes,
    components,
    primitives: listSubdirs('primitives').map((id) => ({ base: pkg('primitives', id) })),
    viewPackages: [
      ...(fs.existsSync(path.join(feRoot, 'bindings/view-bindings/manifest.json')) ? [{ base: pkg('bindings', 'view-bindings') }] : []),
      ...(fs.existsSync(path.join(feRoot, 'runtime/view-runtime/manifest.json')) ? [{ base: pkg('runtime', 'view-runtime') }] : []),
    ],
    layouts,
    templates,
    iconSets,
    slots: SHELL_SLOT_DEFINITIONS.map((s) => ({ id: s.id, group: s.group, label: s.label, baseline: s.baseline, order: s.order })),
    shellAdapters,
    renderers,
    clientRuntimes,
    renderModes,
  };
}

export function loadFrontendModelFragment(repoRoot: string): ModelFragment {
  return projectFrontendModels(loadFrontendSourceData(repoRoot));
}
