import { h } from '#a01';
import {
  pageHead, card, stat, btnLink, submitBtn, statusBadge, field, selectField, form, table, money,
  csrfInput, hiddenInput, dateShort,
} from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  const projects = ctx.db.list('projects');
  const categories = ctx.db.list('categories');
  const canWrite = ctx.can('write', 'business');
  const projectFilter = String(ctx.query.project ?? '');
  const all = ctx.db.list('ledger').sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const rowsData = projectFilter ? all.filter((l) => l.projectId === projectFilter) : all;
  const income = rowsData.filter((l) => l.direction === '收入').reduce((s, l) => s + Number(l.amount || 0), 0);
  const expense = rowsData.filter((l) => l.direction === '支出').reduce((s, l) => s + Number(l.amount || 0), 0);
  const pName = (id) => projects.find((p) => p.id === id)?.name ?? '未归属';
  const cName = (id) => categories.find((c) => c.id === id)?.name ?? '未分类';

  const filterForm = h('form', { method: 'get', action: ctx.page.route, class: 'app-actions' }, [
    h('select', { class: 'app-select', name: 'project', 'data-autosubmit': '1', style: { width: '180px' } }, [
      h('option', { value: '' }, '全部项目'),
      ...projects.map((p) => h('option', { value: p.id, selected: p.id === projectFilter }, p.name)),
    ]),
  ]);

  const addForm = canWrite
    ? card({
        title: '记一笔流水',
        body: form({
          action: ctx.page.route,
          ctx,
          children: [
            hiddenInput('_action', 'ledger.save'),
            h('div', { class: 'app-form-row-3' }, [
              field({ label: '摘要', name: 'title', required: true, placeholder: '例如：驾驶舱二期交付' }),
              selectField({ label: '收支', name: 'direction', value: '收入', options: [{ value: '收入', label: '收入' }, { value: '支出', label: '支出' }] }),
              field({ label: '金额', name: 'amount', type: 'number', required: true, attrs: { min: 0.01, step: '0.01' }, placeholder: '0.00' }),
            ]),
            h('div', { class: 'app-form-row-3' }, [
              selectField({ label: '所属项目', name: 'projectId', required: true, options: projects.map((p) => ({ value: p.id, label: p.name })), empty: '请选择项目' }),
              selectField({ label: '类别', name: 'categoryId', options: categories.map((c) => ({ value: c.id, label: c.name })), empty: '未分类' }),
              field({ label: '日期', name: 'date', type: 'date', value: new Date().toISOString().slice(0, 10) }),
            ]),
            field({ label: '备注', name: 'note', placeholder: '可选' }),
            h('div', { class: 'app-actions' }, [submitBtn('保存流水', { variant: 'primary', iconName: 'save' })]),
          ],
        }),
      })
    : null;

  const rows = rowsData.map((l) => [
    dateShort(l.date),
    h('div', {}, [h('div', { style: { fontWeight: 600 } }, l.title), l.note ? h('div', { class: 'app-card-sub' }, l.note) : null]),
    pName(l.projectId),
    h('span', { class: 'app-tag' }, cName(l.categoryId)),
    statusBadge(l.direction),
    h('span', { style: { fontWeight: 600, color: l.direction === '收入' ? '#1f7a4c' : '#b91c1c' } }, `${l.direction === '收入' ? '+' : '-'} ${money(l.amount)}`),
    h('div', { class: 'app-table-actions' }, [
      canWrite
        ? h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
            csrfInput(ctx),
            hiddenInput('_action', 'ledger.remove'),
            hiddenInput('id', l.id),
            hiddenInput('_next', ctx.page.route),
            submitBtn('删除', { variant: 'ghost', size: 'sm', confirm: `确定删除流水「${l.title}」？` }),
          ])
        : null,
    ]),
  ]);

  return h('div', { class: 'app-page' }, [
    pageHead('流水台账', '按项目过滤的收支记录；增删改走表单同源提交，每次写入记审计。', [btnLink('/cockpit/business/registry/categories', '管理类别', { variant: 'ghost' })]),
    h('div', { class: 'app-stats' }, [
      stat('筛选收入', money(income), `${rowsData.filter((l) => l.direction === '收入').length} 笔`),
      stat('筛选支出', money(expense), `${rowsData.filter((l) => l.direction === '支出').length} 笔`),
      stat('净额', money(income - expense), projectFilter ? `项目：${pName(projectFilter)}` : '全部项目'),
      stat('流水条数', rowsData.length, `共 ${all.length} 条`),
    ]),
    card({ title: '按项目筛选', body: filterForm }),
    addForm,
    card({
      title: '流水列表',
      sub: `当前 ${rowsData.length} 条`,
      body: table({ headers: ['日期', '摘要', '项目', '类别', '收支', { label: '金额', right: true }, { label: '操作', right: true }], rows, empty: '暂无流水记录' }),
    }),
  ]);
}