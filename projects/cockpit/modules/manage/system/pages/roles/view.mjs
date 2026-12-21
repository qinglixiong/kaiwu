import { h } from '#a01';
import {
  pageHead, card, btnLink, submitBtn, badge, field, form, table, csrfInput, hiddenInput,
} from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  const roles = ctx.auth.listRoles();
  const canWrite = ctx.can('write', 'manage');
  const editId = String(ctx.query.edit ?? '');
  const editing = editId ? roles.find((r) => r.id === editId) : null;
  const showForm = canWrite && (ctx.query.new === '1' || Boolean(editing));

  const formCard = showForm
    ? card({
        title: editing ? `编辑角色：${editing.name}` : '新建角色',
        actions: [btnLink(ctx.page.route, '取消', { variant: 'ghost' })],
        body: form({
          action: ctx.page.route,
          ctx,
          children: [
            hiddenInput('_action', 'roles.save'),
            h('div', { class: 'app-form-row' }, [
              field({ label: '角色 ID', name: 'id', value: editing?.id ?? '', required: true, placeholder: '小写英文，如 operator', attrs: editing ? { readonly: true } : {} }),
              field({ label: '角色名称', name: 'name', value: editing?.name ?? '', required: true, placeholder: '例如：运营' }),
            ]),
            field({ label: '说明', name: 'description', value: editing?.description ?? '', placeholder: '这个角色能做什么' }),
            field({ label: '权限项（逗号或换行分隔）', name: 'permissions', value: (editing?.permissions ?? []).join(', '), textarea: true, help: '格式：资源:动作。分区资源为 business / manage；* 表示通配。例：business:view, business:write, manage:view 或 *:*' }),
            h('div', { class: 'app-actions' }, [submitBtn(editing ? '保存角色' : '创建角色', { variant: 'primary', iconName: 'save' })]),
          ],
        }),
      })
    : null;

  const rows = roles.map((r) => [
    h('div', {}, [h('div', { style: { fontWeight: 600 } }, r.name), h('div', { class: 'app-card-sub' }, r.id)]),
    r.description || '—',
    h('div', { class: 'app-chip-list' }, (r.permissions ?? []).map((p) => badge(p, p === '*:*' ? 'danger' : 'info'))),
    r.builtin ? badge('内置', 'neutral') : badge('自定义', 'success'),
    h('div', { class: 'app-table-actions' }, [
      canWrite ? btnLink(`${ctx.page.route}?edit=${r.id}`, '编辑', { variant: 'ghost', size: 'sm' }) : null,
      canWrite && !r.builtin
        ? h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
            csrfInput(ctx), hiddenInput('_action', 'roles.remove'), hiddenInput('id', r.id), hiddenInput('_next', ctx.page.route),
            submitBtn('删除', { variant: 'ghost', size: 'sm', confirm: `确定删除角色「${r.name}」？（仍有账号使用时会被拒绝）` }),
          ])
        : null,
    ]),
  ]);

  return h('div', { class: 'app-page' }, [
    pageHead('角色与权限', '权限由 D09 策略内核判定：角色 → 分区资源:动作；默认拒绝，先查 view 再查 write。', [
      canWrite ? btnLink(`${ctx.page.route}?new=1`, '新建角色', { variant: 'primary', iconName: 'plus' }) : null,
    ]),
    formCard,
    card({ title: '角色列表', sub: `共 ${roles.length} 个`, body: table({ headers: ['角色', '说明', '权限项', '类型', { label: '操作', right: true }], rows }) }),
  ]);
}
