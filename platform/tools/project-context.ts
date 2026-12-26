#!/usr/bin/env node
/**
 * 读取并校验独立产品的项目上下文（kaiwu.project-context/1）。
 *
 * 声明入口（T1 单轨化）：
 * - 首选 `kaiwu.project.json`（S03 `kaiwu.project/1`，通过 project-model 的 loadProjectManifest 加载校验），
 *   projectId 取 manifest.projectId；上下文相对路径默认 `project-context.json`，可由 metadata['kaiwu.product'].projectContext 声明。
 * - 仅当项目没有 `kaiwu.project.json` 时，才只读回退读取旧 `project.config.json`（legacy 兼容诊断，输出 warnings）；
 *   存在新声明但无效时不回退，直接报错。
 * 平台侧只做读取/校验与摘要，不替产品写业务事实；上下文语义校验仍由项目准入模块完成。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SELF_PATH = fileURLToPath(import.meta.url);
const GATE_CONTEXT_MODULE = path.resolve(
  path.dirname(SELF_PATH),
  '../public/test-suites/project-gate/src/schema.ts',
);
const PROJECT_MODEL_MODULE = path.resolve(
  path.dirname(SELF_PATH),
  '../public/contracts/project-model/src/index.ts',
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

export type ContextDeclaration = 'kaiwu.project.json' | 'legacy:project.config.json' | '';

export interface ProjectContextSummary {
  ok: boolean;
  declaration: ContextDeclaration;
  projectId: string;
  contextPath: string;
  errors: string[];
  warnings: string[];
  counts: Record<string, number>;
  approvedDecisions: Array<{ id: string; approvedBy?: string; statement: string }>;
  openUnknowns: Array<{ id: string; statement: string }>;
  openSuggestions: Array<{ id: string; statement: string }>;
  pendingAcceptance: string[];
  notRunEvidence: string[];
}

type ContextModule = typeof import('../public/test-suites/project-gate/src/schema.ts');
type ProjectModelModule = typeof import('../public/contracts/project-model/src/index.ts');
let contextModule: ContextModule | null = null;
let projectModelModule: ProjectModelModule | null = null;
async function loadContextModule(): Promise<ContextModule> {
  if (!contextModule) contextModule = await import(pathToFileURL(GATE_CONTEXT_MODULE).href) as ContextModule;
  return contextModule;
}
async function loadProjectModelModule(): Promise<ProjectModelModule> {
  if (!projectModelModule) projectModelModule = await import(pathToFileURL(PROJECT_MODEL_MODULE).href) as ProjectModelModule;
  return projectModelModule;
}

function failSummary(
  projectId: string,
  contextPath: string,
  errors: string[],
  declaration: ContextDeclaration = '',
  warnings: string[] = [],
): ProjectContextSummary {
  return {
    ok: false,
    declaration,
    projectId,
    contextPath,
    errors,
    warnings,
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

interface DeclaredContext {
  declaration: ContextDeclaration;
  projectId: string;
  contextPath: string;
  warnings: string[];
}

async function readDeclaration(root: string): Promise<DeclaredContext> {
  const manifestPath = path.join(root, 'kaiwu.project.json');
  const legacyPath = path.join(root, 'project.config.json');
  const warnings: string[] = [];
  if (fs.existsSync(manifestPath)) {
    const model = await loadProjectModelModule();
    const loaded = await model.loadProjectManifest(root);
    if (!loaded.ok) {
      const details = loaded.diagnostics.slice(0, 8).map((diag) => {
        const pointer = typeof diag.pointer === 'string' && diag.pointer ? ` @ ${diag.pointer}` : '';
        return `${diag.code}${pointer}: ${diag.message}`;
      });
      throw new Error(`kaiwu.project.json 未通过契约校验：${details.join('；')}`);
    }
    const metadata = (loaded.value as unknown as { metadata?: Record<string, Record<string, unknown>> }).metadata;
    const productMeta = metadata?.['kaiwu.product'];
    const declaredContext = productMeta && typeof productMeta.projectContext === 'string' && productMeta.projectContext.trim()
      ? productMeta.projectContext.trim()
      : 'project-context.json';
    return { declaration: 'kaiwu.project.json', projectId: loaded.value.projectId, contextPath: declaredContext, warnings };
  }
  if (fs.existsSync(legacyPath)) {
    const configFile = resolveRealFile(root, legacyPath, '产品声明 project.config.json ');
    if (!configFile.ok) {
      throw new Error(configFile.error.startsWith('无法解析') ? `无法读取产品声明 project.config.json：${configFile.error}` : configFile.error);
    }
    let config: Record<string, unknown>;
    try {
      config = JSON.parse(fs.readFileSync(configFile.realPath, 'utf8')) as Record<string, unknown>;
    } catch (error) {
      throw new Error(`无法读取产品声明 project.config.json：${error instanceof Error ? error.message : String(error)}`);
    }
    warnings.push('使用旧 project.config.json 作只读兼容诊断；新项目请使用 kaiwu.project.json（主声明），旧声明将在后续批次退役');
    const declared = config.projectContext;
    return {
      declaration: 'legacy:project.config.json',
      projectId: typeof config.id === 'string' ? config.id : '',
      contextPath: typeof declared === 'string' && declared.trim() ? declared.trim() : 'project-context.json',
      warnings,
    };
  }
  throw new Error('缺少项目声明：未找到 kaiwu.project.json（新模型）或 project.config.json（legacy 只读兼容）');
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

  let declared: DeclaredContext;
  try {
    declared = await readDeclaration(root);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const declaration: ContextDeclaration = fs.existsSync(path.join(root, 'kaiwu.project.json'))
      ? 'kaiwu.project.json'
      : fs.existsSync(path.join(root, 'project.config.json')) ? 'legacy:project.config.json' : '';
    return failSummary('', '', [message], declaration);
  }
  const { declaration, projectId, warnings } = declared;
  const contextRel = declared.contextPath;
  const contextAbs = path.resolve(root, contextRel);
  const rel = path.relative(root, contextAbs);
  if (rel === '' || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    return failSummary(projectId, contextRel, [`项目上下文路径越出产品根目录：${contextRel}`], declaration, warnings);
  }
  const contextFile = resolveRealFile(root, contextAbs, '项目上下文');
  if (!contextFile.ok) {
    const error = contextFile.error.startsWith('无法解析')
      ? `无法读取项目上下文：${contextRel}（${contextFile.error}）`
      : contextFile.error;
    return failSummary(projectId, contextRel, [error], declaration, warnings);
  }
  let mod: ContextModule;
  try {
    mod = await loadContextModule();
  } catch (error) {
    return failSummary(projectId, contextRel, [`无法加载项目上下文校验模块：${error instanceof Error ? error.message : String(error)}`], declaration, warnings);
  }
  let value: unknown;
  try {
    value = JSON.parse(fs.readFileSync(contextFile.realPath, 'utf8'));
  } catch (error) {
    return failSummary(projectId, contextRel, [`无法读取项目上下文或 JSON 无效：${contextRel}（${error instanceof Error ? error.message : String(error)}）`], declaration, warnings);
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
    declaration,
    projectId,
    contextPath: contextRel,
    errors: validation.errors,
    warnings,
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
      console.log(`项目上下文：${summary.projectId || '(未识别)'} · ${summary.contextPath || '(未声明)'}（声明：${summary.declaration || '无'}）`);
      console.log('类别计数：' + Object.entries(summary.counts).map(([k, v]) => `${k}=${v}`).join(' ') || '无');
      console.log(`已批准决策：${summary.approvedDecisions.length}；未决未知：${summary.openUnknowns.length}；未确认 AI 建议：${summary.openSuggestions.length}`);
      console.log(`待验收：${summary.pendingAcceptance.length}；未运行证据：${summary.notRunEvidence.length}`);
      for (const warning of summary.warnings) console.warn('  ! ' + warning);
      for (const error of summary.errors) console.error('  - ' + error);
    }
    process.exitCode = summary.ok ? 0 : 1;
  }).catch((error: unknown) => {
    console.error('[project-context] ' + (error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  });
}
