import { view as appShellView } from '#platform/app-shell';
const { h } = appShellView;
import { btn, pageModel, stack, field, selectField, hiddenInput, csrf, formGrid, managedTable, dialog, toText } from '../../../../../shared/ui/kit.mjs';

export default function view(ctx) {
  const site = ctx.db.get('settings', 'site') || { id: 'site', siteName: '开物 · 驾驶舱', brand: 'cockpit', locale: 'zh-CN', announcement: '', maintenance: false };
  const canWrite = ctx.can('write', 'manage');
  const cfg = ctx.config;
  const rows = [
    { key: 'siteName', value: site.siteName || '—', desc: '显示在登录页与页面标题中的站点名称' },
    { key: 'brand', value: site.brand || 'cockpit', desc: '主题标识，关联设计令牌品牌色' },
    { key: 'locale', value: site.locale || 'zh-CN', desc: '界面文案语言' },
    { key: 'maintenance', value: site.maintenance ? '开启' : '关闭', desc: '维护模式标记（仅记录标记，不拦截访问）' },
    { key: 'announcement', value: site.announcement || '—', desc: '登录页与顶栏公告内容' },
    { key: 'assembly', value: `${cfg.design?.brand ?? '—'} / ${cfg.design?.theme ?? '—'}`, desc: '当前装配（只读，由 shell.config.mjs 决定）' },
  ];
  const columns = [
    { key: 'key', title: '配置项', widthVar: '--hs-c-table-col-name-sm', render: (r) => toText(r.key) },
    { key: 'value', title: '当前值', widthVar: '--hs-c-table-col-name', render: (r) => toText(r.value) },
    { key: 'desc', title: '说明', muted: true, render: (r) => toText(r.desc) },
  ];
  const dlg = dialog({
    id: 'set-site', title: '修改系统设置', description: '修改后点击保存；真正的装配开关仍是根目录 shell.config.mjs。', ctx, formAction: ctx.page.route, submitText: '保存设置', next: ctx.page.route,
    children: [
      hiddenInput('_action', 'settings.save'),
      formGrid([
        field({ label: '站点名称', name: 'siteName', value: site.siteName ?? '', required: true }),
        selectField({ label: '主题标识（brand）', name: 'brand', value: site.brand ?? 'cockpit', options: ['cockpit', 'admin-blue', 'standard'].map((v) => ({ value: v, label: v })) }),
        field({ label: '语言', name: 'locale', value: site.locale ?? 'zh-CN' }),
      ], 2),
      field({ label: '公告内容', name: 'announcement', value: site.announcement ?? '', textarea: true }),
      h('label', { class: 'hs-check-field' }, h('input', { type: 'checkbox', name: 'maintenance', value: '1', checked: Boolean(site.maintenance) }), '开启维护模式（仅记录标记，不拦截访问）'),
    ],
  });

  return pageModel(ctx, {
    title: '系统设置',
    desc: '驾驶舱自身的账户与登录策略（不同项目可各有自己的设置）。每行一项，点击「修改」弹窗调整；验证通道只读，由服务绑定自动推导。',
    actions: [canWrite ? btn('修改', { variant: 'secondary', icon: 'edit', attrs: { 'data-dialog-open': 'set-site' } }) : null],
    children: stack([
      managedTable({
        id: 'sys-settings', rows, columns, rowKey: (r) => r.key, showSearch: true, compactToolbar: true,
        searchPlaceholder: '搜索设置项', pageSize: 20, minWidth: 720, exportName: 'settings.csv',
        searchText: (r) => `${r.key} ${r.value} ${r.desc}`,
        emptyTitle: '没有设置项', emptyIcon: 'settings',
      }),
    ]),
    dialogs: [canWrite ? dlg : null],
  });
}
