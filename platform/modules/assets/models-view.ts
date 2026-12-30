/**
 * 模型与配置工作台（`?view=models`）：资产总览同款的「级联胶囊选择 → 实时预览画布 / 契约交互演示 → 右侧 Inspector」。
 * - 所有选择均为普通 `<a href>`（URL 驱动，客户端拦截无刷新跳转，SSR 未接管也能点，不持有第二份私有状态）；
 * - 有真实活样例的规范直接嵌入资产中心 iframe 预览；契约类规范用模型节点真实 `model` 负载渲染交互小演示；
 * - 下方配置切换试算与当前选中规范联动（相关维度前置高亮），且试算链接保留当前选中的层与规范参数。
 */
import * as React from 'react';
import type { LearningJourney } from '../../model/learning-journey.ts';
import type { LiveModelOverview, LiveModelSpecCard } from '../../model/live-model-overview.ts';
import type { ModelGraph } from '../../model/shared/index.ts';
import type { ModelRealizationEntry } from '../../public/contracts/model-system/src/index.ts';
import type { ShowcaseCatalogView } from '../../app/showcase/index.ts';
import type { AssetProjection } from '../../app/showcase/model/projection.ts';
import { parseConfigsFromParams, renderSwitchPreviewSection } from './models-switch-preview.ts';
import {
  cleanSpecLabel, MODEL_LAYERS, modelSpecKey, resolveModelSelection, specAssetTarget,
  type AssetModelIdentity, type ModelLayerDef,
} from './model-taxonomy.ts';
import { renderContractDemo } from './models-contract-demos.ts';

const h = React.createElement;

export type ModelOverviewHref = (params: Readonly<Record<string, string>>) => string;

export interface ModelExplorerInput {
  readonly model: LiveModelOverview;
  readonly journey: LearningJourney;
  readonly showcase: readonly ShowcaseCatalogView[];
  readonly projection: AssetProjection;
  readonly params: Readonly<Record<string, string>>;
  readonly catalogHref: ModelOverviewHref;
  readonly graph?: ModelGraph;
  readonly realizations?: readonly ModelRealizationEntry[];
  readonly briefMarkdown?: string;
}

const chipBase: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 11px', borderRadius: '999px',
  fontSize: '13px', lineHeight: '20px', textDecoration: 'none', cursor: 'pointer',
  border: '1px solid var(--kw-s-color-border-l2)',
  background: 'var(--kw-s-color-surface-canvas)', color: 'var(--kw-s-color-label-primary)',
};

function chipLink(href: string, label: string, active: boolean, extra: Record<string, unknown> = {}): React.ReactElement {
  return h('a', {
    href,
    'aria-current': active ? 'true' : undefined,
    style: {
      ...chipBase,
      ...(active ? {
        borderColor: 'var(--kw-s-color-border-brand)',
        background: 'var(--kw-s-color-brand-soft)',
        color: 'var(--kw-s-color-label-brand)',
        fontWeight: 600,
      } : {}),
    },
    ...extra,
  }, label);
}

function compactParams(source: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(source)) {
    if (v !== undefined && v !== '') out[k] = v;
  }
  return out;
}

function statusBadge(card: LiveModelSpecCard): React.ReactElement {
  if (card.state !== 'ready') {
    return h('span', { className: 'aw-ov-chip is-warn', 'data-model-spec-status': 'missing' }, card.reservedCount > 0 ? `待落地 · 含 ${card.reservedCount} 预留位` : '待落地 · 0 可用实现');
  }
  return h('span', {
    className: 'aw-ov-chip is-ok', 'data-model-spec-status': 'ready',
  }, `已落地 · ${card.availableCount} 个可用实现${card.reservedCount > 0 ? `（另 ${card.reservedCount} 预留）` : ''}`);
}

function layerCount(layer: ModelLayerDef, overview: LiveModelOverview): number {
  return overview.kindSections.filter((s) => layer.kindGroups.some((g) => g.kinds.includes(s.kind))).reduce((sum, s) => sum + s.specTotal, 0);
}

function renderCascadeControls(
  overview: LiveModelOverview,
  selection: ReturnType<typeof resolveModelSelection>,
  hrefWith: (patch: Readonly<Record<string, string | undefined>>) => string,
): React.ReactElement {
  const labelCell = (text: string): React.ReactElement => h('span', {
    style: { flex: '0 0 74px', fontSize: '12px', color: 'var(--kw-s-color-label-secondary)', padding: '5px 0' },
  }, text);

  return h('div', {
    style: {
      border: 'var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)',
      borderRadius: 'var(--kw-s-radius-panel, 10px)',
      background: 'var(--kw-s-color-surface-panel)', overflow: 'hidden',
    },
  },
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '5px', alignItems: 'center', padding: '10px 14px' } },
      labelCell('① 选层面'),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', flex: 1 } },
        ...MODEL_LAYERS.map((l) => chipLink(
          hrefWith({ mLayer: l.id, mKind: undefined, mSpec: undefined, mState: undefined, mNode: undefined, mRole: undefined }),
          `${l.label} ${layerCount(l, overview)}`,
          l.id === selection.layer.id,
          { 'data-model-layer': l.id, 'data-layer-active': l.id === selection.layer.id ? 'true' : 'false' },
        )))),
    selection.layer.kindGroups.length > 1
      ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '5px', alignItems: 'center', padding: '9px 14px', borderTop: '1px solid var(--kw-s-color-border-l1)' } },
          labelCell('② 选子类'),
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', flex: 1 } },
            chipLink(hrefWith({ mKind: undefined, mSpec: undefined, mNode: undefined, mRole: undefined }), '全部', selection.kindGroup === null, { 'data-model-kind-group': 'all' }),
            ...selection.layer.kindGroups.map((g) => chipLink(
              hrefWith({ mKind: g.id, mSpec: undefined, mNode: undefined, mRole: undefined }),
              g.label,
              g.id === selection.kindGroup?.id,
              { 'data-model-kind-group': g.id },
            ))))
      : null,
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'flex-start', padding: '10px 14px', borderTop: '1px solid var(--kw-s-color-border-l1)' } },
      labelCell(selection.layer.kindGroups.length > 1 ? '③ 选规范' : '② 选规范'),
      h('div', { style: { flex: 1, minWidth: 0, display: 'grid', gap: '8px' } },
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
          ...selection.visibleCards.map((card) => chipLink(
            hrefWith({ mLayer: selection.layer.id, mKind: selection.kindGroup ? selection.kindGroup.id : undefined, mSpec: modelSpecKey(card), mNode: undefined, mRole: undefined }),
            cleanSpecLabel(card.label),
            modelSpecKey(card) === modelSpecKey(selection.selectedCard),
            {
              'data-model-spec': modelSpecKey(card), 'data-model-kind': card.kind, 'data-spec-state': card.state,
              title: `${card.businessMeaning}\n\n什么时候用：${card.useWhen}\n模型标识（技术详情）：${card.refKey}`,
            },
          ))),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '10px', fontSize: '12px', alignItems: 'center' } },
          h('span', { className: 'kw-muted' }, `${selection.kindGroup ? '本子类' : '本层'}共 ${selection.scopeTotalCount} 个规范（落地 ${selection.scopeReadyCount}）：`),
          ...([['all', '全部'], ['ready', '只看已落地'], ['missing', '只看待落地']] as const).map(([key, label]) => chipLink(
            hrefWith({ mState: key === 'all' ? undefined : key, mSpec: undefined, mNode: undefined, mRole: undefined }),
            label, selection.stateFilter === key, { 'data-model-state-filter': key },
          ))))));
}

function renderPreviewCanvas(
  input: ModelExplorerInput,
  assetTarget: NonNullable<ReturnType<typeof specAssetTarget>>,
  card: LiveModelSpecCard,
  hrefWith: (patch: Readonly<Record<string, string | undefined>>) => string,
): React.ReactElement | null {
  const catalog = input.showcase.find((c) => c.asset === assetTarget.previewAsset && c.renderable);
  const story = catalog && (catalog.stories.find((s) => s.id === input.params['mStory']) ?? catalog.stories[0]);
  if (!catalog || !story || story.ends.length === 0) return null;

  const theme = story.themes.includes(input.params['mTheme'] as (typeof story.themes)[number])
    ? (input.params['mTheme'] as 'light' | 'dark')
    : story.defaultTheme;
  const end = story.ends.find((e) => e.id === input.params['mEnd'])
    ?? story.ends.find((e) => e.id === story.defaultEnd)
    ?? story.ends[0]!;
  const frameSrc = story.previewUrls[theme]?.[end.id] ?? story.previewUrl;

  return h('div', { 'data-model-canvas': '', 'data-canvas-mode': 'preview', style: { width: '100%', display: 'grid', gap: '8px', alignContent: 'start' } },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', alignItems: 'center' } },
      h('div', { style: { fontSize: '12px', color: 'var(--kw-s-color-label-secondary)', minWidth: 0 } },
        h('strong', { style: { color: 'var(--kw-s-color-label-primary)' } }, catalog.title), ` · ${story.title}`),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' } },
        catalog.stories.length > 1
          ? h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } },
              ...catalog.stories.map((s) => chipLink(
                hrefWith({ mStory: s.id === catalog.stories[0]!.id ? undefined : s.id }),
                s.title, s.id === story.id, { style: { ...chipBase, padding: '2px 9px', fontSize: '12px' }, 'data-preview-story-option': s.id },
              )))
          : null,
        h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } },
          ...story.themes.map((t) => chipLink(hrefWith({ mTheme: t }), t === 'dark' ? '深色' : '浅色', t === theme, {
            style: { ...chipBase, padding: '2px 9px', fontSize: '12px' }, 'data-preview-theme': t,
          }))),
        story.ends.length > 0
          ? h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } },
              ...story.ends.map((e) => chipLink(hrefWith({ mEnd: e.id }), e.label, e.id === end.id, {
                style: { ...chipBase, padding: '2px 9px', fontSize: '12px' }, 'data-preview-end': e.id,
              })))
          : null)),
    card.kind === 'ShellSlot'
      ? h('div', { className: 'kw-muted', style: { fontSize: '12px' } }, `画布展示承载槽位的真实外壳骨架；「${cleanSpecLabel(card.label)}」在外壳上的具体位置与提供状态见右侧落点表。`)
      : null,
    h('div', {
      style: {
        border: 'var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)', borderRadius: '8px', overflow: 'hidden',
        background: 'var(--kw-s-color-surface-canvas)',
      },
    },
      h('iframe', {
        src: frameSrc, title: `${catalog.title} · ${story.title}`,
        'data-model-preview-iframe': '', 'data-preview-asset': catalog.asset, 'data-preview-story': story.id,
        style: { width: '100%', height: '440px', border: 0, display: 'block' },
      })));
}

function renderModelInspector(
  input: ModelExplorerInput,
  card: LiveModelSpecCard,
  assetTarget: ReturnType<typeof specAssetTarget>,
  catalogHref: ModelOverviewHref,
): React.ReactElement {
  const relatedPlan = input.model.plan.filter((p) => p.targetLabel === card.name);
  return h('aside', {
    className: 'aw-ov-inspector', 'data-model-inspector': '',
    style: {
      flex: '0 1 300px', minWidth: '264px', maxWidth: '100%', border: 'var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)',
      borderRadius: 'var(--kw-s-radius-panel, 10px)', padding: '14px', display: 'flex', flexDirection: 'column', gap: '14px',
      background: 'var(--kw-s-color-surface-panel)', overflow: 'auto',
    },
  },
    h('div', null,
      h('div', { style: { fontSize: '12px', color: 'var(--kw-s-color-label-tertiary)', marginBottom: '6px' } }, '这个规范管什么'),
      h('p', { style: { margin: '0 0 8px', fontSize: '14px', lineHeight: 1.55, color: 'var(--kw-s-color-label-primary)' } }, card.businessMeaning),
      h('p', { style: { margin: 0, fontSize: '12px', lineHeight: 1.6, color: 'var(--kw-s-color-label-secondary)' } }, h('b', null, '什么时候用：'), card.useWhen)),

    h('div', null,
      h('div', { style: { fontSize: '12px', color: 'var(--kw-s-color-label-tertiary)', marginBottom: '6px' } }, `代码实现位（${card.realizations.length} 个挂接）`),
      card.realizations.length > 0
        ? h('ul', { style: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '5px' } },
            ...card.realizations.map((r) => h('li', { key: r.refKey, title: `${r.label}\n模型实现标识：${r.refKey}`, style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '12px' } },
              h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 } }, cleanSpecLabel(r.label)),
              h('span', { className: `aw-ov-chip ${r.status === 'available' ? 'is-ok' : 'is-muted'}`, style: { flexShrink: 0 } }, r.status === 'available' ? '可用' : r.status === 'reserved' ? '预留' : r.status))))
        : h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '12px' } }, '实现层还没有为它建任何实现位，已列入下方差距清单。')),

    card.kind === 'ShellSlot'
      ? h('div', null,
          h('div', { style: { fontSize: '12px', color: 'var(--kw-s-color-label-tertiary)', marginBottom: '6px' } }, '在各外壳上的落点（来自外壳声明）'),
          h('div', { style: { display: 'grid', gap: '5px' } },
            ...input.projection.shells.map((shell) => {
              const entry = shell.slots.find((s) => s.slot === card.name);
              const st = entry?.state ?? 'unsupported';
              return h('div', { key: shell.id, style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px', alignItems: 'center' } },
                h('span', null, shell.title),
                h('span', { className: `aw-ov-chip ${st === 'provided' ? 'is-ok' : st === 'degraded' ? 'is-warn' : 'is-muted'}` },
                  st === 'provided' ? '提供位置' : st === 'degraded' ? '并入其他槽位' : '不支持'));
            })))
      : null,

    assetTarget && assetTarget.detailParams && assetTarget.detailLabel
      ? h('div', null,
          h('a', {
            href: catalogHref(assetTarget.detailParams), 'data-model-asset-link': '',
            style: {
              display: 'inline-flex', width: '100%', boxSizing: 'border-box', justifyContent: 'center', padding: '8px 12px',
              borderRadius: '8px', border: '1px solid var(--kw-s-color-border-brand)', color: 'var(--kw-s-color-label-brand)',
              fontSize: '13px', fontWeight: 600, textDecoration: 'none', background: 'var(--kw-s-color-brand-soft)',
            },
          }, `${assetTarget.detailLabel} →`))
      : null,

    input.briefMarkdown
      ? h('div', { style: { padding: '10px 12px', borderRadius: '8px', background: 'var(--kw-s-color-surface-sunken)', display: 'grid', gap: '8px' } },
          h('strong', { style: { fontSize: '13px' } }, '给外部编程 AI 的简报'),
          h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '12px', lineHeight: 1.5 } }, '已按当前规范自动截取它的契约来源、可用实现、预留位警示与相关差距，粘贴进任何编程工具即可用。'),
          h('button', {
            type: 'button', 'data-copy-prompt': input.briefMarkdown, 'data-model-brief-button': '',
            style: {
              padding: '7px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
              border: '1px solid var(--kw-s-color-border-l2)', background: 'var(--kw-s-color-surface-panel)', color: 'var(--kw-s-color-label-primary)',
            },
          }, '复制当前规范的 AI 简报'))
      : null,

    relatedPlan.length > 0
      ? h('div', null,
          h('div', { style: { fontSize: '12px', color: 'var(--kw-s-color-label-tertiary)', marginBottom: '6px' } }, `这条规范相关的差距（${relatedPlan.length}）`),
          h('ul', { style: { margin: 0, paddingLeft: '16px', display: 'grid', gap: '5px', fontSize: '12px' } },
            ...relatedPlan.slice(0, 3).map((p) => h('li', { key: p.id, title: p.why }, h('b', null, `[${p.priority}] `), p.title))))
      : null);
}

export function renderModelExplorer(input: ModelExplorerInput): React.ReactElement {
  const { model, params, catalogHref } = input;
  const selection = resolveModelSelection(model, params);
  const card = selection.selectedCard;

  const hrefWith = (patch: Readonly<Record<string, string | undefined>>): string => {
    const merged: Record<string, string | undefined> = { ...params, view: 'models', ...patch };
    return catalogHref(compactParams(merged));
  };

  const firstThemeId = input.projection.themes[0]?.id;
  const assetTarget = specAssetTarget(card, firstThemeId);
  const previewCanvas = assetTarget ? renderPreviewCanvas(input, assetTarget, card, hrefWith) : null;

  const selectedNode = input.graph?.nodes.find((n) => n.meta.layer === 'specification' && n.meta.ref.kind === card.kind && n.meta.ref.name === card.name);
  const modelPayload = selectedNode && typeof selectedNode.model === 'object' && selectedNode.model !== null
    ? (selectedNode.model as Record<string, unknown>)
    : null;
  const { target } = parseConfigsFromParams(params);

  // 配置试算链接保留当前已解析的有效选中参数（试算参数由区块自行生成，这里只补回 m* 选中上下文）。
  const switchCatalogHref: ModelOverviewHref = (nextParams) => {
    const preserved = compactParams({
      mLayer: selection.layer.id,
      mKind: selection.kindGroup ? selection.kindGroup.id : undefined,
      mSpec: modelSpecKey(card),
      mState: selection.stateFilter === 'all' ? undefined : selection.stateFilter,
    });
    return catalogHref(compactParams({ ...preserved, ...nextParams, view: 'models' }));
  };

  const canvasArea = previewCanvas ?? h('div', { 'data-model-canvas': '', 'data-canvas-mode': 'contract', style: { width: '100%', padding: '4px 0' } },
    renderContractDemo({
      card, model: modelPayload, themeTokens: input.projection.themes[0]?.tokens ?? [],
      switchTarget: target, params, presets: model.presets, hrefWith,
      ...(card.kind === 'Component'
        ? {
            componentSurface: input.projection.components.find((c) => c.id === card.name)?.publicSurface ?? [],
            componentStates: input.projection.components.find((c) => c.id === card.name)?.states.map((s) => s.name) ?? [],
          }
        : {}),
    }));

  return h('section', {
    className: 'kw-stack', 'data-live-models': '', 'data-model-explorer': '',
    'data-model-layer-active': selection.layer.id, 'data-model-spec-selected': modelSpecKey(card),
    style: { display: 'grid', gap: '12px', padding: '16px' },
  },
    h('header', { style: { display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', alignItems: 'center' } },
      h('div', null,
        h('h2', { className: 'kw-section-title', style: { margin: '0 0 4px' } }, '模型与配置'),
        h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '13px' } }, '按做产品的顺序认识每一项开发概念：上面选规范，中间看真实活预览或交互演示，下面换配置看骨架如何无缝重生成。')),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
        h('span', { className: 'aw-ov-chip is-muted', style: { fontSize: '12px', padding: '4px 10px' } },
          `规范落地 ${model.counts.readySpecs} / ${model.counts.totalSpecs} · 可用实现 ${model.counts.availableRealizations} · 预留位 ${model.counts.reservedRealizations}`),
        h('a', { href: catalogHref({ view: 'journey' }), className: 'kw-link', style: { fontSize: '12px' } }, '新手六步导览 →'))),

    renderCascadeControls(model, selection, hrefWith),

    h('section', {
      'data-model-section': 'pim-psm', 'aria-label': '规范预览与契约演示',
      style: { display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'stretch' },
    },
      h('div', { style: { flex: '1 1 620px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '12px' } },
        h('div', {
          style: {
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px',
            padding: '12px 16px', borderRadius: '10px',
            border: 'var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)', background: 'var(--kw-s-color-surface-panel)',
          },
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
            h('strong', { style: { fontSize: '17px', color: 'var(--kw-s-color-label-primary)' }, title: `模型标识：${card.refKey}` }, cleanSpecLabel(card.label)),
            statusBadge(card),
            h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, `${selection.layer.label} · ${selection.kindGroup ? selection.kindGroup.label : '全部子类'}`)),
          h('span', { 'data-tip': card.summary, style: { fontSize: '12px', color: 'var(--kw-s-color-label-tertiary)', cursor: 'help', borderBottom: '1px dotted var(--kw-s-color-border-l2)' } }, '技术摘要')),
        h('div', {
          style: {
            flex: 1, padding: '14px', borderRadius: '10px', minHeight: '420px', display: 'flex', alignItems: previewCanvas ? 'stretch' : 'flex-start', justifyContent: 'center',
            background: 'var(--kw-s-color-surface-sunken)', border: 'var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)',
          },
        }, canvasArea)),
      renderModelInspector(input, card, assetTarget, catalogHref)),

    renderSwitchPreviewSection({
      params,
      catalogHref: switchCatalogHref,
      focusDimensions: selection.kindGroup?.switchDimensions ?? [],
      ...(input.graph ? { graph: input.graph } : {}),
      ...(input.realizations ? { realizations: input.realizations } : {}),
    }),

    h('details', {
      'data-model-section': 'presets', open: selection.layer.id === 'archetype',
      style: { border: '1px solid var(--kw-s-color-border-l1)', borderRadius: '10px', padding: '10px 14px', background: 'var(--kw-s-color-surface-panel)' },
    },
      h('summary', { style: { cursor: 'pointer', fontSize: '13px', fontWeight: 600 } }, '怎么拼出一个完整应用：选型引擎（solveComposition）推演示例'),
      h('p', { className: 'kw-muted', style: { margin: '8px 0', fontSize: '12px' } }, '把业务画像交给真实约束求解引擎，结合模型规范与实现状态推导组合与理由。'),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '10px' } },
        ...model.presets.map((preset) => h('article', {
          key: preset.presetId, 'data-preset-id': preset.presetId,
          style: { border: '1px solid var(--kw-s-color-border-l1)', borderRadius: '8px', padding: '12px', display: 'grid', gap: '6px' },
        },
          h('strong', { style: { fontSize: '13px' } }, preset.question),
          h('div', { className: 'kw-muted', style: { fontSize: '12px' } }, `业务画像：${preset.businessProfile}`),
          h('div', { style: { fontSize: '12px' } }, h('b', null, preset.ok ? '推导组合：' : '推导结果：'), preset.chosenSummary),
          h('ul', { style: { margin: 0, paddingLeft: '18px', fontSize: '12px' } },
            preset.reasons.map((reason, idx) => h('li', { key: `${preset.presetId}-reason-${idx}` }, reason))))))),

    h('details', {
      'data-model-section': 'plan',
      style: { border: '1px solid var(--kw-s-color-border-l1)', borderRadius: '10px', padding: '10px 14px', background: 'var(--kw-s-color-surface-panel)' },
    },
      h('summary', { style: { cursor: 'pointer', fontSize: '13px', fontWeight: 600 } }, `代码向模型靠拢：完整差距清单（${model.plan.length} 项，未落地 ${model.counts.totalSpecs - model.counts.readySpecs} 个规范）`),
      h('p', { className: 'kw-muted', style: { fontSize: '12px', margin: '8px 0' } }, '凡是没有可用实现的规范，或已声明但未满足的实现差距，自动汇总成这份去重后的清单（不手工维护）。'),
      h('ol', { style: { margin: 0, paddingLeft: '20px', display: 'grid', gap: '6px' } },
        ...model.plan.map((item) => h('li', { key: item.id, 'data-plan-priority': item.priority, style: { fontSize: '12px' } },
          h('span', { className: 'kw-badge', style: { marginRight: '6px', fontSize: '11px' } }, `${item.priority} · ${item.actionKind}`),
          h('strong', null, item.title),
          h('div', { className: 'kw-muted' }, item.why))))));
}

/** 资产详情页反向挂的「模型身份卡」：标明该资产属于哪条模型规范，并一键跳回模型工作台。 */
export function renderModelIdentityCard(identity: AssetModelIdentity, catalogHref: ModelOverviewHref): React.ReactElement {
  return h('section', {
    'data-model-identity-card': '', 'data-identity-spec': identity.specKey,
    style: {
      display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px',
      padding: '12px 16px', borderRadius: '10px',
      border: 'var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)', background: 'var(--kw-s-color-surface-panel)',
    },
  },
    h('div', { style: { display: 'grid', gap: '4px', minWidth: 0, flex: '1 1 320px' } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
        h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, '模型身份：'),
        h('strong', { style: { fontSize: '14px' } }, `${identity.layerLabel} · ${identity.label}`),
        identity.state === 'ready'
          ? h('span', { className: 'aw-ov-chip is-ok' }, `已落地 · ${identity.availableCount} 可用${identity.reservedCount > 0 ? ` / ${identity.reservedCount} 预留` : ''}`)
          : h('span', { className: 'aw-ov-chip is-warn' }, '待落地 · 0 可用实现')),
      h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '12px' } }, identity.businessMeaning)),
    h('a', {
      href: catalogHref(identity.hrefParams), 'data-model-identity-link': '',
      style: {
        display: 'inline-flex', alignItems: 'center', padding: '7px 12px', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
        textDecoration: 'none', color: 'var(--kw-s-color-label-brand)', background: 'var(--kw-s-color-brand-soft)',
        border: '1px solid var(--kw-s-color-border-brand)',
      },
    }, '在「模型与配置」中查看与试算 →'));
}
