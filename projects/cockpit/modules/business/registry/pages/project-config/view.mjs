import { h, renderComponent } from '#a01';
import {
  pageHead, card, btnLink, submitBtn, statusBadge, field, selectField, form, table,
  csrfInput, hiddenInput, dateShort, money, stat,
} from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  const projects = ctx.db.list('projects');
  const pid = String(ctx.query.project ?? '');
  const project = projects.find((p) => p.id === pid) || projects[0] || null;
  const canWrite = ctx.can('write', 'business');
  const back = btnLink('/cockpit/business/registry/projects', '返回项目表', { variant: 'ghost', size: 'sm', iconName: 'arrow-left' });
  if (!project) return h('div', { class: 'app-page' }, [pageHead('项目配置', '还没有项目可配置。', [back])]);

  const ledger = ctx.db.list('ledger').filter((l) => l.projectId === project.id);
  const artifacts = ctx.db.list('artifacts').filter((a) => a.projectId === project.id);
  const income = ledger.filter((l) => l.direction === '收入').reduce((s, l) => s + Number(l.amount || 0), 0);
  const expense = ledger.filter((l) => l.direction === '支出').reduce((s, l) => s + Number(l.amount || 0), 0);

  const switcher = h('form', { method: 'get', action: ctx.page.route, class: 'app-actions' }, [
    h('select', { class: 'app-select', name: 'project', 'data-autosubmit': '1', style: { width: '200px' } }, projects.map((p) => h('option', { value: p.id, selected: p.id === project.id }, p.name))),
  ]);

  const editor = canWrite
    ? card({
        title: `配置：${project.name}`,
        body: form({
          action: ctx.page.route,
          ctx,
          next: `${ctx.page.route}?project=${project.id}`,
          children: [
            hiddenInput('_action', 'projects.save'),
            hiddenInput('id', project.id),
            h('div', { class: 'app-form-row-3' }, [
              field({ label: '项目名称', name: 'name', value: project.name, required: true }),
              field({ label: '负责人', name: 'owner', value: project.owner ?? '' }),
              selectField({ label: '状态', name: 'status', value: project.status ?? '规划中', options: ['规划中', '进行中', '已交付', '暂停'].map((v) => ({ value: v, label: v })) }),
            ]),
            h('div', { class: 'app-form-row' }, [
              field({ label: '进度（0-100）', name: 'progress', type: 'number', value: project.progress ?? 0, attrs: { min: 0, max: 100 } }),
              field({ label: '源码位置', name: 'repo', value: project.repo ?? '' }),
            ]),
            field({ label: '项目说明', name: 'summary', value: project.summary ?? '', textarea: true }),
            h('div', { class: 'app-actions' }, [submitBtn('保存配置', { variant: 'primary', iconName: 'save' })]),
          ],
        }),
      })
    : card({ title: '只读模式', body: '当前角色只有查看权限。' });

  return h('div', { class: 'app-page' }, [
    pageHead('项目配置', `当前项目：${project.name}（隐藏页，可从项目表进入）`, [switcher, back]),
    h('div', { class: 'app-stats' }, [
      stat('项目状态', project.status || '—', formatStatus(project.status)),
      stat('项目进度', `${Number(project.progress || 0)}%`, project.code || ''),
      stat('项目流水净额', money(income - expense), `${ledger.length} 笔`),
      stat('交付物', artifacts.length, '本项目'),
    ]),
    editor,
    card({
      title: '本项目流水',
      body: table({
        headers: ['日期', '摘要', '收支', { label: '金额', right: true }],
        rows: ledger.slice(0, 8).map((l) => [dateShort(l.date), l.title, statusBadge(l.direction), money(l.amount)]),
        empty: '本项目暂无流水',
      }),
    }),
    card({
      title: '本项目交付物',
      body: table({
        headers: ['名称', '版本', '状态', '更新'],
        rows: artifacts.map((a) => [a.name, a.version || '—', statusBadge(a.status), dateShort(a.updatedAt)]),
        empty: '本项目暂无交付物',
      }),
    }),
  ]);
}

function formatStatus(s) {
  if (s === '进行中') return '正在推进';
  if (s === '已交付') return '已完成交付';
  if (s === '暂停') return '暂时挂起';
  return '尚未开始';
}