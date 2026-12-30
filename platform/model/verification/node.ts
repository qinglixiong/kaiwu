/**
 * Verification Node 执行器：真实执行模型图校验、共址实现清单校验、存储 TCK 与 HTTP 契约探针，再汇总成统一报告。
 * 外部可注入任意异步验证探针（测试或 CI 可替换为不同数据源），所有异常都被捕获记为 failed check 而不中断其他检查。
 */
import fs from 'node:fs';
import path from 'node:path';
import { modelRefKey, validateModelGraph } from '../shared/index.ts';
import { evaluateConformance } from '../engine/conformance.ts';
import type { ModelGraph } from '../shared/index.ts';
import type { ApiOperationSpec } from '../backend/types.ts';
import { probeApiOperation } from '../engine/contract-probe.ts';
import { validateRealizationsDocument } from '../../public/contracts/model-system/src/index.ts';
import { runNodeStoragePortConformance } from '../../public/contracts/storage-port/src/node.ts';
import type { RecordStore, StoreOptions } from '../../public/contracts/storage-port/src/index.ts';
import { collectRealizationCatalog } from '../../tools/discover-model-realizations.ts';
import { summarizeVerification } from './index.ts';
import type { ModelVerificationCheck, ModelVerificationReport, VerificationCheckKind } from './index.ts';

export interface InjectedVerificationTask {
  readonly id: string;
  readonly target: string;
  readonly kind?: VerificationCheckKind;
  readonly run: () => Promise<{ readonly ok: boolean; readonly summary: string; readonly details?: unknown }>;
}

export interface RunModelVerificationOptions {
  readonly graph?: ModelGraph;
  readonly includeConformance?: boolean;
  /** 显式传入的共址 realizations.json 文档（纯内存模式），或者提供 scanRepoRoot 扫仓库。 */
  readonly realizationsDocs?: readonly unknown[];
  readonly scanRepoRoot?: string;
  readonly tasks?: readonly InjectedVerificationTask[];
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export async function runModelVerificationSuite(options: RunModelVerificationOptions = {}): Promise<ModelVerificationReport> {
  const checks: ModelVerificationCheck[] = [];

  if (options.graph) {
    try {
      const diagnostics = validateModelGraph(options.graph, { strictReferences: true }).filter((d) => d.severity === 'error');
      if (diagnostics.length === 0) {
        checks.push({ id: 'model-graph-invariants', kind: 'graph', target: 'ModelGraph', status: 'passed', summary: `全量图不变量通过（${options.graph.nodes.length} 节点）` });
      } else {
        diagnostics.forEach((d, idx) => {
          checks.push({
            id: `graph-diagnostic-${idx}-${d.code}`,
            kind: 'graph',
            target: d.ref ? modelRefKey(d.ref) : 'ModelGraph',
            status: 'failed',
            summary: `${d.code}: ${d.message}`,
            ...(d.ref ? { relatedRef: d.ref } : {}),
          });
        });
      }
      if (options.includeConformance !== false) {
        const conf = evaluateConformance(options.graph);
        checks.push({
          id: 'conformance-engine',
          kind: 'conformance',
          target: 'ModelGraph',
          status: 'passed',
          summary: `合规引擎执行成功（注意：引擎运行成功 ≠ 业务模型全合规）；当前已知待办缺口 ${conf.plan.length} 个`,
          details: { summary: conf.summary, engineExecution: 'passed', knownGapCount: conf.plan.length, businessCompliance: conf.plan.length === 0 ? 'no-known-gaps' : 'known-gaps-present' },
        });
      }
    } catch (e) {
      checks.push({ id: 'model-graph-invariants-error', kind: 'graph', target: 'ModelGraph', status: 'failed', summary: `图校验抛异常：${errText(e)}` });
    }
  }

  if (options.realizationsDocs) {
    options.realizationsDocs.forEach((doc, idx) => {
      const parsed = validateRealizationsDocument(doc);
      checks.push({
        id: `realizations-doc-${idx}`,
        kind: 'schema',
        target: `realizations[${idx}]`,
        status: parsed.ok ? 'passed' : 'failed',
        summary: parsed.ok ? 'realizations.json 结构校验通过' : `结构校验失败：${parsed.errors.join('；')}`,
      });
    });
  }
  if (options.scanRepoRoot) {
    try {
      const cat = collectRealizationCatalog(options.scanRepoRoot);
      const missingEntrypoints: string[] = [];
      for (const item of cat.items) {
        const ep = item.realization.entrypoint;
        if (!fs.existsSync(path.join(options.scanRepoRoot, ep))) missingEntrypoints.push(`${item.realization.slot}/${item.realization.id} -> ${ep}`);
      }
      const graphNodeKeys = options.graph ? new Set(options.graph.nodes.map((n) => modelRefKey(n.meta.ref))) : null;
      const missingImplements: string[] = [];
      if (graphNodeKeys) {
        for (const item of cat.items) {
          for (const spec of item.realization.implements) {
            if (!graphNodeKeys.has(spec)) missingImplements.push(`${item.realization.slot}/${item.realization.id} -> ${spec}`);
          }
        }
      }
      const registryProblems = [
        ...(cat.items.length === 0 ? ['扫描范围内未发现任何 realizations.json 条目（空扫描不算验证通过）'] : []),
        ...(missingEntrypoints.length > 0 ? [`入口文件不存在（${missingEntrypoints.length}）：${missingEntrypoints.join('；')}`] : []),
        ...(missingImplements.length > 0 ? [`implements 规范不在模型图中（${missingImplements.length}）：${missingImplements.join('；')}`] : []),
      ];
      checks.push({
        id: 'realizations-catalog-scan',
        kind: 'registry',
        target: options.scanRepoRoot,
        status: registryProblems.length === 0 ? 'passed' : 'failed',
        summary: registryProblems.length === 0
          ? `共址实现清单通过：${cat.items.length} 条登记无重复、entrypoint 文件全部存在${graphNodeKeys ? '、implements 规范引用全部命中模型图' : ''}`
          : `共址实现清单登记后核验未通过：${registryProblems.join('；')}`,
        details: { count: cat.items.length, missingEntrypoints, missingImplements },
      });
    } catch (e) {
      checks.push({ id: 'realizations-catalog-scan', kind: 'registry', target: options.scanRepoRoot, status: 'failed', summary: errText(e) });
    }
  }

  for (const task of options.tasks ?? []) {
    const kind = task.kind ?? 'probe';
    try {
      const r = await task.run();
      checks.push({
        id: task.id,
        kind,
        target: task.target,
        status: r.ok ? 'passed' : 'failed',
        summary: r.summary,
        ...(r.details !== undefined ? { details: r.details } : {}),
      });
    } catch (e) {
      checks.push({ id: task.id, kind, target: task.target, status: 'failed', summary: `执行异常：${errText(e)}` });
    }
  }

  return summarizeVerification(checks);
}

/** 真实 HTTP 契约探针任务：调用 engine/contract-probe.ts 向真实 URL 发请求并校验状态码与 JSON Schema。 */
export function httpProbeVerificationTask(input: {
  readonly id: string;
  readonly baseUrl: string;
  readonly operation: ApiOperationSpec;
  readonly options?: Parameters<typeof probeApiOperation>[2];
}): InjectedVerificationTask {
  return {
    id: input.id,
    target: `${input.operation.method} ${input.operation.path}`,
    kind: 'probe',
    run: async () => {
      const r = await probeApiOperation(input.baseUrl, input.operation, input.options);
      return {
        ok: r.ok,
        summary: r.ok
          ? `HTTP 探针通过（${r.actualStatus}）`
          : `HTTP 探针未通过：实际状态 ${r.actualStatus}（期望 ${r.expectedStatus}），Schema 错误 ${r.schemaErrors.join('; ')}`,
        details: { actualStatus: r.actualStatus, schemaErrors: r.schemaErrors, bodyPreview: r.bodyPreview },
      };
    },
  };
}

/** 真实存储 TCK 任务：运行 storage-port 的完整一致性测试套件。 */
export function storageTckVerificationTask(adapter: string, createStore: (options: StoreOptions) => RecordStore): InjectedVerificationTask {
  return {
    id: `tck-${adapter}`,
    target: adapter,
    kind: 'tck',
    run: async () => {
      const report = runNodeStoragePortConformance(adapter, createStore);
      return {
        ok: report.ok,
        summary: report.ok
          ? `存储 TCK 全通过（${report.passed}/${report.total}）`
          : `存储 TCK 未通过：${report.failed}/${report.total} 项失败`,
        details: { passed: report.passed, failed: report.failed, total: report.total },
      };
    },
  };
}
