import { view as appShellView } from '#platform/app-shell';
const { h, Tabs, Select } = appShellView;
import {
  btn, stack, field, selectField, hiddenInput, csrf, dialog,
  managedTable, badge, toText, toText as txt, pageModel,
} from '../../../../../shared/ui/kit.mjs';

const ROUTE = '/cockpit/business/registry/ledger';

export default function view(ctx) {
  const projects = ctx.db.list('projects');
  const categories = ctx.db.list('categories');
  const projectFilter = String(ctx.query.project ?? '');
  const all = ctx.db.list('ledger').slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const rowsData = projectFilter ? all.filter((l) => l.projectId === projectFilter) : all;
  const canWrite = ctx.can('write', 'business');
  const pName = (id) => projects.find((p) => p.id === id)?.name ?? id ?? '—';
  const cName = (id) => categories.find((c) => c.id === id)?.name ?? '未分类';

  const rows = rowsData.map((l) => ({
    ...l,
    at: l.at ?? `${l.date}T09:00:00`,
    categoryName: cName(l.categoryId),
    subject: l.subject && l.subject !== 'global' ? pName(l.projectId) : (l.projectId ? pName(l.projectId) : '—'),
    summary: l.title || l.summary || '—',
    content: l.note || l.content || '',
    status: l.status || (l.direction === '支出' ? 'open' : 'done'),
    by: l.by || l.owner || '管理员',
  }));
  const statusText = (s) => (s === 'open' ? '待办' : s === 'doing' ? '处理中' : s === 'done' ? '完成' : '—');
  const fmtAt = (iso) => {
    if (!iso) return '—';
    const d = String(iso);
    return `${d.slice(5, 7)}-${d.slice(8, 10)} ${d.slice(11, 16)}`;
  };

  const columns = [
    { key: 'at', title: '时间', widthVar: '--hs-c-table-col-datetime', sortable: true, render: (r) => fmtAt(r.at), text: (r) => r.at },
    { key: 'category', title: '类别', widthVar: '--hs-c-table-col-name-sm', sortable: true, render: (r) => toText(r.categoryName), text: (r) => r.categoryName },
    { key: 'subject', title: '主体', widthVar: '--hs-c-table-col-text-sm', muted: true, sortable: true, render: (r) => toText(r.subject), text: (r) => r.subject },
    { key: 'summary', title: '摘要', sortable: true, render: (r) => toText(r.summary), text: (r) => r.summary + ' ' + r.content },
    { key: 'status', title: '状态', widthVar: '--hs-c-table-col-tag-sm', align: 'center', sortable: true, render: (r) => badge(statusText(r.status), r.status === 'done' ? 'success' : r.status === 'doing' ? 'brand' : r.status === 'open' ? 'warn' : 'neutral'), text: (r) => statusText(r.status) },
    { key: 'by', title: '登记者', widthVar: '--hs-c-table-col-name-sm', muted: true, sortable: true, render: (r) => toText(r.by), text: (r) => r.by },
  ];

  const projectSelect = h('form', { method: 'get', action: ROUTE, class: 'app-inline-filter', 'data-autosubmit': '1' }, [
    Select({
      id: 'ledger-project-filter', name: 'project', size: 'md', 'aria-label': '选择项目',
      value: projectFilter,
      options: [{ value: '', label: '全部项目' }, ...projects.map((p) => ({ value: p.id, label: p.name }))],
    }),
    h('noscript', {}, btn('切换项目', { variant: 'secondary', size: 'sm', type: 'submit' })),
  ]);
  const filterBar = h('div', { class: 'hs-view-bar' }, [projectSelect]);

  const createDialog = dialog({
    id: 'ledger-create', title: '登记一条信息流水',
    description: '流水按登记时间追加；类别必须已登记，未知类别会被程序护栏拒绝。',
    children: [
      field({ label: '主体', name: 'subject', placeholder: '项目 id / 会话标识，留空 = 全局' }),
      field({ label: '摘要（一句话）', name: 'title', required: true, placeholder: '例如：驾驶舱二期交付' }),
      field({ label: '内容', name: 'note', textarea: true, placeholder: '细节、出处、备注均可；可留空' }),
      h('div', { class: 'hs-form-grid is-cols-2' }, [
        selectField({ label: '所属项目', name: 'projectId', required: true, options: projects.map((p) => ({ value: p.id, label: p.name })), empty: '请选择项目', value: projectFilter }),
        selectField({ label: '类别', name: 'categoryId', options: categories.map((c) => ({ value: c.id, label: c.name })), empty: '未分类' }),
        selectField({ label: '收支', name: 'direction', value: '收入', options: [{ value: '收入', label: '收入' }, { value: '支出', label: '支出' }] }),
        field({ label: '金额', name: 'amount', type: 'number', required: true, placeholder: '0.00', attrs: { min: '0.01', step: '0.01' } }),
        field({ label: '日期', name: 'date', type: 'date', value: new Date().toISOString().slice(0, 10) }),
      ]),
      hiddenInput('_action', 'ledger.save'),
    ],
    submitText: '登记流水', cancelText: '取消', formAction: ROUTE, ctx, next: projectFilter ? `${ROUTE}?project=${encodeURIComponent(projectFilter)}` : ROUTE,
  });

  const toolbarActions = canWrite ? [btn('登记一条', { variant: 'primary', dialog: 'ledger-create' })] : [];
  const tableFor = (id, subset, emptyTitle) => managedTable({
    id, rows: subset, columns, rowKey: (r) => r.id, searchPlaceholder: '搜索流水（摘要 / 内容）', exportName: id + '.csv', pageSize: 20, minWidth: 880,
    emptyTitle, emptyDesc: '点击「登记一条」记录第一笔；登记前需要先有项目和类别。', emptyIcon: 'credit-card',
    emptyAction: canWrite ? btn('登记一条', { variant: 'primary', dialog: 'ledger-create' }) : null,
    toolbarActions,
  });
  const activeRows = rows.filter((r) => r.status !== 'done');
  const doneRows = rows.filter((r) => r.status === 'done');
  const tabs = Tabs({
    label: '流水状态视图',
    tabs: [
      { id: 'ledger-all', label: `全部（${rows.length}）`, panel: tableFor('ledger-all', rows, '还没有流水记录') },
      { id: 'ledger-active', label: `未完成（${activeRows.length}）`, panel: tableFor('ledger-active', activeRows, '没有未完成的流水') },
      { id: 'ledger-done', label: `已完成（${doneRows.length}）`, panel: tableFor('ledger-done', doneRows, '还没有已完成的流水') },
    ],
  });
  return pageModel(ctx, {
    title: '流水台账', desc: '先选项目，再按类别、状态或关键词查找流水；点开一行可看详情并追加跟进。',
    children: stack([filterBar, tabs]),
    dialogs: [createDialog],
  });
}
