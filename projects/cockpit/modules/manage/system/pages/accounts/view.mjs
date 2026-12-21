import { h } from '#a01';
import { btn, ico, pageShell, stack, field, selectField, hiddenInput, csrf, formGrid, managedTable, badge, dialog, t } from '../../../../../shared/ui/kit.mjs';

export default function view(ctx) {
  const users = ctx.auth.listUsers();
  const roles = ctx.auth.listRoles();
  const canManage = ctx.can('write', 'manage');
  const roleName = (id) => roles.find((r) => r.id === id)?.name ?? id;

  const pwdDialog = dialog({
    id: 'acc-pwd', title: '修改密码', description: '修改当前登录账号的密码；至少 6 位。', ctx, formAction: ctx.page.route, submitText: '修改密码', next: ctx.page.route,
    children: [
      hiddenInput('_action', 'accounts.password'),
      formGrid([
        field({ label: '当前密码', name: 'current', type: 'password', required: true }),
        field({ label: '新密码（至少 6 位）', name: 'next', type: 'password', required: true }),
      ], 2),
    ],
  });

  const newDialog = dialog({
    id: 'acc-new', title: '邀请账号', description: '创建或邀请成员账号；密码只存 scrypt 哈希。', ctx, formAction: ctx.page.route, submitText: '创建账号', next: ctx.page.route,
    children: [
      hiddenInput('_action', 'accounts.create'),
      formGrid([
        field({ label: '用户名', name: 'username', required: true, placeholder: '字母/数字/下划线' }),
        field({ label: '显示名称', name: 'name', placeholder: '例如：张三' }),
        selectField({ label: '角色', name: 'role', value: 'viewer', options: roles.map((r) => ({ value: r.id, label: `${r.name}（${r.id}）` })) }),
        field({ label: '初始密码（至少 6 位）', name: 'password', type: 'password', required: true }),
      ], 2),
    ],
  });

  const rows = users.map((u) => {
    const isBuiltin = u.username === 'admin';
    const actions = [];
    if (canManage && !isBuiltin) {
      actions.push(h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
        csrf(ctx), hiddenInput('_action', 'accounts.role'), hiddenInput('id', u.id), hiddenInput('_next', ctx.page.route),
        h('span', { class: 'hs-input hs-select-el', 'data-size': 'sm' }, h('select', { class: 'hs-input-el hs-select-el', name: 'role' }, roles.map((r) => h('option', { value: r.id, selected: r.id === u.role }, r.name)))),
        btn('改角色', { variant: 'ghost', size: 'sm', type: 'submit' }),
      ]));
      actions.push(h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
        csrf(ctx), hiddenInput('_action', 'accounts.toggle'), hiddenInput('id', u.id), hiddenInput('_next', ctx.page.route),
        btn(u.active ? '停用' : '启用', { variant: 'ghost', size: 'sm', type: 'submit', attrs: { onclick: `return confirm('确定${u.active ? '停用' : '启用'}账号「${u.username}」？')` } }),
      ]));
      actions.push(h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
        csrf(ctx), hiddenInput('_action', 'accounts.reset'), hiddenInput('userId', u.id), hiddenInput('_next', ctx.page.route),
        h('span', { class: 'hs-input', 'data-size': 'sm' }, h('input', { class: 'hs-input-el', name: 'next', type: 'password', placeholder: '新密码', required: true, style: 'width:88px' })),
        btn('重置', { variant: 'ghost', size: 'sm', type: 'submit' }),
      ]));
    }
    return {
      username: u.username, name: u.name, email: u.email || '', role: u.role, status: u.active ? '启用' : '停用', active: u.active, isSelf: u.id === ctx.user.id, actions,
    };
  });

  const columns = [
    { key: 'username', title: '账号', widthVar: '--hs-c-table-col-name', render: (r) => h('div', {}, [h('div', { style: 'font-weight:600' }, r.username), r.isSelf ? h('div', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, '当前登录') : null]) },
    { key: 'email', title: '邮箱', widthVar: '--hs-c-table-col-text-lg', muted: true, render: (r) => t(r.email || '未绑定') },
    { key: 'role', title: '角色', widthVar: '--hs-c-table-col-text-sm', render: (r) => badge(roleName(r.role), 'neutral') },
    { key: 'status', title: '状态', widthVar: '--hs-c-table-col-tag-sm', render: (r) => badge(r.status, r.active ? 'success' : 'neutral') },
    canManage ? { key: 'actions', title: '操作', widthVar: '--hs-c-table-col-actions', align: 'right', render: (r) => h('div', { class: 'hs-stack is-row is-gap-2 is-align-center is-justify-end is-wrap' }, r.actions.length ? r.actions : [h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, '—')]) } : null,
  ].filter(Boolean);

  const tabs = h('div', { class: 'hs-tabs hs-view-bar-tabs' }, h('div', { class: 'hs-tabs-list', role: 'tablist' }, [
    h('button', { type: 'button', role: 'tab', class: 'hs-tabs-trigger', 'aria-selected': 'true', 'data-selected': '1' }, `账户清单（${users.length}）`),
    h('button', { type: 'button', role: 'tab', class: 'hs-tabs-trigger', 'aria-selected': 'false' }, '我的登录设备（0）'),
    h('button', { type: 'button', role: 'tab', class: 'hs-tabs-trigger', 'aria-selected': 'false' }, '两步验证'),
  ]));

  return h('div', { class: 'hs-dash-fragment' }, [
    pageShell({
      title: '账户与安全',
      desc: '管理自己的密码与登录设备；管理员在账户清单里邀请、审批和管理成员账号。所有敏感操作都会写入审计日志。',
      actions: [
        btn('修改密码', { variant: 'secondary', icon: 'lock', attrs: { 'data-dialog-open': 'acc-pwd' } }),
        btn('重新加载', { variant: 'ghost', href: ctx.page.route }),
        canManage ? btn('邀请账号', { variant: 'primary', attrs: { 'data-dialog-open': 'acc-new' } }) : null,
      ],
      children: stack([
        h('p', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'secondary' }, `当前登录：${ctx.user.name}（${ctx.user.username} · ${roleName(ctx.user.role)}）`),
        tabs,
        managedTable({
          id: 'sys-accounts', rows, columns, rowKey: (r) => r.username, showSearch: true, compactToolbar: true,
          searchPlaceholder: '搜索账号 / 姓名 / 邮箱', pageSize: 20, minWidth: 820, exportName: 'accounts.csv',
          searchText: (r) => `${r.username} ${r.name} ${r.email} ${roleName(r.role)} ${r.status}`,
          emptyTitle: '还没有账号', emptyDesc: '点击右上角「邀请账号」创建成员账号。', emptyIcon: 'users',
        }),
        h('p', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, '忘记密码：已配置邮件通道可在登录页点「忘记密码？」；未配置时联系管理员在账户清单里协助重置密码。'),
      ]),
    }),
    pwdDialog, canManage ? newDialog : null,
  ]);
}
