import { view as appShellView } from '#platform/app-shell';
const { h, Row } = appShellView;
import { btn, pageModel, stack, field, hiddenInput, csrf, formGrid, managedTable, badge, dialog, toText } from '../../../../../shared/ui/kit.mjs';

export default function view(ctx) {
  const roles = ctx.auth.listRoles();
  const canWrite = ctx.can('write', 'manage');
  const editId = String(ctx.query.edit ?? '');
  const editing = editId ? roles.find((r) => r.id === editId) : null;
  const isNew = ctx.query.new === '1';
  const showForm = canWrite && (isNew || Boolean(editing));

  const formCard = showForm ? h('section', { class: 'hs-dash-card' }, [
    h('h2', { class: 'hs-dash-card-title' }, editing ? `编辑角色：${editing.name}` : '新建角色'),
    h('form', { method: 'post', action: ctx.page.route, class: 'hs-form' }, [
      csrf(ctx), hiddenInput('_action', 'roles.save'), hiddenInput('_next', ctx.page.route),
      formGrid([
        field({ label: '角色 ID', name: 'id', value: editing?.id ?? '', required: true, placeholder: '小写英文，如 operator', attrs: editing ? { readonly: true } : {} }),
        field({ label: '角色名称', name: 'name', value: editing?.name ?? '', required: true, placeholder: '例如：运营' }),
      ], 2),
      field({ label: '说明', name: 'description', value: editing?.description ?? '', placeholder: '这个角色能做什么' }),
      field({ label: '权限项（逗号或换行分隔）', name: 'permissions', value: (editing?.permissions ?? []).join(', '), textarea: true, help: '格式：资源:动作。分区资源为 business / manage；* 表示通配。例：business:view, business:write, manage:view 或 *:*' }),
      h('div', { class: 'app-dialog-actions' }, [
        btn('取消', { variant: 'secondary', href: ctx.page.route }),
        btn(editing ? '保存角色' : '创建角色', { variant: 'primary', type: 'submit', icon: 'save' }),
      ]),
    ]),
  ]) : null;

  const rows = roles.map((r) => ({ ...r }));
  const columns = [
    { key: 'name', title: '角色名称', widthVar: '--hs-c-table-col-name', render: (r) => h('div', {}, [h('div', { style: 'font-weight:600' }, r.name), h('div', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, r.id)]) },
    { key: 'type', title: '类型', widthVar: '--hs-c-table-col-text-sm', render: (r) => badge(r.builtin ? '内置' : '自定义', r.builtin ? 'neutral' : 'success') },
    { key: 'permissions', title: '权限', render: (r) => Row({ kind: 'content', overflow: 'scroll', label: '权限标签', className: 'app-table-tags' }, (r.permissions ?? []).map((p) => badge(p, p === '*:*' ? 'danger' : 'info'))) },
    { key: 'description', title: '说明', widthVar: '--hs-c-table-col-text-lg', muted: true, render: (r) => toText(r.description || '—') },
    canWrite ? { key: 'actions', title: '操作', widthVar: '--hs-c-table-col-actions', align: 'right', render: (r) => Row({ kind: 'actions', overflow: 'scroll', label: '角色操作', className: 'app-table-actions' }, [
      btn('编辑', { variant: 'ghost', size: 'sm', href: `${ctx.page.route}?edit=${r.id}` }),
      r.builtin ? null : h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
        csrf(ctx), hiddenInput('_action', 'roles.remove'), hiddenInput('id', r.id), hiddenInput('_next', ctx.page.route),
        btn('删除', { variant: 'ghost', size: 'sm', type: 'submit', attrs: { 'data-confirm': `确定删除角色「${r.name}」？（仍有账号使用时会被拒绝）` } }),
      ]),
    ]) } : null,
  ].filter(Boolean);

  return pageModel(ctx, {
    title: '角色与权限',
    desc: '角色决定账号能做什么：内置管理员、成员、访客三档；也可新建自定义角色，按组勾选权限点。',
    actions: [canWrite ? btn('新建角色', { variant: 'primary', href: `${ctx.page.route}?new=1` }) : null],
    children: stack([
      formCard,
      managedTable({
        id: 'sys-roles', rows, columns, rowKey: (r) => r.id, showSearch: true, compactToolbar: true,
        searchPlaceholder: '搜索角色名称 / 标识', pageSize: 20, minWidth: 860, exportName: 'roles.csv',
        searchText: (r) => `${r.name} ${r.id} ${r.description || ''} ${(r.permissions || []).join(' ')}`,
        emptyTitle: '还没有角色', emptyDesc: '点击右上角「新建角色」创建自定义角色。', emptyIcon: 'lock',
      }),
    ]),
  });
}
