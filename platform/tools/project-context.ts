#!/usr/bin/env node
/**
 * 读取并校验独立产品的项目上下文（kaiwu.project-context/1）。
 * 平台侧只做读取/校验与摘要，不替产品写业务事实；产品内由 project-gate 同样校验。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SELF_PATH = fileURLToPath(import.meta.url);
const GATE_CONTEXT_MODULE = path.resolve(
  path.dirname(SELF_PATH),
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

function failSummary(projectId: string, contextPath: string, errors: string[]): ProjectContextSummary {
  return {
    ok: false,
    projectId,
    contextPath,
    errors,
    counts: {},
    approvedDecisions: [],
    openUnknowns: [],
    openSuggestions: [],
    pendingAcceptance: [],
    notRunEvidence: [],
  };
}

/** 目标真实路径必须严格位于已解析的产品真实根目录内部（不允许等于根目录本身）。 */
function isStrictlyInside(rootReal: string, targetReal: string): boolean {
  const rel = path.relative(rootReal, targetReal);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function resolveRealFile(rootReal: string, lexicalAbs: string, label: string): { ok: true; realPath: string } | { ok: false; error: string } {
  let realPath: string;
  try {
    realPath = fs.realpathSync(lexicalAbs);
  } catch (error) {
    return { ok: false, error: `无法解析${label}真实路径：${error instanceof Error ? error.message : String(error)}` };
  }
  if (!isStrictlyInside(rootReal, realPath)) {
    return { ok: false, error: `${label}真实路径越出产品根目录：${lexicalAbs}` };
  }
  try {
    if (!fs.statSync(realPath).isFile()) return { ok: false, error: `${label}不是普通文件：${lexicalAbs}` };
  } catch (error) {
    return { ok: false, error: `无法解析${label}真实路径：${error instanceof Error ? error.message : String(error)}` };
  }
  return { ok: true, realPath };
}

export async function inspectProjectContext(projectDir: string): Promise<ProjectContextSummary> {
  let root: string;
  try {
    root = fs.realpathSync(path.resolve(projectDir));
    if (!fs.statSync(root).isDirectory()) {
      return failSummary('', '', [`无法解析产品根目录真实路径：不是目录（${projectDir}）`]);
    }
  } catch (error) {
    return failSummary('', '', [`无法解析产品根目录真实路径：${error instanceof Error ? error.message : String(error)}`]);
  }
  const configFile = resolveRealFile(root, path.join(root, 'project.config.json'), '产品声明 project.config.json ');
  if (!configFile.ok) {
    return failSummary('', '', [configFile.error.startsWith('无法解析') ? `无法读取产品声明 project.config.json：${configFile.error}` : configFile.error]);
  }
  let config: Record<string, unknown>;
  try {
    config = JSON.parse(fs.readFileSync(configFile.realPath, 'utf8')) as Record<string, unknown>;
  } catch (error) {
    return failSummary('', '', [`无法读取产品声明 project.config.json：${error instanceof Error ? error.message : String(error)}`]);
  }
  const projectId = typeof config.id === 'string' ? config.id : '';
  const declared = config.projectContext;
  const contextRel = typeof declared === 'string' && declared.trim() ? declared.trim() : 'project-context.json';
  const contextAbs = path.resolve(root, contextRel);
  const rel = path.relative(root, contextAbs);
  if (rel === '' || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    return failSummary(projectId, contextRel, [`项目上下文路径越出产品根目录：${contextRel}`]);
  }
  const contextFile = resolveRealFile(root, contextAbs, '项目上下文');
  if (!contextFile.ok) {
    const error = contextFile.error.startsWith('无法解析')
      ? `无法读取项目上下文：${contextRel}（${contextFile.error}）`
      : contextFile.error;
    return failSummary(projectId, contextRel, [error]);
  }
  let mod: ContextModule;
  try {
    mod = await loadContextModule();
  } catch (error) {
    return failSummary(projectId, contextRel, [`无法加载项目上下文校验模块：${error instanceof Error ? error.message : String(error)}`]);
  }
  let value: unknown;
  try {
    value = JSON.parse(fs.readFileSync(contextFile.realPath, 'utf8'));
  } catch (error) {
    return failSummary(projectId, contextRel, [`无法读取项目上下文或 JSON 无效：${contextRel}（${error instanceof Error ? error.message : String(error)}）`]);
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

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(SELF_PATH)) {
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