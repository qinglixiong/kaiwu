/** 统一应用槽位装配（composition root）：加载布局槽位声明、生成项目 Profile 并执行切布局预检。 */
import { memoized, trackReadText } from './fs-track.ts';
import { resolveShellAlgorithm, type ShellLayoutAlgorithm } from '../public/contracts/shell-layout/src/index.ts';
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
  validateShellForm,
  validateShellLayout,
  withLayoutPlacements,
  type ShellFormDeclaration,
  type ShellLayoutDeclaration,
  type ShellPreflightResult,
  type ShellSlotId,
  type ShellProjectProfile,
} from '../public/contracts/shell-slots/src/index.ts';
import { NAVIGATION_LAYOUT_SCHEMA_ID, validateNavigationLayoutCapabilities, type NavigationLayoutCapabilities } from '../public/contracts/navigation/src/index.ts';
import { nativeShellAdapter, resolveShellAdapter, type ShellAdapter } from './shell-adapters/index.ts';
import type { KaiwuModule } from './types.ts';

/**
 * 加载失败发生在哪一层：`read`/`parse`/`algorithm`/`adapter` 属于「还没读到声明就断了」，
 * 这时连声明是否合法都无从判断；`declaration` 才是读到之后发现不合法。两类不能混算。
 */
export type ShellLayoutLoadFailure = 'read' | 'parse' | 'algorithm' | 'adapter' | 'declaration';

export interface ShellLayoutLoadResult {
  layout: ShellLayoutDeclaration | null;
  /** 原始资产记录（形态文件全文），装配网格时需要。 */
  source: ShellLayoutSource | null;
  /** 布局声明指定的壳适配器；选到保留位时装配失败、不静默降级。 */
  adapter: ShellAdapter;
  /** 失败发生在哪一层；成功时为 undefined。 */
  failure?: ShellLayoutLoadFailure;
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
/** 参数档展开后的算法清单 + 逐条错误：外壳里任何一套算法不成立都算装配失败，不静默降级。 */
/** 只判「是不是一份算法声明」，参数档允许省略被继承的轴，所以不在这里跑完整校验。 */
function isShellLayoutAlgorithm(value: unknown): value is ShellLayoutAlgorithm {
  return typeof value === "object" && value !== null && typeof (value as { id?: unknown }).id === "string";
}

export interface ShellAlgorithmsResult {
  readonly algorithms: readonly unknown[];
  readonly errors: readonly string[];
}

export function readShellAlgorithmsWithErrors(layoutId: string, frontendDir: string): ShellAlgorithmsResult {
  const raws = readShellAlgorithmFiles(layoutId, frontendDir);
  const algorithms = raws.filter((raw): raw is ShellLayoutAlgorithm => isShellLayoutAlgorithm(raw));
  const errors: string[] = [];
  const resolved: unknown[] = [];
  for (const raw of raws) {
    if (!isShellLayoutAlgorithm(raw)) { errors.push(`${layoutId} 的算法声明不合 schema`); continue; }
    const resolution = resolveShellAlgorithm(raw.id, algorithms);
    if (!resolution.ok) { errors.push(...resolution.errors); continue; }
    resolved.push(resolution.algorithm);
  }
  return { algorithms: resolved, errors };
}

export function readShellAlgorithms(layoutId: string, frontendDir: string): readonly unknown[] {
  return readShellAlgorithmsWithErrors(layoutId, frontendDir).algorithms;
}

function readShellAlgorithmFiles(layoutId: string, frontendDir: string): readonly unknown[] {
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
    // 声明只有一处：`shells/forms/<id>/form.json`。实现包里不再另存一份 capabilities，
    // 否则同一套外壳有两个事实源，改了一边另一边就会悄悄过期。
    const formFile = path.join(frontendDir, 'shells', 'forms', layoutId, 'form.json');
    // 读取与解析分开报：文件读不到和文件内容不是 JSON 是两件事，诊断要能说清是哪一步断了。
    let text: string;
    try {
      text = trackReadText(formFile);
    } catch (error) {
      return { layout: null, source: null, adapter: nativeShellAdapter, failure: 'read', errors: [`无法读取外壳声明 ${formFile}：${(error as Error).message}`] };
    }
    let record: unknown;
    try {
      record = JSON.parse(text) as unknown;
    } catch (error) {
      return { layout: null, source: null, adapter: nativeShellAdapter, failure: 'parse', errors: [`外壳声明不是合法 JSON ${formFile}：${(error as Error).message}`] };
    }
    const raw: unknown = (record as { declaration?: unknown } | null)?.declaration;
    if (typeof raw !== 'object' || raw === null) {
      return { layout: null, source: null, adapter: nativeShellAdapter, failure: 'declaration', errors: ['外壳声明缺少 declaration'] };
    }
    // 尺寸层与落区层都在算法里：外壳只登记有哪几套、默认用哪套，缺文件当场报错，不静默给一套默认轨道。
    const algorithmResult = readShellAlgorithmsWithErrors(layoutId, frontendDir);
    const algorithms = algorithmResult.algorithms as readonly ShellLayoutAlgorithm[];
    if (algorithmResult.errors.length > 0) return { layout: null, source: null, adapter: nativeShellAdapter, failure: 'algorithm', errors: algorithmResult.errors };
    // 声明只有一处：`shells/forms/<id>/form.json` 说容器与能力，`layouts/<id>.json` 说这一档每个容器收谁。
    // 校验要看到「这一档的完整落区」，所以先把默认档的 containers 合进来，再交给契约校验。
    const declaration = raw as Record<string, unknown>;
    const defaultId = typeof declaration.defaultLayout === 'string' ? declaration.defaultLayout : undefined;
    const defaultAlgorithm = defaultId === undefined ? undefined : algorithms.find((item) => item.id === defaultId);
    if (defaultAlgorithm === undefined) {
      return { layout: null, source: null, adapter: nativeShellAdapter, failure: 'algorithm', errors: [`外壳登记了 defaultLayout=${String(defaultId)}，但布局算法里没有它`] };
    }
    const formValidation = validateShellForm(declaration);
    if (!formValidation.ok) return { layout: null, source: null, adapter: nativeShellAdapter, failure: 'declaration', errors: formValidation.errors };
    const merged = withLayoutPlacements(declaration as unknown as ShellFormDeclaration, defaultAlgorithm);
    const validation = validateShellLayout(merged);
    if (!validation.ok) return { layout: null, source: null, adapter: nativeShellAdapter, failure: 'declaration', errors: validation.errors };
    const layout = merged as unknown as ShellLayoutDeclaration;
    if (layout.layout !== layoutId) return { layout: null, source: null, adapter: nativeShellAdapter, failure: 'declaration', errors: [`布局目录 ${layoutId} 与声明 layout=${layout.layout} 不一致`] };
    let adapter: ShellAdapter;
    try {
      adapter = resolveShellAdapter(layout.adapter);
    } catch (error) {
      return { layout: null, source: null, adapter: nativeShellAdapter, failure: 'adapter', errors: [(error as Error).message] };
    }
    // 算法缺席不在这里拦：几何由声明驱动的实现（声明里列了 layouts）缺文件才致命，
    // 而几何仍写在实现源码里的（console / topnav 待统一）本来就该由那个实现自己负责。
    // 「列了算法」与「磁盘上有」的一致性由 partition 装配期硬校验，那里是算法的真实消费者。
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
/**
 * 应用默认外壳。
 *
 * `console` / `topnav` 已下沉为「保留实现」，不再有 `forms/<id>/form.json`；默认值继续指向它们就会在
 * 渲染第一步抛「声明不可用」。默认指向 region-2——「副区 + 主内容」这一套，9 套布局都在它下面。
 */
export const DEFAULT_SHELL_LAYOUT = 'region-2';

export function buildShellProfile(modules: readonly Pick<KaiwuModule, 'registration'>[], layout = DEFAULT_SHELL_LAYOUT, id = 'kaiwu-app'): ShellProjectProfile {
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

/** 槽位是否绑定到指定物理区域（供布局装配器与诊断复用）。落区不随断点变，所以没有断点参数。 */
export function slotBoundToRegion(layout: ShellLayoutDeclaration, slot: Parameters<typeof placementFor>[1], regionId: string): boolean {
  return placementFor(layout, slot)?.region === regionId;
}

/** 某物理区域的槽位承接清单（委托公开契约，集中供应用层消费）。 */
export function regionSlots(layout: ShellLayoutDeclaration, regionId: string) {
  return slotsInRegion(layout, regionId);
}

