import { view as appShellView } from '#platform/app-shell';
const { h, Select, Row } = appShellView;
import { btn, pageModel, stack, managedTable, badge, toText } from '../../../../../shared/ui/kit.mjs';

export default function view(ctx) {
  const resultFilter = String(ctx.query.result ?? '');
  const all = ctx.auth.listAudit(300);
  const time = (l) => String(l.at || '').replace('T', ' ').slice(0, 19);
  const result = (l) => (String(l.action || '').includes('denied') || String(l.action || '').includes('failed') ? '失败' : '成功');
  const logs = all.map((l) => ({ ...l })).filter((l) => !resultFilter || result(l) === resultFilter);

  const filterSelect = h('form', { method: 'get', action: ctx.page.route, class: 'app-inline-filter', 'data-autosubmit': '1' }, [
    Select({
      id: 'audit-result-filter', name: 'result', size: 'md', 'aria-label': '结果筛选', value: resultFilter,
      options: [{ value: '', label: '全部结果' }, { value: '成功', label: '成功' }, { value: '失败', label: '失败' }],
    }),
    h('noscript', {}, btn('筛选', { variant: 'secondary', size: 'sm', type: 'submit' })),
  ]);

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
      Row({ kind: 'form', overflow: 'scroll', label: '审计筛选', className: 'app-filter-row' }, [filterSelect]),
      managedTable({
        id: 'sys-audit', rows: logs, columns, rowKey: (r, i) => r.id || String(i), showSearch: true, compactToolbar: true,
        searchPlaceholder: '搜索动作 / 操作人 / 目标 / 请求号', pageSize: 30, minWidth: 920, exportName: 'audit.csv',
        searchText: (r) => `${time(r)} ${r.action || ''} ${r.actor || ''} ${r.target || ''} ${r.projectId || ''} ${r.detail || ''} ${r.ip || ''}`,
        emptyTitle: '还没有审计记录', emptyDesc: '执行写操作或触发权限拒绝后会出现在这里。', emptyIcon: 'file',
      }),
    ]),
  });
}
