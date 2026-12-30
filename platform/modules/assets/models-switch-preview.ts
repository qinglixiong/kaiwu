/**
 * 配置化无缝切换预演（纯函数数据层 + 展示区块）：
 * - 预演目录直接投影服务端注入的真实共址 `realizations.json` 条目（不手写种子实现清单）；
 * - 与真实落盘引擎共享同一套 `resolveTargetConfig` 与 `createAppShapeCombinationChecker(APP_SHAPES)` 组合规则；
 * - 迁移 PlanItem 在真实全量 `ModelGraph` 上由 `planModelTransformation` 计算；
 * - 纯函数零 `node:*`，可在服务端预渲染与浏览器包中同时运行。
 */
import * as React from 'react';
import { resolveTargetConfig } from '../../public/contracts/model-system/src/index.ts';
import type { ModelRealizationEntry, TargetConfig } from '../../public/contracts/model-system/src/index.ts';
import { APP_SHAPES } from '../../app/app-shapes/index.ts';
import { createAppShapeCombinationChecker } from '../../model/registry/switch.ts';
import { BINDING_PHASE_LABELS, describeDimensionBinding } from '../../model/registry/skeletons/bindings.ts';
import { planModelTransformation } from '../../model/transform/index.ts';
import type { ModelGraph, PlanItem } from '../../model/shared/index.ts';

const h = React.createElement;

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

export interface SwitchPreviewViewProps {
  readonly params: Readonly<Record<string, string>>;
  readonly catalogHref: (next: Readonly<Record<string, string>>) => string;
  readonly graph?: ModelGraph;
  readonly realizations?: readonly ModelRealizationEntry[];
  /** 与当前选中规范最相关的切换维度：排在选项区前面并标出高亮，其余维度照常全部保留。 */
  readonly focusDimensions?: readonly PreviewDimension[];
}

function configWithPatch(target: TargetConfig, patch: Readonly<Record<string, string | undefined>>): TargetConfig {
  const next: Record<string, unknown> = { ...target };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete next[k];
    else next[k] = v;
  }
  return next as unknown as TargetConfig;
}

export function renderSwitchPreviewSection(props: SwitchPreviewViewProps): React.ReactElement {
  const { params, catalogHref, graph, realizations, focusDimensions } = props;
  const catalog = buildPreviewCatalog(realizations ?? []);
  const focusSet = new Set<PreviewDimension>(focusDimensions ?? []);
  const orderedDimensions = focusSet.size === 0
    ? PREVIEW_DIMENSIONS
    : [...PREVIEW_DIMENSIONS.filter((d) => focusSet.has(d.dimension)), ...PREVIEW_DIMENSIONS.filter((d) => !focusSet.has(d.dimension))];
  if (!graph || catalog.length === 0) {
    return h('section', {
      'aria-label': '配置化无缝切换预演',
      'data-model-section': 'switch-preview',
      'data-switch-preview-status': 'unavailable',
      style: { border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '10px', padding: '14px' },
    }, h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '12px' } },
      '当前上下文未提供平台模型图与共址实现清单，暂不展示配置切换预演（不会伪造可用实现）。'));
  }

  const { baseline, target } = parseConfigsFromParams(params);
  const preview = computeSwitchPreview(baseline, target, catalog, graph);

  const hrefWithTarget = (patch: Readonly<Record<string, string | undefined>>): string => {
    const nextTarget = configWithPatch(target, patch);
    return catalogHref(configsToQueryParams(baseline, nextTarget));
  };

  const setBaselineToTargetHref = catalogHref(configsToQueryParams(target, target));
  const resetAllHref = catalogHref({ view: 'models' });

  return h('section', {
    'aria-label': '配置化无缝切换预演',
    'data-model-section': 'switch-preview',
    'data-switch-preview-status': preview.status,
    style: { display: 'grid', gap: '12px', border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '10px', padding: '14px' },
  },
    h('div', { style: { display: 'grid', gap: '4px' } },
      h('h3', { className: 'kw-section-title', style: { margin: 0 } }, '换配置就能换地基：多套结构无缝切换预演'),
      h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '13px', lineHeight: 1.6 } },
        '换框架、换渲染方式、换存储、换部署环境，理想状态下不应该让 AI 把代码推倒重写。下面直接读取平台代码旁的 realizations.json 实现清单做真实预检（与真实落盘共用同一套组合规则），看看什么会重生成、什么绝不动。')),

    h('div', { style: { display: 'grid', gap: '10px' } },
      ...orderedDimensions.map((meta) => {
        const options = catalog.filter((e) => e.slot === meta.dimension);
        const currentVal = target[meta.dimension];
        const focused = focusSet.has(meta.dimension);
        return h('div', {
          key: meta.dimension, 'data-preview-dimension': meta.dimension,
          'data-preview-focus': focused ? 'true' : 'false',
          style: {
            display: 'grid', gap: '6px', padding: focused ? '10px 12px' : '0',
            borderRadius: focused ? '8px' : '0',
            background: focused ? 'var(--kw-s-color-brand-soft, rgba(21, 94, 239, 0.05))' : 'transparent',
          },
        },
          h('div', { title: meta.question, style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
            h('strong', { style: { fontSize: '13px' } }, meta.title),
            focused ? h('span', { className: 'aw-ov-chip is-ok' }, '当前规范相关') : null,
            focused ? null : h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, meta.question)),
          h('div', { role: 'group', 'aria-label': `${meta.title}可选实现`, style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
            ...(meta.dimension === 'host'
              ? [h('a', {
                  key: 'host-auto',
                  href: hrefWithTarget({ host: undefined }),
                  'data-option-id': 'auto',
                  'data-option-active': currentVal === undefined ? 'true' : 'false',
                  title: '不指定宿主，由平台 APP_SHAPES 组合表自动匹配',
                  style: {
                    display: 'inline-flex', alignItems: 'center', padding: '5px 10px', borderRadius: '999px',
                    fontSize: '12px', textDecoration: 'none', cursor: 'pointer',
                    border: `1px solid ${currentVal === undefined ? 'var(--kw-color-action-primary-bg, #155eef)' : 'var(--kw-color-border, #d0d5dd)'}`,
                    fontWeight: currentVal === undefined ? 600 : 400,
                  },
                }, '自动匹配宿主')]
              : []),
            ...options.map((opt) => {
              const active = currentVal === opt.id;
              const label = dimensionDisplayLabel(opt.id);
              return h('a', {
                key: `${meta.dimension}-${opt.id}`,
                href: hrefWithTarget({ [meta.dimension]: opt.id }),
                'aria-current': active ? 'true' : undefined,
                'data-option-id': opt.id,
                'data-option-status': opt.status,
                'data-option-active': active ? 'true' : 'false',
                title: `${opt.status === 'reserved' ? '【预留位：实现尚未到位，切换会被明确拦截】' : '【可用实现】'}\n${opt.summary}\n\n实现源码（技术详情）：${opt.entrypoint}`,
                style: {
                  display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '5px 10px', borderRadius: '999px',
                  fontSize: '12px', textDecoration: 'none', cursor: 'pointer',
                  border: `1px solid ${active ? 'var(--kw-color-action-primary-bg, #155eef)' : 'var(--kw-color-border, #d0d5dd)'}`,
                  fontWeight: active ? 600 : 400,
                  opacity: opt.status === 'reserved' && !active ? 0.8 : 1,
                },
              },
                h('span', null, label),
                opt.status === 'reserved' ? h('span', { className: 'kw-muted', style: { fontSize: '11px' } }, '预留') : null);
            })));
      })),

    h('div', {
      'data-preview-banner': preview.status,
      style: {
        borderRadius: '8px', padding: '12px', display: 'grid', gap: '8px',
        border: `1px solid ${preview.status === 'blocked' ? 'var(--kw-color-danger-border, #f04438)' : 'var(--kw-color-border, #d0d5dd)'}`,
      },
    },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', alignItems: 'center' } },
        h('strong', { style: { fontSize: '14px' } },
          preview.status === 'blocked' ? '切换已拦截：没有改动任何文件' : preview.status === 'ready' ? `切换预检通过：已找到可落地的切换组合（变动 ${preview.changedCount} 项）` : '当前与起点配置一致（选一个不同配置试试）'),
        h('div', { style: { display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '12px' } },
          preview.changedCount > 0 && preview.ok ? h('a', { href: setBaselineToTargetHref, title: '把当前选中的目标设为新的起点配置，方便继续试下一次切换' }, '以当前目标为新起点继续试') : null,
          h('a', { href: resetAllHref, title: '清空 URL 上的配置参数，回到默认起点配置' }, '重置为默认配置'))),
      h('p', { style: { margin: 0, fontSize: '12px', lineHeight: 1.6 } }, preview.controlledSummary),
      ...preview.friendlyIssues.map((issue) => h('div', {
        key: `${issue.code}-${issue.title}`, title: `机器可读错误码：${issue.code}`,
        style: { fontSize: '12px', display: 'grid', gap: '3px' },
      },
        h('strong', null, issue.title),
        h('div', { className: 'kw-muted' }, issue.detail))),

    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '8px' } },
      ...preview.changes.map((row) => h('div', {
        key: row.dimension, 'data-change-dimension': row.dimension, 'data-changed': row.changed ? 'true' : 'false',
        title: `对比来源：平台共址 realizations.json 真实声明\n旧实现入口：${row.fromEntrypoint ?? '（未指定/自动匹配）'}\n新实现入口：${row.toEntrypoint ?? '（未指定/自动匹配）'}`,
        style: { border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '8px', padding: '10px 12px', display: 'grid', gap: '4px' },
      },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
          h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, row.title),
          row.changed
            ? h('span', { className: 'kw-badge', style: { fontSize: '11px' } }, row.bindingBadge)
            : h('span', { className: 'kw-muted', style: { fontSize: '11px' } }, '保持不动')),
        h('div', { style: { fontSize: '13px' } }, `${row.fromLabel} → ${row.toLabel}`)))),

    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '10px' } },
      h('div', { style: { border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '8px', padding: '10px 12px', display: 'grid', gap: '6px' } },
        h('strong', { style: { fontSize: '13px' } }, '受控部分：按配置自动重生成'),
        h('p', { style: { margin: 0, fontSize: '12px' } }, preview.controlledSummary),
        h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '11px', lineHeight: 1.6 } },
          '受控骨架共生成 8 个文件（target/view/entry/storage/client/server/build/deploy.ts），按真实执行阶段接线：框架/渲染方式/存储（统一 createStore 契约）/嵌入外壳走运行时；client.ts 走浏览器挂载；server.ts 走 Node HTTP 服务；build.ts 走构建与静态导出；deploy.ts 只计算部署计划，执行步骤必须由宿主注入授权上下文。切换时会同步安装 deps/app-runtime 平台依赖并写 kaiwu.deps.lock.json，业务代码零改动、不引用平台仓库绝对路径。'),
        preview.planItems.length > 0
          ? h('ul', { style: { margin: 0, paddingLeft: '18px', fontSize: '12px', display: 'grid', gap: '4px' } },
              ...preview.planItems.map((p) => h('li', { key: p.id, title: p.why }, p.title)))
          : null),
      h('div', { style: { border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '8px', padding: '10px 12px', display: 'grid', gap: '6px', alignContent: 'start' } },
        h('strong', { style: { fontSize: '13px' } }, '业务部分：你手写和 AI 写的文件不动'),
        h('p', { style: { margin: 0, fontSize: '12px', lineHeight: 1.6 } }, preview.untouchedSummary),
        h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '11px' } },
          '注意边界：只有在模型受控骨架结构内编写的业务逻辑享受免重构保护；如果把框架专属写法写死进业务文件，换框架时仍需人工或 AI 审阅这部分代码。'))),
      ));
}
