/** 平台活模型视图：只消费 `projectLiveModelOverview` 预计算好的纯数据，展示 PIM→PSM 挂接、预设选型推导与整改 Plan 看板。 */
import * as React from 'react';
import type { LiveModelOverview, LiveModelSpecCard } from '../../model/live-model-overview.ts';
import type { ModelGraph } from '../../model/shared/index.ts';
import type { ModelRealizationEntry } from '../../public/contracts/model-system/src/index.ts';
import { renderSwitchPreviewSection } from './models-switch-preview.ts';

const h = React.createElement;

export type ModelOverviewHref = (params: Readonly<Record<string, string>>) => string;

function renderSpecCard(card: LiveModelSpecCard): React.ReactElement {
  return h('article', {
    key: card.refKey,
    'data-spec-ref': card.refKey,
    'data-spec-state': card.state,
    title: `${card.businessMeaning}\n\n什么时候用：${card.useWhen}`,
    style: {
      border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '8px', padding: '10px 12px',
      display: 'grid', gap: '6px', alignContent: 'start',
    },
  },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' } },
      h('strong', { style: { fontSize: '13px' } }, card.label),
      h('span', { className: 'kw-badge', style: { fontSize: '11px', whiteSpace: 'nowrap' } },
        card.state === 'ready' ? `已落地（${card.availableCount} 可用）` : '待落地（0 可用实现）')),
    h('p', { style: { margin: 0, fontSize: '12px' } }, card.businessMeaning),
    h('div', { className: 'kw-muted', style: { fontSize: '11px' } }, `${card.summary} · 概念 id：${card.name}`),
    card.realizations.length > 0
      ? h('ul', { style: { margin: '4px 0 0', padding: 0, listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: '6px' } },
          card.realizations.map((r) => h('li', { key: r.refKey, title: r.label },
            h('span', {
              'data-impl-status': r.status,
              style: {
                fontSize: '11px', padding: '2px 6px', borderRadius: '4px',
                border: '1px solid var(--kw-color-border, #d0d5dd)',
                opacity: r.status === 'available' ? 1 : 0.7,
              },
            }, `${r.status === 'available' ? '可用' : r.status === 'reserved' ? '预留' : r.status} · ${r.name}`))))
      : h('div', { className: 'kw-muted', style: { fontSize: '11px' } }, '实现层还没有为它建任何实现位'),
  );
}

export function renderLiveModelOverview(
  model: LiveModelOverview,
  catalogHref: ModelOverviewHref,
  params: Readonly<Record<string, string>> = {},
  switchExtras: { graph?: ModelGraph; realizations?: readonly ModelRealizationEntry[] } = {},
): React.ReactElement {
  const p1Count = model.plan.filter((p) => p.priority === 'P1').length;
  return h('section', {
    className: 'kw-stack', 'data-live-models': '',
    style: { display: 'grid', gap: 'var(--kw-space-4, 16px)', padding: 'var(--kw-space-4, 16px)' },
  },
    h('header', { style: { display: 'grid', gap: '8px' } },
      h('h2', { className: 'kw-section-title' }, model.title),
      h('p', { className: 'kw-muted' }, model.subtitle),
      h('nav', { 'aria-label': '模型与主线视图切换', style: { display: 'flex', gap: '12px', flexWrap: 'wrap' } },
        h('a', { href: catalogHref({ view: 'models' }), 'aria-current': 'page' }, '平台活模型（PIM → PSM）'),
        h('a', { href: catalogHref({ view: 'journey' }) }, '切换到开发主线（六步教学顺序）'))),

    // KPI 概览：全部来自模型图实时统计
    h('section', { 'aria-label': '模型总体概览', 'data-model-kpis': '', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' } },
      ...([
        ['规范概念（PIM）', String(model.counts.totalSpecs), '平台立住的标准定义总数'],
        ['代码实现位（PSM）', String(model.counts.realizationNodes), '仓库里真实扫描到的实现节点'],
        ['可用实现', String(model.counts.availableRealizations), '状态为 available、代码可跑的实现'],
        ['预留未实现位', String(model.counts.reservedRealizations), '状态为 reserved，选中应报未就绪'],
        ['已有可用实现的规范', `${model.counts.readySpecs} / ${model.counts.totalSpecs}`, '规范有可用代码落地才算真正可用'],
        ['整改计划项', String(model.counts.planItemCount), `其中 P1 优先项 ${p1Count} 个`],
      ] as const).map(([title, value, hint]) => h('div', {
        key: title, style: { border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '8px', padding: '10px 12px' },
      },
        h('div', { className: 'kw-muted', style: { fontSize: '12px' } }, title),
        h('div', { style: { fontSize: '20px', fontWeight: 600, margin: '4px 0' } }, value),
        h('div', { className: 'kw-muted', style: { fontSize: '11px' } }, hint)))),

    renderSwitchPreviewSection({
      params,
      catalogHref,
      ...(switchExtras.graph ? { graph: switchExtras.graph } : {}),
      ...(switchExtras.realizations ? { realizations: switchExtras.realizations } : {}),
    }),

    // 选型推导预设：solveComposition 的真实输入输出
    h('section', { 'aria-label': '组合选型推演', 'data-model-section': 'presets', style: { display: 'grid', gap: '10px' } },
      h('h3', { className: 'kw-section-title' }, '怎么拼出一个完整应用：选型引擎（solveComposition）推演示例'),
      h('p', { className: 'kw-muted', style: { margin: 0 } }, '下面每张卡片把一组业务选择（给谁用、开不开公网、要哪种渲染形态）交给真实约束求解引擎，引擎结合上图规范与实现状态推导出组合和理由。'),
      ...model.presets.map((preset) => h('article', {
        key: preset.presetId, 'data-preset-id': preset.presetId,
        style: { border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '8px', padding: '12px', display: 'grid', gap: '6px' },
      },
        h('strong', null, preset.question),
        h('div', { className: 'kw-muted', style: { fontSize: '12px' } }, `业务画像：${preset.businessProfile}`),
        h('div', { style: { fontSize: '12px' } }, h('b', null, preset.ok ? '推导组合：' : '推导结果：'), preset.chosenSummary),
        h('ul', { style: { margin: 0, paddingLeft: '18px', fontSize: '12px' } },
          preset.reasons.map((reason, idx) => h('li', { key: `${preset.presetId}-reason-${idx}` }, reason))),
        preset.warnings.length > 0 ? h('ul', { style: { margin: 0, paddingLeft: '18px', fontSize: '12px', color: 'var(--kw-color-warning, #b54708)' } },
          preset.warnings.map((w, idx) => h('li', { key: `${preset.presetId}-warn-${idx}` }, `提醒：${w}`))) : null,
        preset.planTitles.length > 0 ? h('div', { className: 'kw-muted', style: { fontSize: '12px' } },
          `推导同时识别出 ${preset.planTitles.length} 项实现差距，已汇入下方整改 Plan（例：${preset.planTitles[0]}）`) : null))),

    // PIM → PSM 分层明细
    h('section', { 'aria-label': '规范与实现挂接明细', 'data-model-section': 'pim-psm', style: { display: 'grid', gap: '12px' } },
      h('h3', { className: 'kw-section-title' }, '每一项开发概念代表什么？它的代码实现现在落地了吗？'),
      ...model.kindSections.map((section, idx) => h('article', {
        key: `${section.group}-${section.kind}`, 'data-model-kind': section.kind, 'data-model-group': section.group,
        style: { border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '8px', padding: '12px', display: 'grid', gap: '8px' },
      },
        idx === 0 || model.kindSections[idx - 1]!.group !== section.group
          ? h('h4', { style: { margin: 0, fontSize: '14px', color: 'var(--kw-color-text-muted, #475467)' } }, section.groupTitle)
          : null,
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
          h('strong', null, `${section.kindTitle}（${section.kind}）`),
          h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, `${section.readySpecs} / ${section.specTotal} 个规范已有可用实现`)),
        h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '12px' } }, section.teaching),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: '10px' } },
          section.cards.map((card) => renderSpecCard(card)))))),

    // 统一差距 Plan 看板
    h('section', { 'aria-label': '模型差距整改计划', 'data-model-section': 'plan', style: { display: 'grid', gap: '8px' } },
      h('h3', { className: 'kw-section-title' }, `代码向模型靠拢：统一整改 Plan 看板（共 ${model.plan.length} 项，P1 优先 ${p1Count} 项）`),
      h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '12px' } }, '凡是没有可用实现的规范，或已声明但尚未满足的实现差距，都会自动汇总成一份不重复的计划清单（PlanItem），供平台按领域持续推进。'),
      h('ol', { style: { margin: 0, paddingLeft: '20px', display: 'grid', gap: '6px' } },
        model.plan.map((item) => h('li', { key: item.id, 'data-plan-priority': item.priority },
          h('span', { className: 'kw-badge', style: { marginRight: '6px', fontSize: '11px' } }, `${item.priority} · ${item.actionKind}`),
          h('strong', { style: { fontSize: '12px' } }, item.title),
          h('div', { className: 'kw-muted', style: { fontSize: '12px' } }, item.why))))),
  );
}
