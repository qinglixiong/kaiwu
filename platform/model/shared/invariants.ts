/** ModelGraph 结构不变量校验：纯函数、可重复执行、诊断代码稳定。 */
import { RELATION_CONTRACTS, type ModelDiagnostic, type ModelEdge, type ModelGraph, type ModelRef, type RelationKind } from './types.ts';
import { metaErrors, modelRefKey } from './ref.ts';
import { indexGraph } from './graph.ts';

export interface GraphValidationOptions {
  /**
   * 严格引用闭合：true 时任何指向图外节点的边都报 DANGLING_EDGE。
   * 默认 true（全平台图必须闭合）；单领域早期测试可用 false 只查域内已挂的边，但推荐直接凑齐被引用片段后跑严格模式。
   */
  readonly strictReferences?: boolean;
}

export const GRAPH_DIAGNOSTIC_CODES = [
  'INVALID_META',
  'DUPLICATE_REF',
  'SELF_RELATION',
  'DUPLICATE_EDGE',
  'DANGLING_EDGE_SOURCE',
  'DANGLING_EDGE_TARGET',
  'RELATION_GROUP_MISMATCH',
  'RESERVED_REQUIREMENT',
  'IMPLEMENTS_LAYER_MISMATCH',
  'LAYER_MISMATCH',
  'SPEC_STATUS_RESERVED',
  'SPEC_IMPLEMENTATION_SOURCE',
  'COMPOSITION_CYCLE',
] as const;

export function validateModelGraph(graph: ModelGraph, options: GraphValidationOptions = {}): readonly ModelDiagnostic[] {
  const strict = options.strictReferences !== false;
  const diagnostics: ModelDiagnostic[] = [];
  const { byKey } = indexGraph(graph);

  const seenRefs = new Set<string>();
  for (const node of graph.nodes) {
    const key = modelRefKey(node.meta.ref);
    const errs = metaErrors(node.meta);
    if (errs.length > 0) {
      diagnostics.push({ code: 'INVALID_META', severity: 'error', message: `${key} 元数据不合法：${errs.join('；')}`, ref: node.meta.ref });
    }
    if (seenRefs.has(key)) {
      diagnostics.push({ code: 'DUPLICATE_REF', severity: 'error', message: `模型引用重复：${key}`, ref: node.meta.ref });
    }
    if (node.meta.layer === 'specification') {
      if (node.meta.status !== 'available') {
        diagnostics.push({ code: 'SPEC_STATUS_RESERVED', severity: 'error', message: `规范模型（PIM）必须已立住（status=available），预留位只属于实现模型：${key}`, ref: node.meta.ref });
      }
      if (/^(platform\/app\/|platform\/frontend\/components\/|platform\/frontend\/bindings\/|platform\/frontend\/renderers\/|platform\/backend\/|templates\/)/.test(node.meta.source.path)) {
        diagnostics.push({ code: 'SPEC_IMPLEMENTATION_SOURCE', severity: 'error', message: `规范模型的 source.path 不得指向具体实现源码，只能指向模型规范或契约定义：${key} -> ${node.meta.source.path}`, ref: node.meta.ref });
      }
    }
    seenRefs.add(key);
  }

  const seenEdges = new Set<string>();
  for (const edge of graph.edges) {
    const fromKey = modelRefKey(edge.from);
    const toKey = modelRefKey(edge.to);
    const pairKey = `${fromKey}|${edge.relation}|${toKey}`;
    const contract = RELATION_CONTRACTS[edge.relation as RelationKind];

    if (seenEdges.has(pairKey)) {
      diagnostics.push({ code: 'DUPLICATE_EDGE', severity: 'error', message: `重复关系边：${pairKey}`, ref: edge.from, related: [edge.to] });
    }
    seenEdges.add(pairKey);

    if (fromKey === toKey) {
      diagnostics.push({ code: 'SELF_RELATION', severity: 'error', message: `模型不允许指向自身（${edge.relation}）：${fromKey}`, ref: edge.from });
    }

    if (!byKey.has(fromKey)) {
      if (strict) {
        diagnostics.push({ code: 'DANGLING_EDGE_SOURCE', severity: 'error', message: `关系起点不存在：${fromKey}（${edge.relation}）`, ref: edge.from });
      }
    } else if (contract && !contract.sourceGroups.includes(edge.from.group)) {
      diagnostics.push({ code: 'RELATION_GROUP_MISMATCH', severity: 'error', message: `关系 ${edge.relation} 的起点领域 ${edge.from.group} 不在允许范围 ${contract.sourceGroups.join('/')}：${fromKey}`, ref: edge.from, related: [edge.to] });
    }

    if (!byKey.has(toKey)) {
      if (strict) {
        diagnostics.push({ code: 'DANGLING_EDGE_TARGET', severity: 'error', message: `关系终点不存在：${toKey}（${fromKey} 的 ${edge.relation}）`, ref: edge.from, related: [edge.to] });
      }
    } else if (contract && !contract.targetGroups.includes(edge.to.group)) {
      diagnostics.push({ code: 'RELATION_GROUP_MISMATCH', severity: 'error', message: `关系 ${edge.relation} 的终点领域 ${edge.to.group} 不在允许范围 ${contract.targetGroups.join('/')}：${toKey}`, ref: edge.from, related: [edge.to] });
    }

    const fromNode = byKey.get(fromKey);
    const toNode = byKey.get(toKey);
    if (fromNode && toNode) {
      if (edge.relation === 'implements' && !(fromNode.meta.layer === 'realization' && toNode.meta.layer === 'specification')) {
        diagnostics.push({
          code: 'IMPLEMENTS_LAYER_MISMATCH',
          severity: 'error',
          message: `implements 只允许从实现层（realization）指向规范层（specification）：${fromKey}(${fromNode.meta.layer}) -> ${toKey}(${toNode.meta.layer})`,
          ref: edge.from,
          related: [edge.to],
        });
      }
      if (edge.relation !== 'implements' && fromNode.meta.layer !== toNode.meta.layer) {
        diagnostics.push({
          code: 'LAYER_MISMATCH',
          severity: 'error',
          message: `同层关系 ${edge.relation} 两端必须同属一层（跨层请用 implements 或在引擎中按约束求解）：${fromKey}(${fromNode.meta.layer}) -> ${toKey}(${toNode.meta.layer})`,
          ref: edge.from,
          related: [edge.to],
        });
      }
    }

    if (edge.relation === 'requires' && fromNode?.meta.status === 'available' && toNode?.meta.status === 'reserved') {
      diagnostics.push({
        code: 'RESERVED_REQUIREMENT',
        severity: 'error',
        message: `可用模型 ${fromKey} 必需依赖了保留模型 ${toKey}，运行必需依赖不得指向未实现的位置`,
        ref: edge.from,
        related: [edge.to],
      });
    }
  }

  for (const cycle of compositionCycles(graph)) {
    diagnostics.push({
      code: 'COMPOSITION_CYCLE',
      severity: 'error',
      message: `组合关系（composes）出现循环：${cycle.map(modelRefKey).join(' -> ')}`,
      related: cycle,
    });
  }

  return diagnostics;
}

/** 沿 composes 有向边查找一个基本环（DFS 三色标记），无环返回空数组。 */
export function compositionCycles(graph: Pick<ModelGraph, 'edges' | 'nodes'>): ModelRef[][] {
  const known = new Set(graph.nodes.map((n) => modelRefKey(n.meta.ref)));
  const adjacency = new Map<string, ModelEdge[]>();
  for (const edge of graph.edges) {
    if (edge.relation !== 'composes') continue;
    const key = modelRefKey(edge.from);
    const list = adjacency.get(key) ?? [];
    list.push(edge);
    adjacency.set(key, list);
  }

  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map<string, number>();
  for (const node of graph.nodes) color.set(modelRefKey(node.meta.ref), WHITE);

  const stack: string[] = [];
  const cycles: ModelRef[][] = [];
  let found: ModelRef[] | undefined;

  const visit = (key: string): void => {
    if (found) return;
    color.set(key, GRAY);
    stack.push(key);
    for (const edge of adjacency.get(key) ?? []) {
      const nextKey = modelRefKey(edge.to);
      if (!known.has(nextKey)) continue;
      if (color.get(nextKey) === GRAY) {
        const idx = stack.indexOf(nextKey);
        const cycleKeys = stack.slice(idx);
        found = cycleKeys.map((k) => {
          const parts = k.split('/');
          return { group: parts[0] as ModelRef['group'], kind: parts[1]!, name: parts[2]! };
        });
        return;
      }
      if (color.get(nextKey) !== BLACK) visit(nextKey);
      if (found) return;
    }
    stack.pop();
    color.set(key, BLACK);
  };

  for (const node of graph.nodes) {
    if (found) break;
    const key = modelRefKey(node.meta.ref);
    if (color.get(key) === WHITE) visit(key);
  }
  if (found) cycles.push(found);
  return cycles;
}

export function assertValidModelGraph(graph: ModelGraph, options: GraphValidationOptions = {}): ModelGraph {
  const errors = validateModelGraph(graph, options).filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`模型关系图不变量校验失败（${errors.length} 项）：\n` + errors.map((d) => `  [${d.code}] ${d.message}`).join('\n'));
  }
  return graph;
}
