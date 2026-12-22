import { view as appShellView } from '#platform/app-shell';
const { h } = appShellView;
import {
  iconSvg, btn, pageModel, stack, field, hiddenInput, csrf, dialog,
  managedTable, badge, badgeTone, toText, dash,
} from '../../../../../shared/ui/kit.mjs';

const ROUTE = '/cockpit/business/registry/projects';

export default function view(ctx) {
  const all = ctx.db.list('projects');
  const live = all.filter((p) => !p.archived);
  const archived = all.filter((p) => p.archived);
  const canWrite = ctx.can('write', 'business');

  const columns = [
    { key: 'name', title: '项目', widthPx: 204, render: (r) => toText(r.name), text: (r) => r.name },
    { key: 'id', title: '标识', widthVar: '--hs-c-table-col-text-sm', muted: true, mono: true, render: (r) => toText(r.id), text: (r) => r.id },
    { key: 'summary', title: '简介', muted: true, render: (r) => toText(r.summary || '—'), text: (r) => r.summary },
    { key: 'repo', title: '仓库地址', widthVar: '--hs-c-table-col-text-lg', muted: true, mono: true, render: (r) => toText(r.repo || '—'), text: (r) => r.repo },
    { key: 'actions', title: '操作', widthPx: 195, align: 'right', render: (r) => h('span', { class: 'hs-dash-cell-actions' }, [
      btn('工作台', { variant: 'secondary', href: `/cockpit/business/registry/project-config?project=${encodeURIComponent(r.id)}`, attrs: { 'data-action': 'workbench' } }),
      canWrite ? btn('归档', { variant: 'ghost', attrs: { 'data-action': 'archive', 'data-id': r.id } }) : null,
      btn('流水', { variant: 'ghost', href: `/cockpit/business/registry/ledger?project=${encodeURIComponent(r.id)}` }),
    ]) },
  ];

  // 归档行内操作：独立表单（隐藏），由客户端把点击 [data-action=archive] 转成对应表单提交
  const archiveForms = live.filter((r) => canWrite).map((r) => h('form', { method: 'post', action: ROUTE, class: 'app-inline-form', hidden: true, 'data-inline-form': `archive:${r.id}` }, [
    csrf(ctx), hiddenInput('_action', 'projects.archive'), hiddenInput('id', r.id), hiddenInput('_next', ROUTE),
  ]));

  const toolbarActions = [
    canWrite ? btn(`已归档${archived.length ? `（${archived.length}）` : ''}`, { variant: 'ghost', attrs: { 'data-dialog-open': 'archived' } }) : null,
    canWrite ? btn('登记项目', { variant: 'primary', icon: 'plus', attrs: { 'data-dialog-open': 'create' } }) : null,
  ];

  const createDialog = dialog({
    id: 'create', title: '登记项目',
    description: '只登记项目身份和仓库地址：标识、名称、简介、仓库地址。技术栈、启动方式等由仓库里的文档维护，不在这里重复。',
    children: [
      field({ label: '项目名称', name: 'name', placeholder: '如：驾驶舱 / 地基', required: true }),
      field({ label: '项目标识（可选，已登记则更新档案）', name: 'id', placeholder: '小写字母/数字/横线，最长 40 位' }),
      field({ label: '一句话简介', name: 'summary' }),
      field({ label: '仓库地址 *', name: 'repo', placeholder: 'git@github.com:… 或 https://…', required: true }),
      hiddenInput('_action', 'projects.save'),
    ],
    submitText: '登记项目', cancelText: '取消', formAction: ROUTE, ctx,
  });

  const archivedDialog = dialog({
    id: 'archived', title: '已归档项目',
    description: '归档 = 只读档案位：默认列表和运行面都不再认它，流水、任务、交付物一条没删。解除归档会重新启用该项目。',
    children: archived.length === 0
      ? [h('p', { class: 'hs-dash-muted-note' }, '没有已归档的项目。')]
      : [h('ul', { class: 'hs-dash-kv-list' }, archived.map((r) => h('li', {}, [
          h('span', {}, [toText(r.name), h('span', { class: 'hs-dash-muted-note' }, `（${r.id}）`)]),
          canWrite ? h('form', { method: 'post', action: ROUTE, class: 'app-inline-form' }, [
            csrf(ctx), hiddenInput('_action', 'projects.restore'), hiddenInput('id', r.id), hiddenInput('_next', ROUTE),
            btn('解除归档', { variant: 'secondary', type: 'submit' }),
          ]) : null,
        ])))],
    submitText: '关闭', cancelText: '关闭', ctx,
  });

  return pageModel(ctx, {
    title: '项目表',
    desc: '项目表只登记项目身份和仓库地址：标识、名称、简介、仓库地址。行操作「工作台」进入项目的工作协作与服务配置；流水按项目查看。',
    children: stack([managedTable({
      id: 'projects', rows: live, columns, rowKey: (r) => r.id,
      searchPlaceholder: '搜索项目名 / 标识 / 简介 / 仓库地址', exportName: 'projects.csv', pageSize: 20, minWidth: 960,
      emptyTitle: '还没有项目',
      emptyDesc: '先登记第一个项目：给标识、名称、简介和仓库地址，别的设备上的 AI 才能找到代码并开工。',
      emptyIcon: 'folder', emptyAction: canWrite ? btn('登记项目', { variant: 'primary', attrs: { 'data-dialog-open': 'create' } }) : null,
      toolbarActions: toolbarActions.filter(Boolean),
    })]),
    dialogs: [...archiveForms, canWrite ? createDialog : null, canWrite ? archivedDialog : null],
  });
}
