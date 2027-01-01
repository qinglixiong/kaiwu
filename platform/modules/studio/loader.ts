/**
 * 创建应用页面的装载层（服务端）：读草稿、推导里程碑，产出可序列化数据。
 *
 * 这里可以接触文件系统；视图在 `page.ts`，客户端只引用视图。
 */
import { appHref } from '../../app/links.ts';
import { draftPath, readStudioDraft, studioMilestoneProgress } from '../../studio-core/core.ts';
import type { TemplateResourceSource } from '../../tools/create-product.ts';
import type { AppContext } from '../../app/types.ts';
import type { StudioData, StudioEntryFacts } from './page.ts';

export function loadStudioStart(ctx: AppContext, params?: Readonly<Record<string, string>>): StudioData {
    const links = {
      start: appHref(ctx, 'studio.start'),
      projects: appHref(ctx, 'projects.list'),
      workspace: appHref(ctx, 'workspace.overview'),
    };
    const draftName = params?.['draft']?.trim();
    if (draftName && ctx.workspace) {
      const source: TemplateResourceSource | undefined = ctx.resourcesRoot === undefined ? undefined : { root: ctx.resourcesRoot };
      const draft = readStudioDraft(draftPath(ctx.workspace.rootPath, draftName), source);
      if (!draft) return { kind: 'missing-draft', links };
      const entries: StudioEntryFacts[] = draft.context.entries.map((entry, index) => ({
        id: entry.id ?? `entry-${index}`,
        kind: entry.kind,
        status: entry.status,
        statement: entry.statement,
        ...(entry.approvedBy === undefined ? {} : { approvedBy: entry.approvedBy }),
      }));
      return {
        kind: 'draft',
        links,
        name: draft.name,
        template: draft.template,
        intent: draft.context.intent,
        plan: draft.plan,
        steps: studioMilestoneProgress(draft.plan, draft.context),
        entries,
        approvable: entries.filter((entry) => ['ai-suggestion', 'user-requirement', 'assumption'].includes(entry.kind) && entry.status === 'open'),
        approvedCount: entries.filter((entry) => entry.kind === 'approved-decision' && entry.status === 'approved').length,
      };
    }
    if (!ctx.workspace) return { kind: 'no-workspace', links };
    return {
      kind: 'start',
      links,
      workspaceRoot: ctx.workspace.rootPath,
      profiles: ctx.profiles.map((profile) => ({
        kind: profile.kind,
        projectKind: profile.projectKind,
        templateId: profile.templateId,
        templateVersion: profile.templateVersion,
        renderMode: profile.renderMode,
      })),
      pendingDrafts: ctx.pendingStudioDrafts.map((draft) => ({
        name: draft.name,
        href: appHref(ctx, 'studio.start', { draft: draft.name }),
        intent: draft.intent,
        planModules: draft.planModules,
        openEntries: draft.openEntries,
        approvedDecisions: draft.approvedDecisions,
      })),
      drafts: ctx.studioDrafts.map((draft) => ({
        memberId: draft.memberId,
        intent: draft.intent,
        hasPlan: draft.hasPlan === true,
        planModules: draft.planModules ?? 0,
        approvedDecisions: draft.approvedDecisions,
        openEntries: draft.openEntries,
        acceptancePending: draft.acceptancePending,
      })),
    };
}
