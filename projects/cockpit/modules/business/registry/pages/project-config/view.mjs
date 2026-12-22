import { view as appShellView } from '#platform/app-shell';
const { h } = appShellView;
import {
  btn, iconSvg, pageModel, stack, field, selectField, hiddenInput, csrf, formGrid,
  managedTable, badge, badgeTone, toText, dash,
} from '../../../../../shared/ui/kit.mjs';

export default function view(ctx) {
  const projects = ctx.db.list('projects');
  const pid = String(ctx.query.project ?? '');
  const project = projects.find((p) => p.id === pid) || projects[0] || null;
  const canWrite = ctx.can('write', 'business');
  const back = btn('返回项目表', { variant: 'ghost', href: '/cockpit/business/registry/projects', icon: 'arrow-left' });
  if (!project) {
    return pageModel(ctx, { title: '项目配置', desc: '还没有项目可配置。', actions: [back], children: stack([h('div', { class: 'hs-empty' }, [iconSvg('folder', 'lg', 'tertiary'), h('div', { class: 'hs-empty-title' }, '还没有项目')])]) });
  }
  const ledger = ctx.db.list('ledger').filter((l) => l.projectId === project.id);
  const artifacts = ctx.db.list('artifacts').filter((a) => a.projectId === project.id);
  const categories = ctx.db.list('categories');
  const cName = (id) => categories.find((c) => c.id === id)?.name ?? '未分类';
  const canEdit = canWrite;

  const switcher = h('span', { class: 'hs-input hs-select hs-select-auto', 'data-size': 'md', style: 'width:auto;min-width:160px' },
    h('select', { class: 'hs-input-el hs-select-el', 'data-project-select': '1', 'data-route': ctx.page.route, 'aria-label': '切换项目' },
      projects.map((p) => h('option', { value: p.id, selected: p.id === project.id }, p.name))));

  const tabs = h('div', { class: 'hs-view-bar' }, [
    h('div', { class: 'hs-tabs hs-view-bar-tabs' }, h('div', { class: 'hs-tabs-list', role: 'tablist' }, [
      h('button', { type: 'button', role: 'tab', class: 'hs-tabs-trigger', 'aria-selected': 'true', 'data-selected': '1' }, `工作协作（${ledger.length}）`),
      h('button', { type: 'button', role: 'tab', class: 'hs-tabs-trigger', 'aria-selected': 'false' }, `服务与配置（${artifacts.length + 1}）`),
    ])),
  ]);

  const editorCard = h('section', { class: 'hs-dash-card' }, [
    h('h2', { class: 'hs-dash-card-title' }, `当前状态 · ${project.name}`),
    h('dl', { class: 'hs-dash-kv' }, [
      h('dt', {}, '项目标识'), h('dd', {}, project.id),
      h('dt', {}, '仓库地址'), h('dd', {}, project.repo || '—'),
      h('dt', {}, '当前状态'), h('dd', {}, project.status || '—'),
      h('dt', {}, '项目进度'), h('dd', {}, `${Number(project.progress || 0)}%`),
      h('dt', {}, '负责人'), h('dd', {}, project.owner || '—'),
      h('dt', {}, '一句话简介'), h('dd', {}, project.summary || '—'),
    ]),
  ]);

  const formCard = canEdit ? h('section', { class: 'hs-dash-card' }, [
    h('h2', { class: 'hs-dash-card-title' }, '更新当前状态'),
    h('form', { method: 'post', action: ctx.page.route, class: 'hs-form' }, [
      csrf(ctx), hiddenInput('_action', 'projects.save'), hiddenInput('id', project.id), hiddenInput('_next', `${ctx.page.route}?project=${encodeURIComponent(project.id)}`),
      formGrid([
        field({ label: '项目名称', name: 'name', value: project.name, required: true }),
        field({ label: '负责人', name: 'owner', value: project.owner ?? '' }),
        selectField({ label: '状态', name: 'status', value: project.status ?? '规划中', options: ['规划中', '进行中', '已交付', '暂停'].map((v) => ({ value: v, label: v })) }),
        field({ label: '进度（0-100）', name: 'progress', type: 'number', value: project.progress ?? 0, attrs: { min: 0, max: 100 } }),
        field({ label: '源码位置', name: 'repo', value: project.repo ?? '' }),
        field({ label: '项目编码', name: 'code', value: project.code ?? '' }),
      ], 2),
      field({ label: '项目说明', name: 'summary', value: project.summary ?? '', textarea: true }),
      h('div', { class: 'hs-dialog-footer' }, [btn('保存配置', { variant: 'primary', type: 'submit', icon: 'save' })]),
    ]),
  ]) : null;

  const ledgerRows = ledger.map((l) => ({ ...l, at: l.date, category: cName(l.categoryId), summary: l.title, status: l.direction, amount: `¥${Number(l.amount || 0).toFixed(2)}` }));
  const ledgerCols = [
    { key: 'at', title: '时间', widthVar: '--hs-c-table-col-datetime', render: (r) => toText(r.at) },
    { key: 'category', title: '类别', widthVar: '--hs-c-table-col-name-sm', render: (r) => toText(r.category) },
    { key: 'summary', title: '摘要', render: (r) => toText(r.summary) },
    { key: 'status', title: '状态', widthVar: '--hs-c-table-col-tag-sm', align: 'center', render: (r) => badge(r.status, badgeTone[r.status] || 'neutral') },
    { key: 'amount', title: '金额', widthVar: '--hs-c-table-col-amount', align: 'right', render: (r) => toText(r.amount) },
  ];
  const artifactRows = artifacts.map((a) => ({ ...a, verdict: a.status || '草稿' }));
  const artifactCols = [
    { key: 'name', title: '名称', render: (r) => toText(r.name) },
    { key: 'version', title: '版本', widthVar: '--hs-c-table-col-text-sm', muted: true, render: (r) => toText(r.version || '—') },
    { key: 'kind', title: '类型', widthVar: '--hs-c-table-col-name-sm', muted: true, render: (r) => toText(r.kind || '—') },
    { key: 'verdict', title: '判定', widthVar: '--hs-c-table-col-tag-sm', render: (r) => badge(r.verdict, badgeTone[r.verdict] || 'neutral') },
    { key: 'path', title: '来源', widthVar: '--hs-c-table-col-text-lg', muted: true, mono: true, render: (r) => toText(r.path || '—') },
  ];

  return pageModel(ctx, {
    title: `项目工作台 · ${project.name}`,
    desc: `项目标识：${project.id} · 仓库：${project.repo || '—'}。凭据/服务只归本项目；工作协作记录谁在做什么、下一步是什么。`,
    actions: [switcher, back],
    children: stack([
      tabs,
      editorCard,
      formCard,
      h('div', { class: 'hs-dash-card-title' }, `进展记录 · ${ledger.length}`),
      managedTable({ id: 'proj-ledger', rows: ledgerRows, columns: ledgerCols, rowKey: (r) => r.id, showSearch: false, exportName: 'ledger.csv', pageSize: 20, minWidth: 720, emptyTitle: '本项目暂无流水', emptyIcon: 'credit-card' }),
      h('div', { class: 'hs-dash-card-title' }, `交付物 · ${artifacts.length}`),
      managedTable({ id: 'proj-artifacts', rows: artifactRows, columns: artifactCols, rowKey: (r) => r.id, showSearch: false, exportName: 'artifacts.csv', pageSize: 20, minWidth: 720, emptyTitle: '本项目暂无交付物', emptyIcon: 'package' }),
    ]),
  });
}
