import { h } from '#a01';
import {
  pageHead, card, btnLink, submitBtn, badge, field, selectField, form, table,
  csrfInput, hiddenInput,
} from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  const categories = ctx.db.list('categories').sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const ledger = ctx.db.list('ledger');
  const canWrite = ctx.can('write', 'business');
  const editId = String(ctx.query.edit ?? '');
  const editing = editId ? categories.find((c) => c.id === editId) : null;
  const showForm = canWrite && (ctx.query.new === '1' || Boolean(editing));

  const formCard = showForm
    ? card({
        title: editing ? `编辑类别：${editing.name}` : '新建类别',
        actions: [btnLink(ctx.page.route, '取消', { variant: 'ghost' })],
        body: form({
          action: ctx.page.route,
          ctx,
          children: [
            hiddenInput('_action', 'categories.save'),
            hiddenInput('id', editing ? editing.id : ''),
            h('div', { class: 'app-form-row-3' }, [
              field({ label: '类别名称', name: 'name', value: editing?.name ?? '', required: true, placeholder: '例如：市场' }),
              selectField({ label: '色调', name: 'tone', value: editing?.tone ?? 'neutral', options: ['neutral', 'info', 'success', 'warning', 'danger'].map((v) => ({ value: v, label: v })) }),
              field({ label: '排序（小在前）', name: 'order', type: 'number', value: editing?.order ?? 100 }),
            ]),
            h('div', { class: 'app-actions' }, [submitBtn(editing ? '保存修改' : '创建类别', { variant: 'primary', iconName: 'save' })]),
          ],
        }),
      })
    : null;

  const rows = categories.map((c) => [
    h('span', { style: { fontWeight: 600 } }, c.name),
    badge(c.tone || 'neutral', c.tone || 'neutral'),
    String(c.order ?? '—'),
    String(ledger.filter((l) => l.categoryId === c.id).length),
    h('div', { class: 'app-table-actions' }, [
      canWrite ? btnLink(`${ctx.page.route}?edit=${c.id}`, '编辑', { variant: 'ghost', size: 'sm' }) : null,
      canWrite
        ? h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
            csrfInput(ctx), hiddenInput('_action', 'categories.remove'), hiddenInput('id', c.id), hiddenInput('_next', ctx.page.route),
            submitBtn('删除', { variant: 'ghost', size: 'sm', confirm: `确定删除类别「${c.name}」？（被流水引用时会被拒绝）` }),
          ])
        : null,
    ]),
  ]);

  return h('div', { class: 'app-page' }, [
    pageHead('类别表', '流水分类字典；删除前会检查是否仍被流水引用。', [
      canWrite ? btnLink(`${ctx.page.route}?new=1`, '新建类别', { variant: 'primary', iconName: 'plus' }) : null,
    ]),
    formCard,
    card({ title: '类别列表', sub: `共 ${categories.length} 个`, body: table({ headers: ['类别', '色调', '排序', '引用流水', { label: '操作', right: true }], rows, empty: '暂无类别' }) }),
  ]);
}