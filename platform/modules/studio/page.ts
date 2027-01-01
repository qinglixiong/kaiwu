/**
 * 创建应用页面（route module）：`load` 负责读盘与推导，`view` 只吃数据。
 *
 * 本文件只能引用浏览器可用的模块；`studio-core/core.ts` 会接触文件系统，因此这里只用 `import type`。
 */
import * as React from 'react';
import { appHref } from '../../app/links.ts';
import { RBadge, RButton, REmptyState, RPageHead, ReactCheckbox, ReactDialog, ReactInput, ReactSelect, ReactTable, type ReactBadgeTone } from '../../app/renderers/react/ui.ts';
import { staticColumn } from '../../app/ui.ts';
import type { StudioMilestoneProgress, StudioPlan } from '../../studio-core/core.ts';
import type { ModuleRouteView } from '../../app/types.ts';

const h = React.createElement;

export interface StudioProfileFacts {
  kind: string;
  projectKind: string;
  templateId: string;
  templateVersion: string;
  renderMode: string;
}

export interface StudioLinks {
  start: string;
  projects: string;
  workspace: string;
}

export interface StudioDraftFact {
  name: string;
  href: string;
  intent: string;
  planModules: number;
  openEntries: number;
  approvedDecisions: number;
}

export interface StudioProjectFact {
  memberId: string;
  intent: string;
  hasPlan: boolean;
  planModules: number;
  approvedDecisions: number;
  openEntries: number;
  acceptancePending: number;
}

export interface StudioEntryFacts {
  id: string;
  kind: string;
  status: string;
  statement: string;
  approvedBy?: string;
}

export type StudioData =
  | { kind: 'no-workspace'; links: StudioLinks }
  | {
      kind: 'start';
      links: StudioLinks;
      workspaceRoot: string;
      profiles: StudioProfileFacts[];
      pendingDrafts: StudioDraftFact[];
      drafts: StudioProjectFact[];
    }
  | {
      kind: 'missing-draft';
      links: StudioLinks;
    }
  | {
      kind: 'draft';
      links: StudioLinks;
      name: string;
      template: string;
      /** 规划与步骤都是纯值：`view` 不再回读上下文或磁盘。 */
      plan: StudioPlan;
      steps: StudioMilestoneProgress[];
      intent: string;
      entries: StudioEntryFacts[];
      approvable: StudioEntryFacts[];
      approvedCount: number;
    };

function entryTone(kind: string): ReactBadgeTone {
  return kind === 'approved-decision' ? 'ok' : kind === 'unknown' ? 'warn' : 'neutral';
}

function entryBadge(entry: { kind: string; status: string }): React.ReactElement {
  return h(RBadge, { tone: entryTone(entry.kind) }, `${entry.kind} / ${entry.status}`);
}

function taskBadge(status: string): React.ReactElement {
  if (status === 'completed') return h(RBadge, { tone: 'ok' }, '已完成');
  if (status === 'open') return h(RBadge, null, '未开工');
  return h(RBadge, { tone: 'warn' }, '未登记任务');
}

function acceptanceBadge(status: string): React.ReactElement {
  if (status === 'passed') return h(RBadge, { tone: 'ok' }, '验收通过');
  if (status === 'failed') return h(RBadge, { tone: 'danger' }, '验收未通过');
  if (status === 'pending') return h(RBadge, null, '待验收');
  return h(RBadge, { tone: 'warn' }, '未登记验收');
}

function renderSteps(plan: StudioPlan, steps: readonly StudioMilestoneProgress[]): React.ReactNode {
  const done = steps.filter((step) => step.taskStatus === 'completed').length;
  const rows = steps.map((step) => ({
    id: `${step.id}-${step.step}`,
    step: step.step,
    total: step.total,
    milestone: step.id,
    title: step.title,
    slice: step.slice,
    acceptance: step.acceptance,
    taskStatus: step.taskStatus,
    acceptanceStatus: step.acceptanceStatus,
  }));
  const stepsTable = h(ReactTable, {
    columns: [
      staticColumn('step', '步骤'),
      staticColumn('milestone', '里程碑'),
      staticColumn('slice', '交付切片'),
      staticColumn('acceptance', '验收条件'),
      staticColumn('taskStatus', '状态'),
    ],
    rows,
    rowKey: 'id',
    'aria-label': '分步推演',
    renderCell: (row: Record<string, unknown>, col: { field: string }) => {
      switch (col.field) {
        case 'step': return h(React.Fragment, null,
          h('strong', null, `第 ${row['step']} 步`),
          h('div', { className: 'kw-muted' }, `共 ${row['total']} 步`));
        case 'milestone': return h(React.Fragment, null,
          h('strong', null, String(row['milestone'])),
          h('div', { className: 'kw-muted' }, String(row['title'])));
        case 'taskStatus': return h(React.Fragment, null,
          taskBadge(String(row['taskStatus'])), ' ', acceptanceBadge(String(row['acceptanceStatus'])));
        default: return String(row[col.field] ?? '');
      }
    },
  });
  const source = plan.source === 'ai' ? h(RBadge, { tone: 'ok' }, 'AI 技术主控定制') : h(RBadge, { tone: 'warn' }, '基线模板切片');
  return h(React.Fragment, null,
    h('div', { className: 'kw-inline' },
      h('h3', null, '分步推演'),
      h(RBadge, null, `共 ${steps.length} 步`),
      h(RBadge, { tone: done > 0 ? 'ok' : 'neutral' }, `已完成 ${done} 步`),
      source),
    h('p', { className: 'kw-muted' }, '按里程碑顺序推进：前一步没有通过验收，后一步不开始。验收条件为规划原文，本页只展示任务与验收状态，不自行判定是否通过。'),
    stepsTable,
    plan.source === 'baseline'
      ? h('p', { className: 'kw-muted' }, '这些切片由 Studio 基线生成器按需求模板产出，还不是针对本需求的定制推演；换成 AI 技术主控定制的规划（source=ai）后会逐条贴合本需求。')
      : h('p', { className: 'kw-muted' }, '这些切片来自 AI 技术主控维护的定制规划。'));
}

function renderPlan(plan: StudioPlan, steps: readonly StudioMilestoneProgress[]): React.ReactNode {
  const list = (items: readonly string[]): React.ReactElement => h('ul', { className: 'kw-list' },
    items.map((item, index) => h('li', { key: index }, item)));
  const modules = h(ReactTable, {
    columns: [staticColumn('module', '模块'), staticColumn('responsibility', '职责'), staticColumn('directory', '目录 / 入口')],
    rows: plan.modules.map((mod) => ({
      id: mod.id,
      module: mod.id,
      name: mod.name,
      responsibility: mod.responsibility,
      directory: mod.directory,
      entrypoint: mod.entrypoint,
    })),
    rowKey: 'id',
    'aria-label': '模块与职责',
    renderCell: (row: Record<string, unknown>, col: { field: string }) => {
      if (col.field === 'module') return h(React.Fragment, null,
        h('strong', null, String(row['module'])),
        h('div', { className: 'kw-muted' }, String(row['name'])));
      if (col.field === 'directory') return h(React.Fragment, null,
        h('code', null, String(row['directory'])),
        h('div', { className: 'kw-muted' }, h('code', null, String(row['entrypoint']))));
      return String(row[col.field] ?? '');
    },
  });
  const directories = plan.directories.map((dir, index) => h('li', { key: index },
    h('code', null, dir.path),
    h('span', { className: 'kw-muted' }, dir.purpose)));
  return h('div', { className: 'kw-stack' },
    h('div', { className: 'kw-inline' },
      h('h2', { className: 'kw-section-title' }, '技术规划'),
      h(RBadge, null, plan.source === 'ai' ? 'AI 技术主控方案' : 'Studio 基线方案'),
      h(RBadge, null, `模块 ${plan.modules.length} 个`),
      h(RBadge, null, `里程碑 ${plan.milestones.length} 个`)),
    h('p', { className: 'kw-muted' }, plan.summary),
    h('div', { className: 'kw-grid' },
      h('div', { className: 'kw-card' }, h('h3', null, '目标用户'), list(plan.targetUsers)),
      h('div', { className: 'kw-card' }, h('h3', null, '首期场景'), list(plan.coreScenarios)),
      h('div', { className: 'kw-card' }, h('h3', null, '首期范围'), list(plan.inScope)),
      h('div', { className: 'kw-card' }, h('h3', null, '不做范围'), list(plan.outOfScope))),
    h('h3', null, '模块与职责'),
    modules,
    h('h3', null, '目录规划'),
    h('ul', { className: 'kw-list' }, directories),
    h('div', { className: 'kw-grid' },
      h('div', { className: 'kw-card' }, h('h3', null, '数据与契约'), list(plan.dataAndContracts)),
      h('div', { className: 'kw-card' }, h('h3', null, '验证方式'), list(plan.verification))),
    renderSteps(plan, steps));
}

function renderFormActions(draftName: string, approvedCount: number): React.ReactNode {
  const createDialog = h(ReactDialog, {
    id: 'studio-create-confirm',
    defaultOpen: false,
    title: '创建独立项目',
    size: 'sm',
    footer: [
      h(RButton, { key: 'cancel', variant: 'plain', type: 'button', 'data-kw-dialog-cancel': 'true' }, '取消'),
      h(RButton, { key: 'confirm', type: 'button', 'data-kw-dialog-confirm': 'true' }, '确认创建'),
    ],
  }, [
    '将按已批准规划创建独立项目 ',
    h('strong', { key: 'name' }, draftName),
    '：写入 kaiwu.project.json、创建模块目录与入口骨架，并把任务与验收写入 project-context.json；项目会创建在独立 Git 仓库中，此动作不可撤销。',
  ]);
  if (approvedCount === 0) return h(REmptyState, { message: '还没有用户显式批准的产品决策；完成第 2 步后，创建项目按钮才会出现。' });
  return h(React.Fragment, null,
    h('form', { className: 'kw-form kw-card', 'data-kw-post': '', 'data-kw-confirm': 'studio-create-confirm', action: `/api/studio/drafts/${encodeURIComponent(draftName)}/create` },
      h('h2', { className: 'kw-section-title' }, '3 按规划创建独立项目'),
      h('p', { className: 'kw-muted' }, '将按上方技术规划写入 kaiwu.project.json、创建模块目录与入口骨架，并把任务和验收写入 project-context.json；项目会创建在独立 Git 仓库中。'),
      h(RButton, { type: 'submit' }, '按已批准规划创建独立项目'),
      h('p', { className: 'kw-form-error', role: 'alert' })),
    createDialog);
}

function viewDraft(data: Extract<StudioData, { kind: 'draft' }>): React.ReactNode {
  const entryRows = data.entries.map((entry, index) => h('li', { key: entry.id || index },
    entryBadge(entry),
    h('span', { className: 'kw-inline' }, entry.statement),
    entry.approvedBy ? h('span', { className: 'kw-meta' }, `批准人：${entry.approvedBy}`) : null));
  const approvalForm = data.approvable.length
    ? h('form', { className: 'kw-form kw-card', 'data-kw-post': '', action: `/api/studio/drafts/${encodeURIComponent(data.name)}/approve` },
      h('h2', { className: 'kw-section-title' }, '2 显式批准产品决策'),
      h('p', { className: 'kw-muted' }, '勾选你认可的产品范围与模板建议，并填写批准人。AI 建议、假设和任务不能被当作已批准需求。'),
      h('div', { className: 'kw-stack' }, data.approvable.map((entry) => h(ReactCheckbox, { key: entry.id, name: 'ids', value: entry.id },
        [entryBadge(entry), ' ', entry.statement]))),
      h(ReactInput, { name: 'approvedBy', label: '批准人（必填）', required: true, placeholder: '你的名字' }),
      h(RButton, { type: 'submit' }, '批准所选产品决策'),
      h('p', { className: 'kw-form-error', role: 'alert' }))
    : h(REmptyState, { message: '没有待批准的条目。' });
  return h(React.Fragment, null,
    h(RPageHead, {
      title: '创建应用',
      subtitle: `草稿 ${data.name} · 模板 ${data.template}`,
      actions: h(RButton, { href: data.links.start, variant: 'plain' }, '返回创建应用'),
    }),
    h('div', { className: 'kw-stack' },
      h('div', { className: 'kw-card' },
        h('div', { className: 'kw-inline' }, h('h2', { className: 'kw-section-title' }, '1 产品需求与规划'), h(RBadge, null, data.intent)),
        renderPlan(data.plan, data.steps)),
      h('div', { className: 'kw-card' },
        h('h2', { className: 'kw-section-title' }, '产品上下文（用户决策）'),
        h('ul', { className: 'kw-list' }, entryRows)),
      approvalForm,
      renderFormActions(data.name, data.approvedCount)));
}

function viewStart(data: Extract<StudioData, { kind: 'start' }>): React.ReactNode {
  const templates = data.profiles.length
    ? h('ul', { className: 'kw-list' }, data.profiles.map((profile) => h('li', { key: profile.kind },
      h('strong', null, profile.kind),
      h(RBadge, null, profile.projectKind),
      h(RBadge, null, profile.renderMode),
      h('span', { className: 'kw-meta' }, `模板 ${profile.templateId} @ ${profile.templateVersion}`))))
    : h(REmptyState, { message: '没有可用的产品模板。' });
  const pending = data.pendingDrafts.length
    ? h('ul', { className: 'kw-list' }, data.pendingDrafts.map((draft) => h('li', { key: draft.name },
      h('a', { className: 'kw-link', href: draft.href }, h('strong', null, draft.name)),
      h('span', { className: 'kw-muted' }, draft.intent),
      h('span', { className: 'kw-meta' },
        h(RBadge, { tone: 'ok' }, `规划模块 ${draft.planModules}`),
        h(RBadge, null, `待确认 ${draft.openEntries}`),
        h(RBadge, { tone: draft.approvedDecisions > 0 ? 'ok' : 'warn' }, `已批准 ${draft.approvedDecisions}`)))))
    : h(REmptyState, { message: '还没有待确认的规划草稿。' });
  const projects = data.drafts.length
    ? h('ul', { className: 'kw-list' }, data.drafts.map((draft) => h('li', { key: draft.memberId },
      h('strong', null, draft.memberId),
      h('span', { className: 'kw-muted' }, draft.intent),
      h('span', { className: 'kw-meta' },
        h(RBadge, { tone: draft.hasPlan ? 'ok' : 'warn' }, `规划模块 ${draft.planModules}`),
        h(RBadge, { tone: draft.approvedDecisions > 0 ? 'ok' : 'warn' }, `已批准决策 ${draft.approvedDecisions}`),
        h(RBadge, null, `待确认 ${draft.openEntries}`),
        h(RBadge, null, `待验收 ${draft.acceptancePending}`)))))
    : h(REmptyState, { message: '还没有带产品上下文的项目。' });

  return h(React.Fragment, null,
    h(RPageHead, {
      title: '创建应用',
      subtitle: 'Studio · 先规划，再确认，后按方案创建',
      actions: h(RButton, { href: data.links.projects, variant: 'plain' }, '查看已有项目'),
    }),
    h('div', { className: 'kw-card' },
      h('div', { className: 'kw-inline' }, h('h2', { className: 'kw-section-title' }, '从一句需求开始'), h(RBadge, null, '不写源码，先生成规划')),
      h('p', { className: 'kw-muted' }, 'Studio 生成未批准的产品上下文和可校验的技术规划（产品范围、模块边界、目录结构、验证方式与切片里程碑）。技术方案由 AI 技术主控维护，你只需要确认业务范围并填写批准人。'),
      h('form', { className: 'kw-form', 'data-kw-post': '', action: '/api/studio/drafts', method: 'post' },
        h(ReactInput, { name: 'requirement', label: '自然语言需求', multiline: true, required: true, placeholder: '例如：我想做一个个人博客官网，展示文章并支持搜索' }),
        h('div', { className: 'kw-form-row' },
          h(ReactInput, { name: 'name', label: '项目名称（slug，可选）', type: 'text', placeholder: '自动从需求推导' }),
          h(ReactSelect, { name: 'template', label: '模板提示', value: data.profiles[0]?.kind, options: data.profiles.map((profile) => ({ value: profile.kind, label: profile.kind })) })),
        h(RButton, { type: 'submit' }, '生成规划草案'),
        h('p', { className: 'kw-form-error', role: 'alert' }))),
    h('div', { className: 'kw-grid' },
      h('div', { className: 'kw-card' },
        h('h2', { className: 'kw-section-title' }, '工作区'),
        h('dl', { className: 'kw-dl' },
          h('dt', null, '工作区'), h('dd', null, h('code', null, data.workspaceRoot)),
          h('dt', null, '待确认草稿'), h('dd', null, `${data.pendingDrafts.length} 个`),
          h('dt', null, '已有项目'), h('dd', null, `${data.drafts.length} 个`))),
      h('div', { className: 'kw-card' },
        h('h2', { className: 'kw-section-title' }, '工作流'),
        h('ol', { className: 'kw-list' },
          h('li', null, h('strong', null, '1 描述目标'), h('span', { className: 'kw-muted' }, '生成产品上下文 + 技术规划，尚未批准')),
          h('li', null, h('strong', null, '2 确认规划'), h('span', { className: 'kw-muted' }, '勾选批准的产品决策，填写批准人')),
          h('li', null, h('strong', null, '3 创建项目'), h('span', { className: 'kw-muted' }, '按规划生成模块目录、清单、任务与验收'))))),
    h('h2', { className: 'kw-section-title' }, `待确认草稿（${data.pendingDrafts.length}）`),
    pending,
    h('h2', { className: 'kw-section-title' }, `已有产品上下文（${data.drafts.length}）`),
    projects,
    h('h2', { className: 'kw-section-title' }, `可用产品模板（${data.profiles.length}）`),
    templates);
}

export const studioPageView: ModuleRouteView<StudioData> = {
  view(data: StudioData): React.ReactNode {
    if (data.kind === 'no-workspace') {
      return h(React.Fragment, null,
        h(RPageHead, { title: '创建应用', subtitle: 'Studio · 规划 → 确认 → 按方案创建独立项目' }),
        h(REmptyState, {
          message: '尚未打开本地工作区。请先初始化工作区，再用 --workspace 指定给统一应用：node kaiwu.ts workspace init --dir <目录> && node kaiwu.ts app --workspace <目录>',
          action: h(RButton, { href: data.links.workspace }, '查看工作区入口'),
        }));
    }
    if (data.kind === 'missing-draft') {
      return h(React.Fragment, null,
        h(RPageHead, { title: '创建应用', subtitle: '草稿详情' }),
        h(REmptyState, {
          message: '草稿不存在或已失效。',
          action: h(RButton, { href: data.links.start, variant: 'plain' }, '返回创建应用'),
        }));
    }
    return data.kind === 'draft' ? viewDraft(data) : viewStart(data);
  },
};
