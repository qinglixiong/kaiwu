/** ModelGraph 的组装、索引与纯函数查询（无副作用、不改动输入数组）。 */
import type { ModelEdge, ModelFragment, ModelGraph, ModelGroup, ModelNode, ModelRef, RelationKind } from './types.ts';
import { modelRefKey } from './ref.ts';

export interface NodeIndex {
  readonly byKey: ReadonlyMap<string, ModelNode>;
  readonly counts: Record<ModelGroup, number>;
}

export function indexGraph(graph: Pick<ModelGraph, 'nodes'>): NodeIndex {
  const byKey = new Map<string, ModelNode>();
  const counts: Record<ModelGroup, number> = { frontend: 0, backend: 0, runtime: 0, composition: 0 };
  for (const node of graph.nodes) {
    const key = modelRefKey(node.meta.ref);
    byKey.set(key, node);
    counts[node.meta.ref.group] += 1;
  }
  return { byKey, counts };
}

/** 合并多个领域片段（保留所有节点与边；是否有重复由 validateModelGraph 诊断，不悄悄覆盖）。 */
export function composeModelFragments(...fragments: readonly ModelFragment[]): ModelGraph {
  return {
    nodes: fragments.flatMap((f) => f.nodes),
    edges: fragments.flatMap((f) => f.edges),
  };
}

export function findNode(graph: Pick<ModelGraph, 'nodes'>, ref: ModelRef): ModelNode | undefined {
  const key = modelRefKey(ref);
  return graph.nodes.find((node) => modelRefKey(node.meta.ref) === key);
}

export function edgesFrom(graph: Pick<ModelGraph, 'edges'>, ref: ModelRef, relation?: RelationKind): readonly ModelEdge[] {
  const key = modelRefKey(ref);
  return graph.edges.filter((edge) => modelRefKey(edge.from) === key && (relation === undefined || edge.relation === relation));
}

export function edgesTo(graph: Pick<ModelGraph, 'edges'>, ref: ModelRef, relation?: RelationKind): readonly ModelEdge[] {
  const key = modelRefKey(ref);
  return graph.edges.filter((edge) => modelRefKey(edge.to) === key && (relation === undefined || edge.relation === relation));
}

/** 沿出边找目标节点，未在图中解析到的引用自动跳过（引用完整性由校验器负责报告）。 */
export function targetsOf(graph: ModelGraph, ref: ModelRef, relation?: RelationKind): readonly ModelNode[] {
  const index = indexGraph(graph);
  const out: ModelNode[] = [];
  for (const edge of edgesFrom(graph, ref, relation)) {
    const node = index.byKey.get(modelRefKey(edge.to));
    if (node) out.push(node);
  }
  return out;
}

export function sourcesOf(graph: ModelGraph, ref: ModelRef, relation?: RelationKind): readonly ModelNode[] {
  const index = indexGraph(graph);
  const out: ModelNode[] = [];
  for (const edge of edgesTo(graph, ref, relation)) {
    const node = index.byKey.get(modelRefKey(edge.from));
    if (node) out.push(node);
  }
  return out;
}

/** 从某个模型沿给定关系（默认全部关系）做广度遍历，返回按发现顺序排列的下游模型节点（不含起点自身）。 */
export function reachableFrom(graph: ModelGraph, start: ModelRef, relations?: readonly RelationKind[]): readonly ModelNode[] {
  const index = indexGraph(graph);
  const allowed = relations ? new Set<RelationKind>(relations) : undefined;
  const startKey = modelRefKey(start);
  const visited = new Set<string>([startKey]);
  const queue: ModelRef[] = [start];
  const result: ModelNode[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const edge of edgesFrom(graph, current)) {
      if (allowed && !allowed.has(edge.relation)) continue;
      const nextKey = modelRefKey(edge.to);
      if (visited.has(nextKey)) continue;
      visited.add(nextKey);
      const node = index.byKey.get(nextKey);
      if (node) {
        result.push(node);
        queue.push(node.meta.ref);
      }
    }
  }
  return result;
}

/** 只取规范层（PIM）节点。 */
export function specificationNodes(graph: Pick<ModelGraph, 'nodes'>): readonly ModelNode[] {
  return graph.nodes.filter((n) => n.meta.layer === 'specification');
}

/** 只取实现层（PSM）节点。 */
export function realizationNodes(graph: Pick<ModelGraph, 'nodes'>): readonly ModelNode[] {
  return graph.nodes.filter((n) => n.meta.layer === 'realization');
}

/** 一个规范模型的所有实现（沿 implements 入边，从 realization 指向该 specification）。 */
export function implementationsOf(graph: Pick<ModelGraph, 'nodes' | 'edges'>, specRef: ModelRef): readonly ModelNode[] {
  return sourcesOf(graph, specRef, 'implements');
}

/** 一个实现模型所实现的规范（沿 implements 出边）。 */
export function specificationsOf(graph: Pick<ModelGraph, 'nodes' | 'edges'>, realizationRef: ModelRef): readonly ModelNode[] {
  return targetsOf(graph, realizationRef, 'implements');
}
