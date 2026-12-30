/**
 * 配置化无缝切换预演（纯函数数据层 + 展示区块）：
 * - 预演目录直接投影服务端注入的真实共址 `realizations.json` 条目（不手写种子实现清单）；
 * - 与真实落盘引擎共享同一套 `resolveTargetConfig` 与 `createAppShapeCombinationChecker(APP_SHAPES)` 组合规则；
 * - 迁移 PlanItem 在真实全量 `ModelGraph` 上由 `planModelTransformation` 计算；
 * - 纯函数零 `node:*`，可在服务端预渲染与浏览器包中同时运行。
 */
import { resolveTargetConfig } from '../../public/contracts/model-system/src/index.ts';
import type { ModelRealizationEntry, TargetConfig } from '../../public/contracts/model-system/src/index.ts';
import { APP_SHAPES } from '../../app/app-shapes/index.ts';
import { createAppShapeCombinationChecker } from '../../model/registry/switch.ts';
import { BINDING_PHASE_LABELS, describeDimensionBinding } from '../../model/registry/skeletons/bindings.ts';
import { planModelTransformation } from '../../model/transform/index.ts';
import type { ModelGraph, PlanItem } from '../../model/shared/index.ts';

export type PreviewDimension = 'framework' | 'renderMode' | 'storage' | 'deployTarget' | 'host';

export interface DimensionMeta {
  readonly dimension: PreviewDimension;
  readonly title: string;
  readonly question: string;
  readonly sourceKind: string;
}

export const PREVIEW_DIMENSIONS: readonly DimensionMeta[] = [
  { dimension: 'framework', title: '前端框架', question: '界面用哪套框架来渲染？换框架时让平台重生成界面装配骨架，而不是让 AI 推倒重写业务。', sourceKind: 'RenderFramework' },
  { dimension: 'renderMode', title: '渲染方式', question: '页面在浏览器现画、服务器先画好，还是直接导出静态 HTML？换托管方式时改这个维度。', sourceKind: 'RenderPipeline' },
  { dimension: 'storage', title: '存储方式', question: '数据存在文件、SQLite 数据库还是 Web 存储里？存储口契约不变，换实现只换适配配置。', sourceKind: 'StoragePort' },
  { dimension: 'deployTarget', title: '部署目标', question: '将来这套产品准备放到哪种运行环境里？其中标「预留」的目标是模型里已经留好结构位、实现尚未到位的位置。', sourceKind: 'DeploymentTargetSpec' },
  { dimension: 'host', title: '运行宿主（可选）', question: '默认由平台按组合表自动匹配宿主；手动指定后会和渲染方式一起做真实 APP_SHAPES 组合校验（例如静态导出宿主不能配请求时 SSR）。', sourceKind: 'RuntimeTopology' },
];

const PREVIEW_SLOTS: ReadonlySet<string> = new Set(PREVIEW_DIMENSIONS.map((d) => d.dimension));

/** 从真实共址 `realizations.json` 声明中筛出预演展示槽位；条目的 status / entrypoint / summary 均来自侧车本身。 */
export function buildPreviewCatalog(realizations: readonly ModelRealizationEntry[]): readonly ModelRealizationEntry[] {
  return realizations.filter((r) => PREVIEW_SLOTS.has(r.slot));
}

const DIM_LABELS: Record<string, string> = {
  react: 'React', vue: 'Vue',
  csr: '纯前端渲染（CSR）', ssr: '服务端渲染（SSR）', static: '静态导出',
  'file-store': '文件存储', 'sqlite-store': 'SQLite 数据库', 'web-store': 'Web 存储',
  cloudflare: 'Cloudflare 边缘', 'node-host': 'Node 服务器（预留位）',
  'node-http': 'Node HTTP 宿主', 'static-export': '静态文件导出宿主', worker: 'Worker 宿主（预留位）',
};

export function dimensionDisplayLabel(id: string | undefined): string {
  if (!id) return '未指定（由平台按默认形态选择）';
  return DIM_LABELS[id] ?? id;
}

function labelForDim(dimension: PreviewDimension, id: string | undefined): string {
  if (dimension === 'host' && !id) return '自动匹配宿主';
  return dimensionDisplayLabel(id);
}

export const DEFAULT_BASELINE_CONFIG: TargetConfig = {
  schema: 'kaiwu.target-config/1',
  framework: 'react',
  renderMode: 'ssr',
  storage: 'file-store',
  deployTarget: 'cloudflare',
};

export function defaultTargetFromBaseline(baseline: TargetConfig): TargetConfig {
  return { ...baseline };
}

function parseHostParam(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === 'auto') return undefined;
  return trimmed;
}

export function parseConfigsFromParams(
  params: Readonly<Record<string, string>>,
): { baseline: TargetConfig; target: TargetConfig } {
  const pick = (key: string, fallback: string): string => {
    const v = params[key];
    return v !== undefined && v.trim() !== '' ? v : fallback;
  };
  const baseFw = pick('baseFw', DEFAULT_BASELINE_CONFIG.framework ?? 'react');
  const baseMode = pick('baseMode', DEFAULT_BASELINE_CONFIG.renderMode ?? 'ssr');
  const baseStore = pick('baseStore', DEFAULT_BASELINE_CONFIG.storage ?? 'file-store');
  const baseDeploy = pick('baseDeploy', DEFAULT_BASELINE_CONFIG.deployTarget ?? 'cloudflare');
  const baseHost = parseHostParam(params['baseHost']);
  const baseline: TargetConfig = {
    schema: 'kaiwu.target-config/1',
    framework: baseFw,
    renderMode: baseMode,
    storage: baseStore,
    deployTarget: baseDeploy,
    ...(baseHost !== undefined ? { host: baseHost } : {}),
  };
  const hasCfgHost = typeof params['cfgHost'] === 'string' && params['cfgHost'].trim() !== '';
  const targetHost = hasCfgHost ? parseHostParam(params['cfgHost']) : baseline.host;
  const target: TargetConfig = {
    schema: 'kaiwu.target-config/1',
    framework: pick('cfgFw', baseFw),
    renderMode: pick('cfgMode', baseMode),
    storage: pick('cfgStore', baseStore),
    deployTarget: pick('cfgDeploy', baseDeploy),
    ...(targetHost !== undefined ? { host: targetHost } : {}),
  };
  return { baseline, target };
}

export function configsToQueryParams(baseline: TargetConfig, target: TargetConfig): Record<string, string> {
  const out: Record<string, string> = { view: 'models' };
  const putIfDiff = (paramKey: string, value: string | undefined, defaultValue: string | undefined): void => {
    if (value !== undefined && value !== defaultValue) out[paramKey] = value;
  };
  putIfDiff('baseFw', baseline.framework, DEFAULT_BASELINE_CONFIG.framework);
  putIfDiff('baseMode', baseline.renderMode, DEFAULT_BASELINE_CONFIG.renderMode);
  putIfDiff('baseStore', baseline.storage, DEFAULT_BASELINE_CONFIG.storage);
  putIfDiff('baseDeploy', baseline.deployTarget, DEFAULT_BASELINE_CONFIG.deployTarget);
  if (baseline.host !== undefined) out['baseHost'] = baseline.host;
  putIfDiff('cfgFw', target.framework, baseline.framework);
  putIfDiff('cfgMode', target.renderMode, baseline.renderMode);
  putIfDiff('cfgStore', target.storage, baseline.storage);
  putIfDiff('cfgDeploy', target.deployTarget, baseline.deployTarget);
  const targetHostToken = target.host ?? 'auto';
  const baseHostToken = baseline.host ?? 'auto';
  if (targetHostToken !== baseHostToken) out['cfgHost'] = targetHostToken;
  return out;
}

/** 当前骨架生成器真正生成代码接线的维度（各维度按其真实执行阶段分别接线到对应受控文件）。 */
export const RUNTIME_SKELETON_WIRED_DIMENSIONS: ReadonlySet<string> = new Set([
  'framework', 'renderMode', 'storage', 'shellAdapter', 'client', 'host', 'buildPreset', 'deployTarget',
]);

export interface SwitchPreviewChangeRow {
  readonly dimension: PreviewDimension;
  readonly runtimeWired: boolean;
  readonly bindingBadge: string;
  readonly title: string;
  readonly fromLabel: string;
  readonly toLabel: string;
  readonly changed: boolean;
  readonly fromEntrypoint?: string;
  readonly toEntrypoint?: string;
}

export interface FriendlyIssue {
  readonly code: string;
  readonly title: string;
  readonly detail: string;
  readonly dimension?: string;
}

export interface SwitchPreviewComputation {
  readonly ok: boolean;
  readonly status: 'unchanged' | 'ready' | 'blocked';
  readonly baseline: TargetConfig;
  readonly target: TargetConfig;
  readonly changes: readonly SwitchPreviewChangeRow[];
  readonly changedCount: number;
  readonly selectedLabels: Readonly<Record<string, string>>;
  readonly friendlyIssues: readonly FriendlyIssue[];
  readonly planItems: readonly PlanItem[];
  readonly controlledSummary: string;
  readonly untouchedSummary: string;
}

function friendlyIssueFor(issue: { code: string; message?: string; dimension?: string; requested?: string }): FriendlyIssue {
  const { code, message, dimension, requested } = issue;
  const dimMeta = PREVIEW_DIMENSIONS.find((d) => d.dimension === dimension);
  const dimTitle = dimMeta?.title ?? dimension ?? '目标配置';
  const niceVal = requested ? dimensionDisplayLabel(requested) : '所选值';
  if (code === 'REALIZATION_RESERVED') {
    return {
      code,
      title: `${dimTitle}里的「${niceVal}」结构位已留好，但实现还没到位`,
      detail: '系统明确拦住这次切换：不会偷偷换回别的可用实现糊弄你，也不会改动任何文件。想落地它需要先把这项实现做出来，或先换一个标着「可用」的目标。',
    };
  }
  if (code === 'REALIZATION_UNKNOWN') {
    return {
      code,
      title: `${dimTitle}里没有登记「${niceVal}」这个实现`,
      detail: '共址实现清单里找不到对应实现，因此拒绝生成骨架。请检查目标配置里的名称是否写对。',
    };
  }
  if (code === 'TARGET_CONFIG_INVALID' && message !== undefined && message.includes('APP_SHAPES')) {
    return {
      code,
      title: '这组维度搭配不在平台支持的组合形态里',
      detail: `与真实落盘同一套组合规则判定不通过：${message}。系统已明确拦住未执行；可调整渲染方式，或把「运行宿主」改成匹配的形态或「自动匹配宿主」再试。`,
    };
  }
  return {
    code,
    title: '这组配置格式或内容不合法，已拦下未执行',
    detail: message !== undefined && message !== '' ? `契约校验原因：${message}` : '目标配置的字段或格式不符合契约要求，请检查配置项。',
  };
}

/** 预演计算：目录与全量图均显式传入真实数据，保证页面预演与 CLI 落盘走同一套解析与组合校验。 */
export function computeSwitchPreview(
  baseline: TargetConfig,
  target: TargetConfig,
  catalog: readonly ModelRealizationEntry[],
  graph: ModelGraph,
): SwitchPreviewComputation {
  const previewCatalog = buildPreviewCatalog(catalog);
  const checkCombination = createAppShapeCombinationChecker(Object.values(APP_SHAPES));
  const baseRes = resolveTargetConfig(baseline, previewCatalog, { checkCombination });
  const targetRes = resolveTargetConfig(target, previewCatalog, { checkCombination });

  const changes: SwitchPreviewChangeRow[] = PREVIEW_DIMENSIONS.map((meta) => {
    const fromId = baseline[meta.dimension];
    const toId = target[meta.dimension];
    const baseEntry = baseRes.ok ? baseRes.selected[meta.dimension] : undefined;
    const targetEntry = targetRes.ok ? targetRes.selected[meta.dimension] : undefined;
    return {
      dimension: meta.dimension,
      runtimeWired: RUNTIME_SKELETON_WIRED_DIMENSIONS.has(meta.dimension) && Boolean(toId) && describeDimensionBinding(meta.dimension, toId ?? '').status === 'wired',
      bindingBadge: (() => {
        if (!toId) return '未配置该维度';
        const binding = describeDimensionBinding(meta.dimension, toId);
        if (binding.status !== 'wired') return '仅改配置快照';
        return BINDING_PHASE_LABELS[binding.phase];
      })(),
      title: meta.title,
      fromLabel: labelForDim(meta.dimension, fromId),
      toLabel: labelForDim(meta.dimension, toId),
      changed: fromId !== toId,
      ...(baseEntry?.entrypoint !== undefined ? { fromEntrypoint: baseEntry.entrypoint } : {}),
      ...(targetEntry?.entrypoint !== undefined ? { toEntrypoint: targetEntry.entrypoint } : {}),
    };
  });

  const friendlyIssues: FriendlyIssue[] = targetRes.ok
    ? []
    : targetRes.issues.map((i) => friendlyIssueFor(i));

  const selectedLabels: Record<string, string> = {};
  if (targetRes.ok) {
    for (const [k, v] of Object.entries(targetRes.selected)) {
      const dimMeta = PREVIEW_DIMENSIONS.find((d) => d.dimension === k);
      selectedLabels[k] = dimMeta ? labelForDim(dimMeta.dimension, v.id) : dimensionDisplayLabel(v.id);
    }
  }

  const changedCount = changes.filter((c) => c.changed).length;
  const planResult = planModelTransformation({
    graph,
    targetConfigChange: { from: baseline, to: target },
    protectedPaths: ['src/business 与 src/domain 业务逻辑文件', 'delivery.protectedPaths 声明的手写代码'],
  });

  const ok = targetRes.ok;
  const status = !ok ? 'blocked' : changedCount === 0 ? 'unchanged' : 'ready';
  const controlledSummary = ok
    ? changedCount === 0
      ? '当前目标与起点配置相同。在上方点选任意不同配置，即可看到哪些受控骨架和适配层会自动重新生成。'
      : `将按新配置重新生成 ${changedCount} 个维度的受控骨架与适配接线（入口装配、渲染器绑定、存储/部署适配配置），生成位置都受模型清单管控。`
    : '切换预检未通过：规划阶段在内存里就返回失败，不会写入或覆盖任何项目文件（原子预检、零写入）。';

  return {
    ok,
    status,
    baseline,
    target,
    changes,
    changedCount,
    selectedLabels,
    friendlyIssues,
    planItems: ok ? planResult.plan : [],
    controlledSummary,
    untouchedSummary: '引擎只重生成受控目录内的骨架与适配文件：手写业务文件（业务目录与 protectedPaths）不被覆盖、不重构、哈希不变。切换框架或存储后的运行行为差异，由切换后的真实构建与验证测试确认。',
  };
}
