import { view as appShellView } from '#platform/app-shell';
const { h } = appShellView;
import { btn, pageModel, stack, managedTable, badge, toText } from '../../../../../shared/ui/kit.mjs';

export default function view(ctx) {
  const all = ctx.auth.listAudit(300);
  const logs = all.map((l) => ({ ...l }));
  const time = (l) => String(l.at || '').replace('T', ' ').slice(0, 19);
  const result = (l) => (String(l.action || '').includes('denied') || String(l.action || '').includes('failed') ? '失败' : '成功');

  const filterSelect = h('span', { class: 'hs-input hs-select hs-select-auto', 'data-size': 'md', style: 'width:auto;min-width:132px' },
    h('select', { class: 'hs-input-el hs-select-el', 'aria-label': '结果筛选' }, [
      h('option', { value: '' }, '全部结果'),
      h('option', { value: '成功' }, '成功'),
      h('option', { value: '失败' }, '失败'),
    ]));

  const columns = [
    { key: 'at', title: '时间', widthVar: '--hs-c-table-col-datetime', render: (r) => h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'secondary' }, time(r)) },
    { key: 'action', title: '动作', widthVar: '--hs-c-table-col-name-sm', mono: true, render: (r) => toText(r.action || '—') },
    { key: 'actor', title: '操作人', widthVar: '--hs-c-table-col-name-sm', render: (r) => toText(r.actor || '—') },
    { key: 'target', title: '目标 / 项目', widthVar: '--hs-c-table-col-text-sm', muted: true, render: (r) => toText(r.target || r.projectId || '—') },
    { key: 'result', title: '结果', widthVar: '--hs-c-table-col-tag-sm', render: (r) => badge(result(r), result(r) === '成功' ? 'success' : 'danger') },
    { key: 'detail', title: '说明', render: (r) => toText(r.detail || '—') },
  ];

  return pageModel(ctx, {
    title: '审计日志',
    desc: '所有写动作、被拒绝访问与敏感读取都会留痕：谁在何时、对什么对象、做了什么、结果如何。',
    actions: [btn('重新加载', { variant: 'ghost', href: ctx.page.route })],
    children: stack([
      h('div', { class: 'hs-stack is-row is-gap-2 is-align-center is-wrap' }, [filterSelect]),
      managedTable({
        id: 'sys-audit', rows: logs, columns, rowKey: (r, i) => r.id || String(i), showSearch: true, compactToolbar: true,
        searchPlaceholder: '搜索动作 / 操作人 / 目标 / 请求号', pageSize: 30, minWidth: 920, exportName: 'audit.csv',
        searchText: (r) => `${time(r)} ${r.action || ''} ${r.actor || ''} ${r.target || ''} ${r.projectId || ''} ${r.detail || ''} ${r.ip || ''}`,
        emptyTitle: '还没有审计记录', emptyDesc: '执行写操作或触发权限拒绝后会出现在这里。', emptyIcon: 'file',
      }),
    ]),
  });
}
