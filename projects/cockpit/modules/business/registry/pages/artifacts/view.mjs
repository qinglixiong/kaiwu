import { h } from '#a01';
import {
  pageHead, card, btnLink, submitBtn, statusBadge, field, selectField, form, table,
  csrfInput, hiddenInput, dateShort,
} from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  const artifacts = ctx.db.list('artifacts');
  const projects = ctx.db.list('projects');
  const canWrite = ctx.can('write', 'business');
  const projectFilter = String(ctx.query.project ?? '');
  const rowsData = projectFilter ? artifacts.filter((a) => a.projectId === projectFilter) : artifacts;
  const editId = String(ctx.query.edit ?? '');
  const editing = editId ? artifacts.find((a) => a.id === editId) : null;
  const showForm = canWrite && (ctx.query.new === '1' || Boolean(editing));
  const pName = (id) => projects.find((p) => p.id === id)?.name ?? '未归属';

  const formCard = showForm
    ? card({
        title: editing ? `编辑交付物：${editing.name}` : '登记交付物',
        actions: [btnLink(ctx.page.route, '取消', { variant: 'ghost' })],
        body: form({
          action: ctx.page.route,
          ctx,
          children: [
            hiddenInput('_action', 'artifacts.save'),
            hiddenInput('id', editing ? editing.id : ''),
            h('div', { class: 'app-form-row' }, [
              field({ label: '交付物名称', name: 'name', value: editing?.name ?? '', required: true, placeholder: '例如：统一装配运行时' }),
              selectField({ label: '所属项目', name: 'projectId', value: editing?.projectId ?? '', required: true, options: projects.map((p) => ({ value: p.id, label: p.name })), empty: '请选择项目' }),
            ]),
            h('div', { class: 'app-form-row-3' }, [
              field({ label: '版本', name: 'version', value: editing?.version ?? 'v0.1.0' }),
              selectField({ label: '类型', name: 'kind', value: editing?.kind ?? '交付包', options: ['交付包', '设计', '页面', '文档'].map((v) => ({ value: v, label: v })) }),
              selectField({ label: '状态', name: 'status', value: editing?.status ?? '草稿', options: ['草稿', '已完成', '已发布', '已归档'].map((v) => ({ value: v, label: v })) }),
            ]),
            field({ label: '存放路径', name: 'path', value: editing?.path ?? '', placeholder: 'output/cockpit 或 projects/<id>' }),
            field({ label: '说明', name: 'note', value: editing?.note ?? '', placeholder: '可选' }),
            h('div', { class: 'app-actions' }, [submitBtn(editing ? '保存修改' : '登记交付物', { variant: 'primary', iconName: 'save' })]),
          ],
        }),
      })
    : null;

  const filter = h('form', { method: 'get', action: ctx.page.route, class: 'app-actions' }, [
    h('select', { class: 'app-select', name: 'project', 'data-autosubmit': '1', style: { width: '180px' } }, [
      h('option', { value: '' }, '全部项目'),
      ...projects.map((p) => h('option', { value: p.id, selected: p.id === projectFilter }, p.name)),
    ]),
  ]);

  const rows = rowsData.map((a) => [
    h('div', {}, [h('div', { style: { fontWeight: 600 } }, a.name), a.note ? h('div', { class: 'app-card-sub' }, a.note) : null]),
    pName(a.projectId),
    h('span', { class: 'app-tag' }, a.version || '—'),
    a.kind || '—',
    statusBadge(a.status),
    h('span', { class: 'app-card-sub' }, a.path || '—'),
    dateShort(a.updatedAt),
    h('div', { class: 'app-table-actions' }, [
      canWrite ? btnLink(`${ctx.page.route}?edit=${a.id}`, '编辑', { variant: 'ghost', size: 'sm' }) : null,
      canWrite
        ? h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
            csrfInput(ctx), hiddenInput('_action', 'artifacts.remove'), hiddenInput('id', a.id), hiddenInput('_next', ctx.page.route),
            submitBtn('删除', { variant: 'ghost', size: 'sm', confirm: `确定删除交付物「${a.name}」？` }),
          ])
        : null,
    ]),
  ]);

  return h('div', { class: 'app-page' }, [
    pageHead('交付物回放', '各项目交付产物登记与版本追溯。', [
      canWrite ? btnLink(`${ctx.page.route}?new=1`, '登记交付物', { variant: 'primary', iconName: 'plus' }) : null,
    ]),
    card({ title: '按项目筛选', body: filter }),
    formCard,
    card({ title: '交付物列表', sub: `当前 ${rowsData.length} 条`, body: table({ headers: ['交付物', '项目', '版本', '类型', '状态', '路径', '更新', { label: '操作', right: true }], rows, empty: '暂无交付物' }) }),
  ]);
}