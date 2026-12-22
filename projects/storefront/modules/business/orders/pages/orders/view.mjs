import { view as appShellView } from '#platform/app-shell';
const { h, createPageModel } = appShellView;
import {
  card, stat, btnLink, submitBtn, statusBadge, field, selectField, inlineSelect, form, table,
  money, csrfInput, hiddenInput, dateShort, badge,
} from '../../../../../shared/ui/common.mjs';

const STATUSES = ['待支付', '已支付', '已取消'];

export default function view(ctx) {
  const orders = ctx.db.list('orders').sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const canWrite = ctx.can('write', 'business');
  const statusFilter = String(ctx.query.status ?? '');
  const rowsData = statusFilter ? orders.filter((o) => o.status === statusFilter) : orders;
  const paid = rowsData.filter((o) => o.status === '已支付');
  const pending = rowsData.filter((o) => o.status === '待支付').length;
  const editId = String(ctx.query.edit ?? '');
  const editing = editId ? orders.find((o) => o.id === editId) : null;
  const showForm = canWrite && (ctx.query.new === '1' || Boolean(editing));

  const filter = h('form', { method: 'get', action: ctx.page.route, class: 'app-actions', 'data-autosubmit': '1' }, [
    h('span', { style: { width: '160px' } }, inlineSelect({
      name: 'status', value: statusFilter, label: '订单状态',
      options: [{ value: '', label: '全部状态' }, ...STATUSES.map((s) => ({ value: s, label: s }))],
    })),
    h('noscript', {}, submitBtn('筛选', { variant: 'secondary' })),
  ]);

  const formCard = showForm
    ? card({
        title: editing ? `编辑订单：${editing.orderNo}` : '新建订单',
        actions: [btnLink(ctx.page.route, '取消', { variant: 'ghost' })],
        body: form({
          action: ctx.page.route,
          ctx,
          children: [
            hiddenInput('_action', 'orders.save'),
            hiddenInput('id', editing ? editing.id : ''),
            h('div', { class: 'app-form-row-3' }, [
              field({ label: '客户名称', name: 'customer', value: editing?.customer ?? '', required: true }),
              field({ label: '订单号', name: 'orderNo', value: editing?.orderNo ?? '', placeholder: '留空自动生成' }),
              field({ label: '金额', name: 'amount', type: 'number', value: editing?.amount ?? 0, required: true, attrs: { min: 0, step: '0.01' } }),
            ]),
            h('div', { class: 'app-form-row' }, [
              selectField({ label: '状态', name: 'status', value: editing?.status ?? '待支付', options: STATUSES.map((s) => ({ value: s, label: s })) }),
              field({ label: '备注', name: 'note', value: editing?.note ?? '', placeholder: '可选' }),
            ]),
            h('div', { class: 'app-actions' }, [submitBtn(editing ? '保存修改' : '创建订单', { variant: 'primary', iconName: 'save' })]),
          ],
        }),
      })
    : null;

  const rows = rowsData.map((o) => [
    h('div', {}, [badge(o.orderNo || '—', 'neutral'), h('div', { class: 'app-card-sub' }, dateShort(o.createdAt))]),
    h('div', {}, [h('div', { style: { fontWeight: 600 } }, o.customer), o.note ? h('div', { class: 'app-card-sub' }, o.note) : null]),
    h('span', { style: { fontWeight: 600 } }, money(o.amount)),
    statusBadge(o.status),
    canWrite
      ? h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form app-actions' }, [
          csrfInput(ctx), hiddenInput('_action', 'orders.updateStatus'), hiddenInput('id', o.id), hiddenInput('_next', ctx.page.route),
          h('span', { style: { width: '104px' } }, inlineSelect({ name: 'status', value: o.status, label: `订单 ${o.orderNo || o.id} 状态`, size: 'sm', options: STATUSES.map((s) => ({ value: s, label: s })) })),
          submitBtn('改状态', { variant: 'ghost', size: 'sm' }),
        ])
      : '—',
    h('div', { class: 'app-table-actions' }, [
      canWrite ? btnLink(`${ctx.page.route}?edit=${o.id}`, '编辑', { variant: 'ghost', size: 'sm' }) : null,
      canWrite
        ? h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
            csrfInput(ctx), hiddenInput('_action', 'orders.remove'), hiddenInput('id', o.id), hiddenInput('_next', ctx.page.route),
            submitBtn('删除', { variant: 'ghost', size: 'sm', confirm: `确定删除订单「${o.orderNo}」？` }),
          ])
        : null,
    ]),
  ]);

  return createPageModel({
    id: ctx.page.id,
    title: '订单列表',
    description: '订单增删改、状态流转与金额汇总。',
    ...(ctx.page.icon ? { icon: ctx.page.icon } : {}),
    actions: [btnLink('/storefront/business/catalog/catalog', '去商品目录', { variant: 'ghost', size: 'sm', iconName: 'grid' }), canWrite ? btnLink(`${ctx.page.route}?new=1`, '新建订单', { variant: 'primary', iconName: 'plus' }) : null].filter(Boolean),
    requiredSlots: ['main'],
    content: h('div', { class: 'app-page' }, [
      h('div', { class: 'app-stats' }, [
        stat('订单数', rowsData.length, statusFilter ? `筛选：${statusFilter}` : '全部状态'),
        stat('已支付金额', money(paid.reduce((s, o) => s + Number(o.amount || 0), 0)), `${paid.length} 笔`),
        stat('待支付', pending, '需要跟进'),
        stat('平均客单', money(rowsData.length ? rowsData.reduce((s, o) => s + Number(o.amount || 0), 0) / rowsData.length : 0), '筛选范围内'),
      ]),
      card({ title: '按状态筛选', body: filter }),
      formCard,
      card({ title: '订单', sub: `当前 ${rowsData.length} 条`, body: table({ headers: ['订单号', '客户', { label: '金额', right: true }, '状态', '流转', { label: '操作', right: true }], rows, empty: '暂无订单' }) }),
    ]),
  });
}
