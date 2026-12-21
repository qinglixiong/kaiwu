import { h } from '#a01';
import {
  pageHead, card, submitBtn, badge, field, selectField, form, table, csrfInput, hiddenInput, alertBox,
} from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  const users = ctx.auth.listUsers();
  const roles = ctx.auth.listRoles();
  const canManage = ctx.can('write', 'manage');
  const roleName = (id) => roles.find((r) => r.id === id)?.name ?? id;

  const selfCard = card({
    title: '修改我的密码',
    sub: `当前账号：${ctx.user.name}（${ctx.user.username} · ${roleName(ctx.user.role)}）`,
    body: form({
      action: ctx.page.route,
      ctx,
      children: [
        hiddenInput('_action', 'accounts.password'),
        h('div', { class: 'app-form-row' }, [
          field({ label: '当前密码', name: 'current', type: 'password', required: true }),
          field({ label: '新密码（至少 6 位）', name: 'next', type: 'password', required: true }),
        ]),
        h('div', { class: 'app-actions' }, [submitBtn('修改密码', { variant: 'primary', iconName: 'lock' })]),
      ],
    }),
  });

  const createCard = canManage
    ? card({
        title: '新建账号',
        body: form({
          action: ctx.page.route,
          ctx,
          children: [
            hiddenInput('_action', 'accounts.create'),
            h('div', { class: 'app-form-row-3' }, [
              field({ label: '用户名', name: 'username', required: true, placeholder: '字母/数字/下划线' }),
              field({ label: '显示名称', name: 'name', placeholder: '例如：张三' }),
              selectField({ label: '角色', name: 'role', value: 'viewer', options: roles.map((r) => ({ value: r.id, label: `${r.name}（${r.id}）` })) }),
            ]),
            h('div', { class: 'app-form-row' }, [
              field({ label: '初始密码（至少 6 位）', name: 'password', type: 'password', required: true }),
            ]),
            h('div', { class: 'app-actions' }, [submitBtn('创建账号', { variant: 'primary', iconName: 'plus' })]),
          ],
        }),
      })
    : alertBox('info', '只读模式', '当前角色不能管理账号；可以在上方修改自己的密码。');

  const rows = users.map((u) => {
    const isBuiltin = u.username === 'admin';
    return [
      h('div', {}, [h('div', { style: { fontWeight: 600 } }, u.username), u.id === ctx.user.id ? h('div', { class: 'app-card-sub' }, '当前登录') : null]),
      u.name,
      isBuiltin || !canManage
        ? badge(roleName(u.role), 'neutral')
        : h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form app-actions' }, [
            csrfInput(ctx), hiddenInput('_action', 'accounts.role'), hiddenInput('id', u.id), hiddenInput('_next', ctx.page.route),
            h('select', { class: 'app-select', name: 'role', style: { width: '110px', height: '26px' } }, roles.map((r) => h('option', { value: r.id, selected: r.id === u.role }, r.name))),
            submitBtn('改角色', { variant: 'ghost', size: 'sm' }),
          ]),
      badge(u.active ? '启用' : '停用', u.active ? 'success' : 'neutral'),
      h('div', { class: 'app-table-actions' }, [
        canManage && !isBuiltin
          ? h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
              csrfInput(ctx), hiddenInput('_action', 'accounts.toggle'), hiddenInput('id', u.id), hiddenInput('_next', ctx.page.route),
              submitBtn(u.active ? '停用' : '启用', { variant: 'ghost', size: 'sm', confirm: `确定${u.active ? '停用' : '启用'}账号「${u.username}」？` }),
            ])
          : null,
        canManage && !isBuiltin
          ? h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form app-actions' }, [
              csrfInput(ctx), hiddenInput('_action', 'accounts.reset'), hiddenInput('userId', u.id), hiddenInput('_next', ctx.page.route),
              h('input', { class: 'app-input', name: 'next', type: 'password', placeholder: '新密码', required: true, style: { width: '96px', height: '26px' } }),
              submitBtn('重置', { variant: 'ghost', size: 'sm' }),
            ])
          : null,
      ]),
    ];
  });

  return h('div', { class: 'app-page' }, [
    pageHead('账户与安全', '全局一份账号（跨项目单点登录）；密码只存 scrypt 哈希，管理员密码只能本人修改。'),
    selfCard,
    createCard,
    card({ title: '账号列表', sub: `共 ${users.length} 个`, body: table({ headers: ['用户名', '姓名', '角色', '状态', { label: '操作', right: true }], rows }) }),
  ]);
}
