import { h, renderComponent } from '#a01';
import {
  pageHead, card, stat, btnLink, submitBtn, statusBadge, field, selectField, form, table,
  money, dateShort, csrfInput, hiddenInput,
} from '../../../../../shared/ui/common.mjs';

const U = '../../../../../shared/ui/common.mjs';

function inlineDelete(ctx, action, id, label, warning) {
  return h('form', { method: 'post', action: ctx.page.route, class: 'app-inline-form' }, [
    csrfInput(ctx),
    hiddenInput('_action', action),
    hiddenInput('id', id),
    hiddenInput('_next', ctx.page.route),
    submitBtn('删除', { variant: 'ghost', size: 'sm', confirm: warning || `确定删除「${label}」？` }),
  ]);
}

export function deleteForm(ctx, action, id, label) {
  return inlineDelete(ctx, action, id, label, `确定删除「${label}」？此操作不可撤销。`);
}

export default function view(ctx) {
  const projects = ctx.db.list('projects');
  const artifacts = ctx.db.list('artifacts');
  const ledger = ctx.db.list('ledger');
  const canWrite = ctx.can('write', 'business');
  const editId = String(ctx.query.edit ?? '');
  const editing = editId ? projects.find((p) => p.id === editId) : null;
  const showForm = canWrite && (ctx.query.new === '1' || Boolean(editing));
  const active = projects.filter((p) => p.status === '进行中').length;
  const income = ledger.filter((l) => l.direction === '收入').reduce((s, l) => s + Number(l.amount || 0), 0);
  const expense = ledger.filter((l) => l.direction === '支出').reduce((s, l) => s + Number(l.amount || 0), 0);

  const head = pageHead('项目表', '驾驶舱首页：项目台账、进度与交付物一览；数据存本地文件，重启不丢。', [
    canWrite ? btnLink(`${ctx.page.route}?new=1`, '新建项目', { variant: 'primary', iconName: 'plus' }) : null,
  ]);

  const stats = h('div', { class: 'app-stats' }, [
    stat('项目总数', projects.length, '当前登记项目'),
    stat('进行中', active, '正在推进'),
    stat('交付物', artifacts.length, '跨项目回放'),
    stat('流水净额', money(income - expense), `收入 ${money(income)} / 支出 ${money(expense)}`),
  ]);

  const formCard = showForm
    ? card({
        title: editing ? `编辑项目：${editing.name}` : '新建项目',
        actions: [btnLink(ctx.page.route, '取消', { variant: 'ghost' })],
        body: form({
          action: ctx.page.route,
          ctx,
          next: ctx.page.route,
          children: [
            hiddenInput('_action', 'projects.save'),
            hiddenInput('id', editing ? editing.id : ''),
            h('div', { class: 'app-form-row' }, [
              field({ label: '项目名称', name: 'name', value: editing?.name ?? '', required: true, placeholder: '例如：管理后台' }),
              field({ label: '项目编码', name: 'code', value: editing?.code ?? '', placeholder: '留空自动生成' }),
            ]),
            h('div', { class: 'app-form-row-3' }, [
              field({ label: '负责人', name: 'owner', value: editing?.owner ?? '', placeholder: '例如：产品组' }),
              selectField({ label: '状态', name: 'status', value: editing?.status ?? '规划中', options: ['规划中', '进行中', '已交付', '暂停'].map((v) => ({ value: v, label: v })) }),
              field({ label: '进度（0-100）', name: 'progress', type: 'number', value: editing?.progress ?? 0, attrs: { min: 0, max: 100 } }),
            ]),
            field({ label: '项目说明', name: 'summary', value: editing?.summary ?? '', textarea: true, placeholder: '一句话说明项目边界' }),
            field({ label: '源码位置', name: 'repo', value: editing?.repo ?? '', placeholder: 'projects/<id> 或示例路径' }),
            h('div', { class: 'app-actions' }, [submitBtn(editing ? '保存修改' : '创建项目', { variant: 'primary', iconName: 'save' })]),
          ],
        }),
      })
    : (!canWrite ? card({ title: '只读模式', body: '当前角色只有查看权限（可向管理员申请编辑角色）。' }) : null);

  const rows = projects.map((p) => [
    h('div', {}, [
      h('a', { href: `${ctx.page.route}?edit=${p.id}`, style: { fontWeight: 600 } }, p.name),
      p.summary ? h('div', { class: 'app-card-sub' }, p.summary) : null,
    ]),
    h('span', { class: 'app-tag' }, p.code || '—'),
    p.owner || '—',
    statusBadge(p.status),
    renderComponent('progress', { props: { value: Number(p.progress || 0), max: 100 } }),
    String(artifacts.filter((a) => a.projectId === p.id).length),
    h('div', { class: 'app-table-actions' }, [
      btnLink(`/cockpit/business/registry/project-config?project=${p.id}`, '项目配置', { variant: 'ghost', size: 'sm' }),
      canWrite ? btnLink(`${ctx.page.route}?edit=${p.id}`, '编辑', { variant: 'ghost', size: 'sm' }) : null,
      canWrite ? deleteForm(ctx, 'projects.remove', p.id, p.name) : null,
    ]),
  ]);

  return h('div', { class: 'app-page' }, [
    head,
    stats,
    formCard,
    card({
      title: '项目列表',
      sub: `共 ${projects.length} 个`,
      body: table({ headers: ['项目', '编码', '负责人', '状态', '进度', '交付物', { label: '操作', right: true }], rows, empty: '还没有项目，点右上角「新建项目」开始。' }),
    }),
  ]);
}