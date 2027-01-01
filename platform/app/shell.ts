/** 统一应用槽位装配（composition root）：加载布局槽位声明、生成项目 Profile 并执行切布局预检。 */
import { memoized, trackReadText } from './fs-track.ts';
import fs from 'node:fs';
import path from 'node:path';
import type { ShellLayoutSource } from './types.ts';
import {
  BASELINE_FEATURES,
  BASELINE_SLOTS,
  placementFor,
  preflightShellSwitch,
  resolveShellSlot,
  slotsInRegion,
  validateShellLayout,
  type ShellLayoutDeclaration,
  type ShellPreflightResult,
  type ShellSlotId,
  type ShellProjectProfile,
} from '../public/contracts/shell-slots/src/index.ts';
import { NAVIGATION_LAYOUT_SCHEMA_ID, validateNavigationLayoutCapabilities, type NavigationLayoutCapabilities } from '../public/contracts/navigation/src/index.ts';
import {
  PAGE_LAYOUT_IDS,
  checkShellLayoutAnswer,
  validateShellLayoutAnswer,
  type PageLayoutId,
  type PageLayoutRequirement,
  type ShellLayoutAnswer,
} from '../public/contracts/page-layout/src/index.ts';
import { pageLayoutById } from './page-layouts.ts';
import { nativeShellAdapter, resolveShellAdapter, type ShellAdapter } from './shell-adapters/index.ts';
import type { KaiwuModule } from './types.ts';

export interface ShellLayoutLoadResult {
  layout: ShellLayoutDeclaration | null;
  /** 原始资产记录（形态文件全文），装配网格时需要。 */
  source: ShellLayoutSource | null;
  /** 布局声明指定的壳适配器；选到保留位时装配失败、不静默降级。 */
  adapter: ShellAdapter;
  errors: readonly string[];
}

/** 形态资产目录下的布局 id（`shells/forms/<id>/form.json` 存在即为一套可切布局）。 */
export function shellFormIds(frontendDir: string): readonly string[] {
  return memoized(`shell-form-ids:${frontendDir}`, () => {
    const dir = path.join(frontendDir, 'shells', 'forms');
    let entries: readonly string[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    } catch {
      return [];
    }
    return entries
      .filter((name) => {
        try {
          return fs.statSync(path.join(dir, name, 'form.json')).isFile();
        } catch {
          return false;
        }
      })
      .sort();
  });
}

/**
 * 读一套外壳下并列的布局算法原文（`layouts/<id>.json`）。
 * 算法是独立对象：外壳只说有哪几套，尺寸全在算法里，所以换宽度不用碰外壳。
 */
export function readShellAlgorithms(layoutId: string, frontendDir: string): readonly unknown[] {
  return memoized(`shell-algorithms:${layoutId}:${frontendDir}`, () => {
    const dir = path.join(frontendDir, 'shells', 'forms', layoutId, 'layouts');
    let names: readonly string[];
    try {
      names = fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort();
    } catch {
      return [];
    }
    return names.map((name) => JSON.parse(trackReadText(path.join(dir, name))) as unknown);
  });
}

/**
 * 读取单套布局的标准槽位声明。
 * 实现自带声明优先（`shells/implementations/<id>/appearance/capabilities.json`）；
 * 没有独立实现目录时读形态资产自身的声明（`shells/forms/<id>/form.json` 的 `declaration`），
 * 于是「形态」与「实现」两层都能作为可切布局。
 */
export function loadShellLayout(layoutId: string, frontendDir: string): ShellLayoutLoadResult {
  return memoized(`shell-layout:${layoutId}:${frontendDir}`, () => {
    const implFile = path.join(frontendDir, 'shells', 'implementations', layoutId, 'appearance/capabilities.json');
    const formFile = path.join(frontendDir, 'shells', 'forms', layoutId, 'form.json');
    let record: unknown;
    let raw: unknown;
    try {
      record = JSON.parse(trackReadText(implFile)) as unknown;
      raw = record;
    } catch {
      try {
        record = JSON.parse(trackReadText(formFile)) as unknown;
        raw = (record as { declaration?: unknown }).declaration;
      } catch {
        return { layout: null, source: null, adapter: nativeShellAdapter, errors: [`无法读取布局槽位声明：${implFile}（形态声明：${formFile}）`] };
      }
    }
    const validation = validateShellLayout(raw);
    if (!validation.ok) return { layout: null, source: null, adapter: nativeShellAdapter, errors: validation.errors };
    const layout = raw as ShellLayoutDeclaration;
    if (layout.layout !== layoutId) return { layout: null, source: null, adapter: nativeShellAdapter, errors: [`布局目录 ${layoutId} 与声明 layout=${layout.layout} 不一致`] };
    let adapter: ShellAdapter;
    try {
      adapter = resolveShellAdapter(layout.adapter);
    } catch (error) {
      return { layout: null, source: null, adapter: nativeShellAdapter, errors: [(error as Error).message] };
    }
    // 尺寸层在算法里：外壳没登记或磁盘上缺文件都当场报错，不静默给一套默认轨道。
    const algorithms = readShellAlgorithms(layoutId, frontendDir);
    if (algorithms.length === 0) {
      return { layout: null, source: null, adapter: nativeShellAdapter, errors: [`外壳 ${layoutId} 没有布局算法：${path.join(frontendDir, 'shells', 'forms', layoutId, 'layouts')} 下没有 .json`] };
    }
    return { layout, source: { declaration: layout, record, algorithms }, adapter, errors: [] };
  });
}

/** 读取单套布局的导航承载能力声明：shells/<layoutId>/appearance/navigation.json（kaiwu.navigation-layout/1）。 */
export function loadNavigationCapabilities(layoutId: string, frontendDir: string): NavigationLayoutCapabilities | null {
  return memoized(`navigation-capabilities:${layoutId}:${frontendDir}`, () => {
    const file = path.join(frontendDir, 'shells', 'implementations', layoutId, 'appearance/navigation.json');
    let raw: unknown;
    try {
      raw = JSON.parse(trackReadText(file)) as unknown;
    } catch {
      // 没有独立声明时按布局自己的槽位推导：primary-nav 落哪个区、有没有二级导航，
      // 布局声明已经是单一事实源，不再要求每套形态抄一份 navigation.json。
      return navigationCapabilitiesFromLayout(layoutId, frontendDir);
    }
    const validation = validateNavigationLayoutCapabilities(raw);
    if (!validation.ok) return null;
    const capabilities = raw as NavigationLayoutCapabilities;
    return capabilities.layout === layoutId ? capabilities : null;
  });
}

/** 由布局声明的槽位落位推导导航承载能力（没有 navigation.json 的形态走这条）。 */
function navigationCapabilitiesFromLayout(layoutId: string, frontendDir: string): NavigationLayoutCapabilities | null {
  const loaded = loadShellLayout(layoutId, frontendDir);
  const layout = loaded.layout;
  if (!layout) return null;
  const primary = resolveShellSlot(layout, 'primary-nav');
  if (primary.resolvedSlot === null) return null;
  const secondary = resolveShellSlot(layout, 'secondary-nav');
  // navigation 契约的 presentation 说的是导航模型（列表/树），不是外壳的视觉形态；
  // 外壳形态由区宽高算出来，两层口径不混。
  return {
    schema: NAVIGATION_LAYOUT_SCHEMA_ID,
    layout: layoutId,
    primaryNav: {
      presentation: 'nav-list',
      maxDepth: null,
      localNav: secondary.resolvedSlot === null
        ? { state: 'unsupported', maxDepth: null }
        : { state: 'provided', presentation: 'nav-list', maxDepth: null },
    },
  };
}

/** 平台当前装配所需布局；声明无效时明确失败，不做静默兜底。 */
export function requireShellLayout(layoutId: string, frontendDir: string): ShellLayoutDeclaration {
  const loaded = loadShellLayout(layoutId, frontendDir);
  if (!loaded.layout) throw new Error(`布局 ${layoutId} 槽位声明不可用：${loaded.errors.join('；')}`);
  return loaded.layout;
}

/** 从已挂载模块的页面与语义槽位需求生成项目 Profile；应用全局外壳作为一项显式页面需求参与预检。 */
export function buildShellProfile(modules: readonly Pick<KaiwuModule, 'registration'>[], layout = 'console', id = 'kaiwu-app'): ShellProjectProfile {
  const pages = [
    { id: 'app-shell', title: '应用全局外壳', requires: BASELINE_SLOTS, requiresFeatures: BASELINE_FEATURES },
    ...modules.flatMap((mod) => mod.registration.routes.map((route) => ({
      id: route.id,
      title: route.titleKey,
      requires: (mod.registration.slots ?? ['main']) as readonly ShellSlotId[],
      requiresFeatures: [],
    }))),
  ];
  return { id, layout, pages };
}

/** 对指定目标布局执行切布局预检；返回布局与完整诊断，由调用方决定阻断或展示。 */
export function preflightTargetLayout(profile: ShellProjectProfile, frontendDir: string, layoutId: string): { layout: ShellLayoutDeclaration | null; result: ShellPreflightResult } {
  const loaded = loadShellLayout(layoutId, frontendDir);
  if (!loaded.layout) {
    return {
      layout: null,
      result: {
        ok: false,
        layout: layoutId,
        diagnostics: [{ code: 'invalid-profile', item: layoutId, message: `目标布局 ${layoutId} 声明不可用：${loaded.errors.join('；')}` }],
        warnings: [],
      },
    };
  }
  return { layout: loaded.layout, result: preflightShellSwitch(loaded.layout, profile) };
}

/** 渲染前断言：当前布局声明合法且满足平台所有页面的语义槽位/壳能力需求。 */
const shellReadyCache = new WeakMap<ShellProjectProfile, Map<string, ShellLayoutDeclaration>>();

export function assertShellReady(profile: ShellProjectProfile, frontendDir: string, layoutId = profile.layout): ShellLayoutDeclaration {
  const key = `${layoutId}\u0000${frontendDir}`;
  const cached = shellReadyCache.get(profile)?.get(key);
  // 每次仍经 loadShellLayout（fs-track 记忆），确保命中路径也把布局文件依赖上抛给外层派生；只有 preflight 纯计算走实例复用。
  const loaded = loadShellLayout(layoutId, frontendDir);
  if (cached !== undefined && loaded.layout === cached) return cached;
  const { layout, result } = preflightTargetLayout(profile, frontendDir, layoutId);
  if (!layout || !result.ok) {
    throw new Error(`布局 ${layoutId} 不满足当前应用需求：${result.diagnostics.map((item) => item.message).join('；')}`);
  }
  let byLayout = shellReadyCache.get(profile);
  if (!byLayout) { byLayout = new Map(); shellReadyCache.set(profile, byLayout); }
  byLayout.set(key, layout);
  return layout;
}

/** 当前断点下槽位是否绑定到指定物理区域（供布局装配器与诊断复用）。 */
export function slotBoundToRegion(layout: ShellLayoutDeclaration, slot: Parameters<typeof placementFor>[1], regionId: string, breakpoint: 'desktop' | 'tablet' | 'mobile' = 'desktop'): boolean {
  return placementFor(layout, slot, breakpoint)?.region === regionId;
}

/** 某物理区域在断点下的槽位承接清单（委托公开契约，集中供应用层消费）。 */
export function regionSlots(layout: ShellLayoutDeclaration, regionId: string, breakpoint: 'desktop' | 'tablet' | 'mobile' = 'desktop') {
  return slotsInRegion(layout, regionId, breakpoint);
}
/* ── 布局承载：外壳按声明作答，装配入口在此处读它并把缺失摆到台面上 ── */

/** 读取单套外壳的布局承载答复：shells/<id>/appearance/layout-answer.json（kaiwu.page-layout-answer/1）。 */
export function loadShellLayoutAnswer(layoutId: string, frontendDir: string): { answer: ShellLayoutAnswer | null; errors: readonly string[] } {
  const file = path.join(frontendDir, 'shells', 'implementations', layoutId, 'appearance', 'layout-answer.json');
  let raw: unknown;
  try {
    raw = JSON.parse(trackReadText(file)) as unknown;
  } catch {
    return { answer: null, errors: [`无法读取外壳承载答复：${file}`] };
  }
  const validation = validateShellLayoutAnswer(raw);
  if (!validation.ok) return { answer: null, errors: validation.errors };
  const answer = raw as ShellLayoutAnswer;
  if (answer.shell !== layoutId) return { answer: null, errors: [`外壳目录 ${layoutId} 与答复 shell=${answer.shell} 不一致`] };
  return { answer, errors: [] };
}

export interface ShellLayoutCarriage {
  ok: boolean;
  /** 逐分区的缺失承载要求；为空表示该分区可装配。 */
  missing: Partial<Record<PageLayoutId, readonly PageLayoutRequirement[]>>;
  errors: readonly string[];
}

/** 装配预检：这套外壳能不能承载平台已声明的每一套分区；缺什么逐条列出，不静默降级。 */
export function checkShellCarriesLayouts(layoutId: string, frontendDir: string): ShellLayoutCarriage {
  const loaded = loadShellLayoutAnswer(layoutId, frontendDir);
  if (!loaded.answer) return { ok: false, missing: {}, errors: loaded.errors };
  const missing: Partial<Record<PageLayoutId, readonly PageLayoutRequirement[]>> = {};
  for (const id of PAGE_LAYOUT_IDS) {
    const result = checkShellLayoutAnswer(loaded.answer, pageLayoutById(id));
    if (!result.ok) missing[id] = result.missing;
  }
  return { ok: Object.keys(missing).length === 0, missing, errors: [] };
}
