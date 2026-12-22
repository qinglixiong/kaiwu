import { view as appShellView } from '#platform/app-shell';
const { h, createPageModel } = appShellView;
import {
  card, stat, btnLink, submitBtn, statusBadge, field, selectField, form, table,
  money, csrfInput, hiddenInput, icon,
} from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  const products = ctx.db.list('products');
  const canWrite = ctx.can('write', 'business');
  const editId = String(ctx.query.edit ?? '');
  const editing = editId ? products.find((p) => p.id === editId) : null;
  const showForm = canWrite && (ctx.query.new === '1' || Boolean(editing));
  const onSale = products.filter((p) => p.status === '在售');
  const lowStock = onSale.filter((p) => Number(p.stock || 0) <= 10);
  const avg = onSale.length ? onSale.reduce((s, p) => s + Number(p.price || 0), 0) / onSale.length : 0;

  const formCard = showForm
    ? card({
        title: editing ? `编辑商品：${editing.name}` : '新建商品',
        actions: [btnLink(ctx.page.route, '取消', { variant: 'ghost' })],
        body: form({
          action: ctx.page.route,
          ctx,
          children: [
            hiddenInput('_action', 'products.save'),
            hiddenInput('id', editing ? editing.id : ''),
            h('div', { class: 'app-form-row' }, [
              field({ label: '商品名称', name: 'name', value: editing?.name ?? '', required: true }),
              field({ label: 'SKU', name: 'sku', value: editing?.sku ?? '', placeholder: '留空自动生成' }),
            ]),
            h('div', { class: 'app-form-row-3' }, [
              field({ label: '价格', name: 'price', type: 'number', value: editing?.price ?? 0, required: true, attrs: { min: 0, step: '0.01' } }),
              field({ label: '库存', name: 'stock', type: 'number', value: editing?.stock ?? 0, attrs: { min: 0 } }),
              selectField({ label: '状态', name: 'status', value: editing?.status ?? '在售', options: [{ value: '在售', label: '在售' }, { value: '下架', label: '下架' }] }),
            ]),
            field({ label: '说明', name: 'note', value: editing?.note ?? '', placeholder: '可选' }),
            h('div', { class: 'app-actions' }, [submitBtn(editing ? '保存修改' : '创建商品', { variant: 'primary', iconName: 'save' })]),
          ],
        }),
      })
    : null;

  const rows = products.map((p) => [
    h('div', {}, [h('div', { style: { fontWeight: 600 } }, p.name), p.note ? h('div', { class: 'app-card-sub' }, p.note) : null]),
    h('span', { class: 'app-tag' }, p.sku || '—'),
    money(p.price),
    h('span', { style: { color: Number(p.stock || 0) <= 10 ? '#b91c1c' : undefined, fontWeight: Number(p.stock || 0) <= 10 ? 600 : 400 } }, String(p.stock ?? 0)),
    statusBadge(p.status),
    h('div', { class: 'app-table-actions' }, [
      canWrite ? btnLink(`${ctx.page.route}?edit=${p.id}`, '编辑', { variant: 'ghost', size: 'sm' }) : null,
      canWrite
        ? h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
            csrfInput(ctx), hiddenInput('_action', 'products.remove'), hiddenInput('id', p.id), hiddenInput('_next', ctx.page.route),
            submitBtn('删除', { variant: 'ghost', size: 'sm', confirm: `确定删除商品「${p.name}」？` }),
          ])
        : null,
    ]),
  ]);

  return createPageModel({
    id: ctx.page.id,
    title: '商品目录',
    description: '商品增删改查、库存预警与在售状态管理。',
    ...(ctx.page.icon ? { icon: ctx.page.icon } : {}),
    actions: [canWrite ? btnLink(`${ctx.page.route}?new=1`, '新建商品', { variant: 'primary', iconName: 'plus' }) : null].filter(Boolean),
    requiredSlots: ['main'],
    content: h('div', { class: 'app-page' }, [
      h('div', { class: 'storefront-hero' }, [
        h('div', {}, [h('h2', {}, [icon('cart', 'app-icon-sm'), ' 商城前台 · 商品目录']), h('p', {}, '多项目共享同一套地基与外壳：左上角项目切换可回到驾驶舱，数据独立存放在 projects/storefront/data。')]),
        btnLink('/cockpit/business/registry/projects', '回到驾驶舱', { variant: 'secondary', size: 'sm', iconName: 'arrow-left' }),
      ]),
      h('div', { class: 'app-stats' }, [
        stat('商品总数', products.length, `在售 ${onSale.length}`),
        stat('库存告警', lowStock.length, '在售且库存 ≤ 10'),
        stat('平均价格', money(avg), '在售商品'),
        stat('数据位置', '本地文件', 'projects/storefront/data'),
      ]),
      formCard,
      card({ title: '商品列表', sub: `共 ${products.length} 个`, body: table({ headers: ['商品', 'SKU', { label: '价格', right: true }, { label: '库存', right: true }, '状态', { label: '操作', right: true }], rows, empty: '还没有商品' }) }),
    ]),
  });
}
