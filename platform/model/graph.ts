/** 全平台目标态模型图总装：合并四域投影、补齐跨域关系边，并保证严格闭合一性。 */
import { assertValidModelGraph, composeModelFragments, modelRef, modelRefKey, RELATION_KINDS } from './shared/index.ts';
import type { ModelEdge, ModelFragment, ModelGraph, ModelRef, RelationKind } from './shared/index.ts';
import { loadFrontendModelFragment } from './frontend/load.ts';
import { loadBackendModelFragment } from './backend/load.ts';
import { loadRuntimeModelFragment } from './runtime/load.ts';
import { loadCompositionModelFragment } from './composition/load.ts';
import { runCompositionEngine } from './composition/engine.ts';
import { materializeCompositionSpec } from './composition/spec-node.ts';
import type { CompositionSpec } from './composition/types.ts';
import type { AppShapeModel } from './runtime/types.ts';
import type { ProfileModel } from './composition/types.ts';

export type PlatformModelGraph = ModelGraph;

export interface BuildPlatformGraphOptions {
  readonly specs?: readonly CompositionSpec[];
}

/** 纯函数：在四域节点之上挂接跨领域 ModelEdge（所有目标必须在 nodes 中真实存在，且未挂接的跨域目标不造悬空边）。 */
export function linkCrossDomainEdges(baseGraph: ModelGraph): readonly ModelEdge[] {
  const existing = new Set(baseGraph.nodes.map((n) => modelRefKey(n.meta.ref)));
  const edges: ModelEdge[] = [];
  const link = (from: ModelRef, to: ModelRef, relation: RelationKind): void => {
    if (!existing.has(modelRefKey(from)) || !existing.has(modelRefKey(to))) return;
    edges.push({ from, to, relation });
  };

  for (const node of baseGraph.nodes) {
    if (node.meta.ref.group === 'runtime' && node.meta.ref.kind === 'AppShape') {
      const m = node.model as AppShapeModel;
      link(node.meta.ref, modelRef('frontend', 'RenderMode', m.renderMode), 'rendersWith');
      link(node.meta.ref, modelRef('frontend', 'ClientRuntime', m.client), 'rendersWith');
      link(node.meta.ref, modelRef('frontend', 'Renderer', m.renderer), 'rendersWith');
    }
    if (node.meta.ref.group === 'composition' && node.meta.ref.kind === 'Profile') {
      const m = node.model as ProfileModel;
      if (m.renderMode !== null) link(node.meta.ref, modelRef('frontend', 'RenderMode', m.renderMode), 'rendersWith');
    }
    if (node.meta.ref.group === 'backend' && node.meta.ref.kind === 'HttpApi') {
      const hostName = node.meta.ref.name.replace(/^platform-/, '');
      link(node.meta.ref, modelRef('runtime', 'HostRuntime', hostName), 'requires');
    }
  }

  return edges;
}

export function buildPlatformModelGraph(repoRoot: string, options: BuildPlatformGraphOptions = {}): PlatformModelGraph {
  const fragments: ModelFragment[] = [
    loadFrontendModelFragment(repoRoot),
    loadBackendModelFragment(repoRoot),
    loadRuntimeModelFragment(repoRoot),
    loadCompositionModelFragment(repoRoot),
  ];
  const baseGraph = composeModelFragments(...fragments);
  const crossEdges = linkCrossDomainEdges(baseGraph);
  let graph: ModelGraph = { nodes: baseGraph.nodes, edges: [...baseGraph.edges, ...crossEdges] };
  assertValidModelGraph(graph, { strictReferences: true });

  for (const spec of options.specs ?? []) {
    const result = runCompositionEngine(spec, graph);
    const frag = materializeCompositionSpec(result, graph);
    graph = { nodes: [...graph.nodes, ...frag.nodes], edges: [...graph.edges, ...frag.edges] };
  }

  return assertValidModelGraph(graph, { strictReferences: true });
}

export function summarizePlatformModelGraph(graph: PlatformModelGraph): {
  readonly totalNodes: number;
  readonly totalEdges: number;
  readonly nodesByGroup: Record<string, number>;
  readonly edgesByRelation: Record<string, number>;
  readonly unusedRelationKinds: readonly RelationKind[];
} {
  const nodesByGroup: Record<string, number> = {};
  for (const n of graph.nodes) nodesByGroup[n.meta.ref.group] = (nodesByGroup[n.meta.ref.group] ?? 0) + 1;
  const edgesByRelation: Record<string, number> = {};
  for (const e of graph.edges) edgesByRelation[e.relation] = (edgesByRelation[e.relation] ?? 0) + 1;
  const unusedRelationKinds = RELATION_KINDS.filter((k) => !edgesByRelation[k]);
  return { totalNodes: graph.nodes.length, totalEdges: graph.edges.length, nodesByGroup, edgesByRelation, unusedRelationKinds };
}
