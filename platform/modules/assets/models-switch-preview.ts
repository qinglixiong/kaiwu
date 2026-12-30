/**
 * 配置化无缝切换预演（纯函数数据层 + 展示区块）：
 * 数据投影自真实 `LiveModelOverview` 的实现状态（不编假实现），调用 Wave 1 的 `resolveTargetConfig`
 * 与模型迁移规划 `planModelTransformation` 计算切换结果、reserved 拦截与统一 PlanItem。
 *
 * 纯函数部分零 node:*，可在服务端预渲染与浏览器包中同时运行。
 */
import * as React from 'react';
import { buildRealizationCatalog, resolveTargetConfig } from '../../public/contracts/model-system/src/index.ts';
import type { ModelRealizationEntry, TargetConfig } from '../../public/contracts/model-system/src/index.ts';
import { planModelTransformation } from '../../model/transform/index.ts';
import { specNode } from '../../model/shared/index.ts';
import type { ModelGraph, PlanItem } from '../../model/shared/index.ts';
import type { LiveModelOverview } from '../../model/live-model-overview.ts';

const h = React.createElement;

export type PreviewDimension = 'framework' | 'renderMode' | 'storage' | 'deployTarget';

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
];

interface EntrySeed {
  readonly id: string;
  readonly slot: PreviewDimension;
  readonly fallbackStatus: 'available' | 'reserved';
  readonly implements: readonly string[];
  readonly entrypoint: string;
  readonly fallbackLabel: string;
  readonly fallbackSummary: string;
}

const ENTRY_SEEDS: readonly EntrySeed[] = [
  { id: 'react', slot: 'framework', fallbackStatus: 'available', implements: ['frontend/RenderFramework/react'], entrypoint: 'platform/app/renderers/react/renderer.ts', fallbackLabel: 'React 框架实现', fallbackSummary: '使用 React 渲染页面与组件树。' },
  { id: 'vue', slot: 'framework', fallbackStatus: 'available', implements: ['frontend/RenderFramework/vue'], entrypoint: 'platform/app/renderers/vue/renderer.ts', fallbackLabel: 'Vue 框架实现', fallbackSummary: '使用 Vue 渲染页面与组件树。' },
  { id: 'csr', slot: 'renderMode', fallbackStatus: 'available', implements: ['runtime/RenderPipeline/client-only-spa'], entrypoint: 'platform/app/render-modes/csr/index.ts', fallbackLabel: '纯前端渲染（CSR）', fallbackSummary: '浏览器下载脚本后在本地渲染页面。' },
  { id: 'ssr', slot: 'renderMode', fallbackStatus: 'available', implements: ['runtime/RenderPipeline/server-render-per-request'], entrypoint: 'platform/app/render-modes/ssr/index.ts', fallbackLabel: '服务端渲染（SSR）', fallbackSummary: '每次请求由服务端先拼好 HTML 再发给浏览器。' },
  { id: 'static', slot: 'renderMode', fallbackStatus: 'available', implements: ['runtime/RenderPipeline/static-prerender'], entrypoint: 'platform/app/render-modes/static/index.ts', fallbackLabel: '静态导出（SSG）', fallbackSummary: '构建时把页面预先生成成静态 HTML 文件。' },
  { id: 'file-store', slot: 'storage', fallbackStatus: 'available', implements: ['backend/StoragePort/record-store'], entrypoint: 'platform/backend/adapters/file-store/src/file-store.ts', fallbackLabel: '文件存储适配器', fallbackSummary: '把记录保存在 JSON 文件中，适合本地或轻量数据。' },
  { id: 'sqlite-store', slot: 'storage', fallbackStatus: 'available', implements: ['backend/StoragePort/record-store'], entrypoint: 'platform/backend/adapters/sqlite-store/src/sqlite-store.ts', fallbackLabel: 'SQLite 存储适配器', fallbackSummary: '使用 SQLite 数据库文件存储记录，支持事务与 SQL 查询。' },
  { id: 'web-store', slot: 'storage', fallbackStatus: 'available', implements: ['backend/StoragePort/record-store'], entrypoint: 'platform/backend/adapters/web-store/src/web-store.ts', fallbackLabel: 'Web 存储适配器', fallbackSummary: '基于浏览器 Web Storage 的记录存储实现。' },
  { id: 'cloudflare', slot: 'deployTarget', fallbackStatus: 'available', implements: ['runtime/DeploymentTargetSpec/edge-worker-runtime'], entrypoint: 'platform/public/deploy-adapters/deploy-adapter-cloudflare/src/index.ts', fallbackLabel: 'Cloudflare 边缘部署适配器', fallbackSummary: '部署到 Cloudflare 边缘运行时。' },
  { id: 'node-host', slot: 'deployTarget', fallbackStatus: 'reserved', implements: ['runtime/DeploymentTargetSpec/vm-server-process'], entrypoint: 'platform/public/deploy-adapters/deploy-adapter-node-host/src/reserved.ts', fallbackLabel: 'Node 主机部署目标（预留位）', fallbackSummary: '模型中已预留部署目标结构位，完整部署实现尚未立住。' },
];

function findChipStatusAndLabel(
  overview: LiveModelOverview | undefined,
  seed: EntrySeed,
): { status: 'available' | 'reserved'; label: string; summary: string } {
  if (overview) {
    const section = overview.kindSections.find((s) => s.kind === (PREVIEW_DIMENSIONS.find((d) => d.dimension === seed.slot)?.sourceKind ?? ''));
    if (section) {
      let foundStatus: 'available' | 'reserved' | undefined;
      for (const card of section.cards) {
        for (const r of card.realizations) {
          if (r.name === seed.id) {
            if (r.status === 'available') foundStatus = 'available';
            else if (foundStatus === undefined && r.status === 'reserved') foundStatus = 'reserved';
          }
        }
      }
      if (foundStatus) {
        return {
          status: foundStatus,
          label: seed.fallbackLabel,
          summary: foundStatus === 'reserved'
            ? `在实时模型图中标记为「预留未实现」，暂不能作为正式目标切换。${seed.fallbackSummary}`
            : seed.fallbackSummary,
        };
      }
    }
  }
  return { status: seed.fallbackStatus, label: seed.fallbackLabel, summary: seed.fallbackSummary };
}

/** 从真实 LiveModelOverview 的 PSM 状态投影出切换预演目录（状态随模型图实时变化，不另存第二份真相）。 */
export function buildPreviewCatalog(overview?: LiveModelOverview): readonly ModelRealizationEntry[] {
  const entries = ENTRY_SEEDS.map((seed) => {
    const real = findChipStatusAndLabel(overview, seed);
    return {
      id: seed.id,
      slot: seed.slot,
      status: real.status,
      implements: [...seed.implements],
      entrypoint: seed.entrypoint,
      summary: real.summary,
    } satisfies ModelRealizationEntry;
  });
  const built = buildRealizationCatalog([{
    schema: 'kaiwu.realizations/1',
    package: 'live-model-overview-projection',
    realizations: entries,
  }]);
  return built.ok ? built.entries : entries;
}

const DIM_LABELS: Record<string, string> = {
  react: 'React', vue: 'Vue',
  csr: '纯前端渲染（CSR）', ssr: '服务端渲染（SSR）', static: '静态导出',
  'file-store': '文件存储', 'sqlite-store': 'SQLite 数据库', 'web-store': 'Web 存储',
  cloudflare: 'Cloudflare 边缘', 'node-host': 'Node 服务器（预留位）',
};

export function dimensionDisplayLabel(id: string | undefined): string {
  if (!id) return '未指定（由平台按默认形态选择）';
  return DIM_LABELS[id] ?? id;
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
  const baseline: TargetConfig = { schema: 'kaiwu.target-config/1', framework: baseFw, renderMode: baseMode, storage: baseStore, deployTarget: baseDeploy };
  const target: TargetConfig = {
    schema: 'kaiwu.target-config/1',
    framework: pick('cfgFw', baseFw),
    renderMode: pick('cfgMode', baseMode),
    storage: pick('cfgStore', baseStore),
    deployTarget: pick('cfgDeploy', baseDeploy),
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
  putIfDiff('cfgFw', target.framework, baseline.framework);
  putIfDiff('cfgMode', target.renderMode, baseline.renderMode);
  putIfDiff('cfgStore', target.storage, baseline.storage);
  putIfDiff('cfgDeploy', target.deployTarget, baseline.deployTarget);
  return out;
}

export interface SwitchPreviewChangeRow {
  readonly dimension: PreviewDimension;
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

function friendlyIssueFor(code: string, dimension: string | undefined, requested: string | undefined): FriendlyIssue {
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
      detail: '注册表里找不到对应实现，因此拒绝生成骨架。请检查目标配置里的名称是否写对。',
    };
  }
  return {
    code,
    title: '这组配置格式不合法，已拦下未执行',
    detail: '目标配置的字段或格式不符合契约要求，请检查配置项。',
  };
}

function graphFromOverviewSpecs(overview: LiveModelOverview): ModelGraph {
  const nodes = overview.kindSections.flatMap((section) =>
    section.cards.map((c) =>
      specNode(
        {
          ref: { group: c.group as ModelGraph['nodes'][number]['meta']['ref']['group'], kind: c.kind, name: c.name },
          label: c.label,
          summary: c.summary,
          businessMeaning: c.businessMeaning,
          useWhen: c.useWhen,
          source: { path: 'platform/model' },
        },
        {},
      ),
    ),
  );
  return { nodes, edges: [] };
}

export function computeSwitchPreview(
  overview: LiveModelOverview,
  baseline: TargetConfig,
  target: TargetConfig,
): SwitchPreviewComputation {
  const catalog = buildPreviewCatalog(overview);
  const baseRes = resolveTargetConfig(baseline, catalog);
  const targetRes = resolveTargetConfig(target, catalog);

  const changes: SwitchPreviewChangeRow[] = PREVIEW_DIMENSIONS.map((meta) => {
    const fromId = baseline[meta.dimension];
    const toId = target[meta.dimension];
    const baseEntry = baseRes.ok ? baseRes.selected[meta.dimension] : undefined;
    const targetEntry = targetRes.ok ? targetRes.selected[meta.dimension] : undefined;
    return {
      dimension: meta.dimension,
      title: meta.title,
      fromLabel: dimensionDisplayLabel(fromId),
      toLabel: dimensionDisplayLabel(toId),
      changed: fromId !== toId,
      ...(baseEntry?.entrypoint !== undefined ? { fromEntrypoint: baseEntry.entrypoint } : {}),
      ...(targetEntry?.entrypoint !== undefined ? { toEntrypoint: targetEntry.entrypoint } : {}),
    };
  });

  const friendlyIssues: FriendlyIssue[] = targetRes.ok
    ? []
    : targetRes.issues.map((i) => friendlyIssueFor(i.code, i.dimension, i.requested));

  const selectedLabels: Record<string, string> = {};
  if (targetRes.ok) {
    for (const [k, v] of Object.entries(targetRes.selected)) selectedLabels[k] = dimensionDisplayLabel(v.id);
  }

  const changedCount = changes.filter((c) => c.changed).length;
  const planResult = planModelTransformation({
    graph: graphFromOverviewSpecs(overview),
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
    untouchedSummary: '手写业务代码不受这次配置切换影响：AI 或人写在业务目录和 protectedPaths 里的规则、文案、页面业务逻辑保持原样（不覆盖、不重构，哈希不变）。',
  };
}

export interface SwitchPreviewViewProps {
  readonly overview: LiveModelOverview;
  readonly params: Readonly<Record<string, string>>;
  readonly catalogHref: (next: Readonly<Record<string, string>>) => string;
}

export function renderSwitchPreviewSection(props: SwitchPreviewViewProps): React.ReactElement {
  const { overview, params, catalogHref } = props;
  const { baseline, target } = parseConfigsFromParams(params);
  const preview = computeSwitchPreview(overview, baseline, target);

  const hrefWithTarget = (patch: Partial<Record<PreviewDimension, string>>): string => {
    const nextTarget: TargetConfig = { ...target };
    if (patch.framework !== undefined) nextTarget.framework = patch.framework;
    if (patch.renderMode !== undefined) nextTarget.renderMode = patch.renderMode;
    if (patch.storage !== undefined) nextTarget.storage = patch.storage;
    if (patch.deployTarget !== undefined) nextTarget.deployTarget = patch.deployTarget;
    return catalogHref(configsToQueryParams(baseline, nextTarget));
  };

  const setBaselineToTargetHref = catalogHref(configsToQueryParams(target, target));
  const resetAllHref = catalogHref({ view: 'models' });
  const catalog = buildPreviewCatalog(overview);

  return h('section', {
    'aria-label': '配置化无缝切换预演',
    'data-model-section': 'switch-preview',
    'data-switch-preview-status': preview.status,
    style: { display: 'grid', gap: '12px', border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '10px', padding: '14px' },
  },
    h('div', { style: { display: 'grid', gap: '4px' } },
      h('h3', { className: 'kw-section-title', style: { margin: 0 } }, '换配置就能换地基：多套结构无缝切换预演'),
      h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '13px', lineHeight: 1.6 } },
        '换框架、换渲染方式、换存储、换部署环境，理想状态下不应该让 AI 把代码推倒重写。下面选一套想切换到的目标配置，平台会预检并实现什么动、什么不动。点选后立即按真实解析协议重新计算。')),

    h('div', { style: { display: 'grid', gap: '10px' } },
      ...PREVIEW_DIMENSIONS.map((meta) => {
        const options = catalog.filter((e) => e.slot === meta.dimension);
        const currentVal = target[meta.dimension];
        return h('div', {
          key: meta.dimension, 'data-preview-dimension': meta.dimension,
          style: { display: 'grid', gap: '6px' },
        },
          h('div', { title: meta.question, style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
            h('strong', { style: { fontSize: '13px' } }, meta.title),
            h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, meta.question)),
          h('div', { role: 'group', 'aria-label': `${meta.title}可选实现`, style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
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

    // 结果状态条：不暴露英文错误码在标题里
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
        key: issue.code, title: `机器可读错误码：${issue.code}`,
        style: { fontSize: '12px', display: 'grid', gap: '3px' },
      },
        h('strong', null, issue.title),
        h('div', { className: 'kw-muted' }, issue.detail))),

    // 换前 vs 换后对比表
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '8px' } },
      ...preview.changes.map((row) => h('div', {
        key: row.dimension, 'data-change-dimension': row.dimension, 'data-changed': row.changed ? 'true' : 'false',
        title: `对比来源：平台活模型真实实现投影\n旧实现入口：${row.fromEntrypoint ?? '（未指定）'}\n新实现入口：${row.toEntrypoint ?? '（未指定）'}`,
        style: { border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '8px', padding: '10px 12px', display: 'grid', gap: '4px' },
      },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
          h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, row.title),
          row.changed ? h('span', { className: 'kw-badge', style: { fontSize: '11px' } }, '将重生成') : h('span', { className: 'kw-muted', style: { fontSize: '11px' } }, '保持不动')),
        h('div', { style: { fontSize: '13px' } }, `${row.fromLabel} → ${row.toLabel}`)))),

    // 什么动 / 什么不动 + 来自迁移规划器的真实 PlanItem
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '10px' } },
      h('div', { style: { border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '8px', padding: '10px 12px', display: 'grid', gap: '6px' } },
        h('strong', { style: { fontSize: '13px' } }, '受控部分：按配置自动重生成'),
        h('p', { style: { margin: 0, fontSize: '12px' } }, preview.controlledSummary),
        preview.planItems.length > 0
          ? h('ul', { style: { margin: 0, paddingLeft: '18px', fontSize: '12px', display: 'grid', gap: '4px' } },
              ...preview.planItems.map((p) => h('li', { key: p.id, title: p.why }, p.title)))
          : null),
      h('div', { style: { border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '8px', padding: '10px 12px', display: 'grid', gap: '6px', alignContent: 'start' } },
        h('strong', { style: { fontSize: '13px' } }, '业务部分：你手写和 AI 写的逻辑不动'),
        h('p', { style: { margin: 0, fontSize: '12px', lineHeight: 1.6 } }, preview.untouchedSummary),
        h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '11px' } },
          '注意边界：只有在模型受控骨架结构内编写的业务逻辑享受免重构保护；如果把框架专属写法写死进业务文件，换框架时仍需人工或 AI 审阅这部分代码。'))),
      ));
}
