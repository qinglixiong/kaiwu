import { view as appShellView } from '#platform/app-shell';
const { h } = appShellView;
import {
  btn, iconBtn, listPageModel, stack, field, selectField, hiddenInput, csrf, dialog,
  managedTable, badge, badgeTone, toText,
} from '../../../../../shared/ui/kit.mjs';

const ROUTE = '/cockpit/business/registry/artifacts';

export default function view(ctx) {
  const artifacts = ctx.db.list('artifacts');
  const projects = ctx.db.list('projects');
  const canWrite = ctx.can('write', 'business');
  const projectFilter = String(ctx.query.project ?? '');
  const rowsData = projectFilter ? artifacts.filter((a) => a.projectId === projectFilter) : artifacts;
  const pName = (id) => projects.find((p) => p.id === id)?.name ?? '未归属';
  const verdictText = (s) => ({ 已发布: '通过', 已完成: '通过', 草稿: '待判定', 已归档: '归档' }[s] || s || '—');
  const verdictTone = (s) => ({ 已发布: 'success', 已完成: 'success', 草稿: 'warn', 已归档: 'neutral' }[s] || 'neutral');

  const rows = rowsData.map((a) => ({
    ...a,
    role: a.role || pName(a.projectId),
    type: a.kind || '交付包',
    summary: `${a.name}${a.version ? ` · ${a.version}` : ''}${a.note ? ` — ${a.note}` : ''}`,
    verdict: a.status || '草稿',
    source: a.path || '—',
  }));

  const columns = [
    { key: 'role', title: '角色', widthVar: '--hs-c-table-col-name-md', render: (r) => toText(r.role), text: (r) => r.role },
    { key: 'type', title: '类型', widthVar: '--hs-c-table-col-name-sm', muted: true, render: (r) => toText(r.type), text: (r) => r.type },
    { key: 'summary', title: '摘要', muted: true, render: (r) => toText(r.summary), text: (r) => r.summary },
    { key: 'verdict', title: '判定', widthVar: '--hs-c-table-col-tag-md', render: (r) => badge(verdictText(r.verdict), verdictTone(r.verdict)), text: (r) => verdictText(r.verdict) },
    { key: 'source', title: '来源', widthVar: '--hs-c-table-col-text-lg', muted: true, mono: true, render: (r) => toText(r.source), text: (r) => r.source },
    { key: 'actions', title: '', widthPx: 64, align: 'right', render: (r) => btn('回放', { variant: 'ghost', attrs: { 'data-dialog-open': `replay-${r.id}` } }) },
  ];

  const replayDialogs = rows.map((r) => dialog({
    id: `replay-${r.id}`, title: `回放链 · ${r.role}`,
    description: `源头 → 当前，共 1 条。`,
    children: [h('div', { class: 'hs-dash-chain' }, h('div', { class: 'hs-dash-chain-item' }, [
      h('div', { class: 'hs-dash-chain-meta' }, [h('strong', {}, toText(r.name)), badge(r.type, 'neutral'), badge(verdictText(r.verdict), verdictTone(r.verdict))]),
      h('p', { class: 'hs-dash-muted-note' }, toText(r.note || r.summary)),
      h('code', { class: 'hs-dash-muted-note' }, toText(r.path || '—')),
    ]))],
    submitText: '关闭', cancelText: '关闭', ctx,
  }));

  const createDialog = dialog({
    id: 'artifact-create', title: '登记交付物',
    description: '专家角色产出后，在这里登记交付物、判定和来源路径。',
    children: [
      h('div', { class: 'hs-form-grid is-cols-2' }, [
        field({ label: '交付物名称', name: 'name', required: true, placeholder: '例如：统一装配运行时' }),
        selectField({ label: '所属项目', name: 'projectId', required: true, options: projects.map((p) => ({ value: p.id, label: p.name })), empty: '请选择项目', value: projectFilter }),
        field({ label: '版本', name: 'version', value: 'v0.1.0' }),
        selectField({ label: '类型', name: 'kind', value: '交付包', options: ['交付包', '设计', '页面', '文档'].map((v) => ({ value: v, label: v })) }),
        selectField({ label: '判定', name: 'status', value: '草稿', options: ['草稿', '已完成', '已发布', '已归档'].map((v) => ({ value: v, label: v })) }),
        field({ label: '存放路径', name: 'path', placeholder: 'output/cockpit 或 projects/<id>' }),
      ]),
      field({ label: '说明', name: 'note', placeholder: '可选' }),
      hiddenInput('_action', 'artifacts.save'),
    ],
    submitText: '登记交付物', formAction: ROUTE, ctx,
  });

  // 刷新按钮按原页面用次按钮（link reload）
  const refreshBtn = btn('刷新', { variant: 'secondary', icon: 'refresh', href: ROUTE + (projectFilter ? `?project=${encodeURIComponent(projectFilter)}` : '') });
  const addBtn = canWrite ? btn('登记交付物', { variant: 'primary', attrs: { 'data-dialog-open': 'artifact-create' } }) : null;
  return listPageModel(ctx, {
    title: '交付物回放', desc: '查看专家角色产出的交付物与终审判定；点「回放」沿来源链还原它是怎么做出来的。',
    rows, columns, rowKey: (r) => r.id, searchPlaceholder: '搜索角色 / 摘要 / 来源', exportName: 'artifacts.csv', pageSize: 20, minWidth: 960,
    emptyTitle: '还没有交付物', emptyDesc: '专家角色产出后，会登记在这里；之后可以沿回放链查看它的来源。', emptyIcon: 'package',
    toolbarActions: [addBtn, refreshBtn].filter(Boolean),
    dialogs: [createDialog, ...replayDialogs],
  });
}
