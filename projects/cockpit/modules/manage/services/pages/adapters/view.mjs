import { h } from '#a01';
import { btn, pageShell, stack, managedTable, badge, t } from '../../../../../shared/ui/kit.mjs';

export default function view(ctx) {
  const services = ctx.db.list('services');
  const healthy = services.filter((s) => s.status === '正常').length;
  const kinds = [...new Set(services.map((s) => s.kind))];
  const statCard = (label, value, hint) => h('div', { class: 'hs-dash-card', style: 'flex:1;min-width:180px' }, [
    h('div', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, label),
    h('div', { style: 'font-size:22px;font-weight:600;margin:6px 0 2px' }, String(value)),
    h('div', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, hint),
  ]);
  const rows = services.map((s) => ({ ...s }));
  const columns = [
    { key: 'name', title: '组件', render: (r) => h('div', {}, [h('div', { style: 'font-weight:600' }, r.name), h('div', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, r.note || '')]) },
    { key: 'kind', title: '类别', widthVar: '--hs-c-table-col-tag-sm', render: (r) => badge(r.kind || '运行', 'info') },
    { key: 'status', title: '状态', widthVar: '--hs-c-table-col-tag-sm', render: (r) => badge(r.status || '正常', r.status === '正常' ? 'success' : 'warn') },
    { key: 'id', title: '标识', widthVar: '--hs-c-table-col-text-sm', muted: true, mono: true, render: (r) => t(r.id) },
  ];
  return h('div', { class: 'hs-dash-fragment' }, [
    pageShell({
      title: '服务总览',
      desc: '跨项目只读汇总当前运行依赖与适配器；维护入口在「系统 › 系统设置」。',
      actions: [btn('查看装配配置', { variant: 'ghost', href: '/cockpit/manage/system/settings', icon: 'settings' })],
      children: stack([
        h('div', { class: 'hs-stack is-row is-gap-4 is-align-stretch is-wrap' }, [
          statCard('运行组件', services.length, `${kinds.length} 类`),
          statCard('状态正常', healthy, healthy === services.length ? '全部正常' : `${services.length - healthy} 项异常`),
          statCard('数据落地', '本地文件', 'projects/*/data'),
          statCard('访问协议', 'HTTP 同源', '页面与 /api 同进程'),
        ]),
        managedTable({
          id: 'svc-adapters', rows, columns, rowKey: (r) => r.id, showSearch: false, compactToolbar: true,
          pageSize: 20, minWidth: 720, exportName: 'services.csv', emptyTitle: '暂无服务登记', emptyIcon: 'cloud',
        }),
      ]),
    }),
  ]);
}
