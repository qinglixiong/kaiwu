#!/usr/bin/env node
/**
 * 读取并校验独立产品的项目上下文（kaiwu.project-context/1）。
 * 平台侧只做读取/校验与摘要，不替产品写业务事实；产品内由 project-gate 同样校验。
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const GATE_CONTEXT_MODULE = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '../public/test-suites/project-gate/src/schema.ts',
);

interface ContextEntry {
  id: string;
  kind: string;
  statement: string;
  status: string;
  approvedBy?: string;
}

interface AcceptanceItem {
  id: string;
  statement: string;
  status: string;
}

interface EvidenceItem {
  kind: string;
  summary: string;
  result: string;
}

export interface ProjectContextSummary {
  ok: boolean;
  projectId: string;
  contextPath: string;
  errors: string[];
  counts: Record<string, number>;
  approvedDecisions: Array<{ id: string; approvedBy?: string; statement: string }>;
  openUnknowns: Array<{ id: string; statement: string }>;
  openSuggestions: Array<{ id: string; statement: string }>;
  pendingAcceptance: string[];
  notRunEvidence: string[];
}

type ContextModule = typeof import('../public/test-suites/project-gate/src/schema.ts');
let contextModule: ContextModule | null = null;
async function loadContextModule(): Promise<ContextModule> {
  if (!contextModule) contextModule = await import(pathToFileURL(GATE_CONTEXT_MODULE).href) as ContextModule;
  return contextModule;
}

export async function inspectProjectContext(projectDir: string): Promise<ProjectContextSummary> {
  const root = path.resolve(projectDir);
  const configPath = path.join(root, 'project.config.json');
  let config: Record<string, unknown>;
  try {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<string, unknown>;
  } catch (error) {
    return {
      ok: false,
      projectId: '',
      contextPath: '',
      errors: [`无法读取产品声明 project.config.json：${error instanceof Error ? error.message : String(error)}`],
      counts: {},
      approvedDecisions: [],
      openUnknowns: [],
      openSuggestions: [],
      pendingAcceptance: [],
      notRunEvidence: [],
    };
  }
  const projectId = typeof config.id === 'string' ? config.id : '';
  const declared = config.projectContext;
  const contextRel = typeof declared === 'string' && declared.trim() ? declared.trim() : 'project-context.json';
  const contextAbs = path.resolve(root, contextRel);
  const rel = path.relative(root, contextAbs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return {
      ok: false,
      projectId,
      contextPath: contextRel,
      errors: [`项目上下文路径越出产品根目录：${contextRel}`],
      counts: {},
      approvedDecisions: [],
      openUnknowns: [],
      openSuggestions: [],
      pendingAcceptance: [],
      notRunEvidence: [],
    };
  }
  const mod = await loadContextModule();
  let value: unknown;
  try {
    value = JSON.parse(fs.readFileSync(contextAbs, 'utf8'));
  } catch (error) {
    return {
      ok: false,
      projectId,
      contextPath: contextRel,
      errors: [`无法读取项目上下文或 JSON 无效：${contextRel}（${error instanceof Error ? error.message : String(error)}）`],
      counts: {},
      approvedDecisions: [],
      openUnknowns: [],
      openSuggestions: [],
      pendingAcceptance: [],
      notRunEvidence: [],
    };
  }
  const validation = mod.validateProjectContext(value, projectId || undefined);
  const record = value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const entries = Array.isArray(record.entries) ? record.entries as ContextEntry[] : [];
  const acceptance = Array.isArray(record.acceptance) ? record.acceptance as AcceptanceItem[] : [];
  const evidence = Array.isArray(record.evidence) ? record.evidence as EvidenceItem[] : [];
  const counts: Record<string, number> = {};
  for (const entry of entries) counts[entry.kind] = (counts[entry.kind] ?? 0) + 1;
  return {
    ok: validation.ok,
    projectId,
    contextPath: contextRel,
    errors: validation.errors,
    counts,
    approvedDecisions: entries.filter((e) => e.kind === 'approved-decision').map((e) => (e.approvedBy !== undefined ? { id: e.id, approvedBy: e.approvedBy, statement: e.statement } : { id: e.id, statement: e.statement })),
    openUnknowns: entries.filter((e) => e.kind === 'unknown' && e.status === 'open').map((e) => ({ id: e.id, statement: e.statement })),
    openSuggestions: entries.filter((e) => e.kind === 'ai-suggestion' && e.status === 'open').map((e) => ({ id: e.id, statement: e.statement })),
    pendingAcceptance: acceptance.filter((a) => a.status === 'pending').map((a) => a.id),
    notRunEvidence: evidence.filter((e) => e.result === 'not-run').map((e) => e.summary),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const dir = args.find((a) => !a.startsWith('--'));
  if (!dir) {
    console.error('用法：node platform/tools/project-context.ts <产品目录> [--json]');
    process.exit(2);
  }
  inspectProjectContext(dir).then((summary) => {
    if (json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(`项目上下文：${summary.projectId || '(未识别)'} · ${summary.contextPath || '(未声明)'}`);
      console.log('类别计数：' + Object.entries(summary.counts).map(([k, v]) => `${k}=${v}`).join(' ') || '无');
      console.log(`已批准决策：${summary.approvedDecisions.length}；未决未知：${summary.openUnknowns.length}；未确认 AI 建议：${summary.openSuggestions.length}`);
      console.log(`待验收：${summary.pendingAcceptance.length}；未运行证据：${summary.notRunEvidence.length}`);
      for (const error of summary.errors) console.error('  - ' + error);
    }
    process.exitCode = summary.ok ? 0 : 1;
  }).catch((error: unknown) => {
    console.error('[project-context] ' + (error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  });
}