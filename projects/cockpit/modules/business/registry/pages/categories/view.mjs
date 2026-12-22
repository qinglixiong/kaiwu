import { view as appShellView } from '#platform/app-shell';
const { h } = appShellView;
import {
  btn, iconBtn, stack, field, selectField, hiddenInput, csrf, dialog,
  managedTable, toText, listPageModel,
} from '../../../../../shared/ui/kit.mjs';

const ROUTE = '/cockpit/business/registry/categories';
const DESC = {
  研发: '研发类流水：需求、实现、联调与交付记录。summary 一句话写结果；content 写背景、改动与验证依据。',
  设计: '设计类流水：设计令牌、组件外观、壳与走查记录。summary 写结论；content 写范围与证据。',
  运营: '运营类流水：试用环境、活动与客户开通记录。summary 写对象与结果；content 写时间与出处。',
  采购: '采购类流水：授权、材料与外包支出记录。summary 写采购项；content 写金额、用途与凭证位置。',
};

export default function view(ctx) {
  const categories = ctx.db.list('categories').slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const ledger = ctx.db.list('ledger');
  const canWrite = ctx.can('write', 'business');
  const rows = categories.map((c) => {
    const items = ledger.filter((l) => l.categoryId === c.id);
    const last = items.map((l) => l.date).filter(Boolean).sort().slice(-1)[0];
    return {
      ...c,
      description: c.description || DESC[c.name] || '—',
      count: items.length,
      rule: c.rule || '永久保留',
      lastAt: last ? `${last.slice(5, 7)}-${last.slice(8, 10)} 09:00` : '—',
    };
  });

  const columns = [
    { key: 'name', title: '类别', widthVar: '--hs-c-table-col-name-sm', render: (r) => toText(r.name), text: (r) => r.name },
    { key: 'description', title: '说明（存什么、内容怎么写）', muted: true, render: (r) => toText(r.description), text: (r) => r.description },
    { key: 'count', title: '累计', widthVar: '--hs-c-table-col-amount', align: 'right', render: (r) => String(r.count), text: (r) => String(r.count) },
    { key: 'rule', title: '清理规则', widthVar: '--hs-c-table-col-text-md', render: (r) => toText(r.rule), text: (r) => r.rule },
    { key: 'lastAt', title: '最近登记', widthVar: '--hs-c-table-col-datetime', render: (r) => toText(r.lastAt), text: (r) => r.lastAt },
    { key: 'actions', title: '', widthPx: 64, align: 'right', render: (r) => btn('规则', { variant: 'ghost', attrs: { 'data-dialog-open': `cat-${r.id}` } }) },
  ];

  const toolbarActions = [
    canWrite ? btn('登记类别', { variant: 'primary', attrs: { 'data-dialog-open': 'cat-create' } }) : null,
    canWrite ? btn('手动清扫', { variant: 'secondary', attrs: { 'data-confirm': '手动清扫会按各分类的清理规则删除过期流水，确定继续？' } }) : null,
  ];

  const createDialog = dialog({
    id: 'cat-create', title: '登记信息类别',
    description: '类别说明是 AI 协作的契约：写清这类信息存什么、summary / content 按什么约定写，AI 检索与写入前都先读它。',
    children: [
      field({ label: '类别名', name: 'name', placeholder: '如：决策 / 部署 / 凭据事件', required: true }),
      field({ label: '类别说明', name: 'description', textarea: true, placeholder: '存什么信息？summary 一句话写什么？content 放什么、写多细？' }),
      hiddenInput('tone', 'neutral'), hiddenInput('order', '100'), hiddenInput('_action', 'categories.save'),
    ],
    submitText: '登记类别', formAction: ROUTE, ctx,
  });

  const editDialogs = canWrite ? rows.map((r) => dialog({
    id: `cat-${r.id}`, title: `类别规则 · ${r.name}`,
    description: '清理规则：永久保留；修改类别说明或色调节奏后保存。',
    children: [
      field({ label: '类别名', name: 'name', value: r.name, required: true }),
      field({ label: '类别说明', name: 'description', value: r.description, textarea: true }),
      h('div', { class: 'hs-form-grid is-cols-2' }, [
        selectField({ label: '清理规则', name: 'rule', value: r.rule, options: [{ value: '永久保留', label: '永久保留' }] }),
        selectField({ label: '色调', name: 'tone', value: r.tone || 'neutral', options: ['neutral', 'info', 'success', 'warning', 'danger'].map((v) => ({ value: v, label: v })) }),
        field({ label: '排序（小在前）', name: 'order', type: 'number', value: r.order ?? 100 }),
      ]),
      hiddenInput('id', r.id), hiddenInput('_action', 'categories.save'),
    ],
    submitText: '保存规则', formAction: ROUTE, ctx,
    extra: h('form', { method: 'post', action: ROUTE, class: 'app-inline-form', style: 'margin-right:auto' }, [
      csrf(ctx), hiddenInput('_action', 'categories.remove'), hiddenInput('id', r.id), hiddenInput('_next', ROUTE),
      btn('删除类别', { variant: 'ghost', type: 'submit', attrs: { 'data-confirm': `确定删除类别「${r.name}」？（被流水引用时会被拒绝）` } }),
    ]),
  })) : [];

  return listPageModel(ctx, {
    title: '类别表', desc: '类别规定流水能记什么、每类存什么。写入前先在这里登记类别；未知类别会被程序拦截。',
    rows, columns, rowKey: (r) => r.id, searchPlaceholder: '搜索类别 / 说明', exportName: 'ledger-categories.csv', pageSize: 20, minWidth: 960,
    emptyTitle: '还没有类别', emptyDesc: '类别说明是 AI 协作的入口，写清这类信息存什么、内容按什么约定写。', emptyIcon: 'grid',
    toolbarActions: toolbarActions.filter(Boolean),
    dialogs: [createDialog, ...editDialogs],
  });
}
