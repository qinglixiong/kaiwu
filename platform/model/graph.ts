/**
 * 全平台目标态规范模型图总装（Canonical Model Graph）：
 * 规范层（PIM，layer=specification）与实现层（PSM，layer=realization）分属不同规范独立定义，
 * 实现层通过 implements 边挂到规范层；跨领域边统一在本文件挂接并过 assertValidModelGraph 严格闭合校验。
 */
import {
  assertValidModelGraph, composeModelFragments, modelEdge, modelRef, modelRefKey, RELATION_KINDS,
} from './shared/index.ts';
import type { ModelEdge, ModelFragment, ModelGraph, ModelRef, RelationKind } from './shared/index.ts';
import type { ModelRealizationEntry } from '../public/contracts/model-system/src/index.ts';
import { collectRealizationCatalog } from '../tools/discover-model-realizations.ts';
import { projectRealizationsToPsm } from './registry/index.ts';
import { loadFrontendSpecificationFragment, loadFrontendRealizationFragment } from './frontend/index.ts';
import { loadBackendSpecificationFragment, loadBackendRealizationFragment } from './backend/index.ts';
import { loadRuntimeSpecificationFragment, loadRuntimeRealizationFragment } from './runtime/index.ts';
import {
  loadCompositionSpecificationFragment, loadCompositionRealizationFragment, PROJECT_ARCHETYPE_SPECS,
} from './composition/index.ts';

export type PlatformModelGraph = ModelGraph;

/** 纯函数：在四域分片之上补齐跨领域同层关系边（只连图中真实存在且同层的目标）。 */
export function linkCrossDomainEdges(baseGraph: ModelGraph): readonly ModelEdge[] {
  const index = new Map<string, ModelGraph['nodes'][number]>();
  for (const n of baseGraph.nodes) index.set(modelRefKey(n.meta.ref), n);
  const edges: ModelEdge[] = [];
  const seenEdges = new Set<string>(baseGraph.edges.map((e) => `${modelRefKey(e.from)}|${e.relation}|${modelRefKey(e.to)}`));

  const link = (from: ModelRef, relation: Exclude<RelationKind, 'implements'>, to: ModelRef): void => {
    const a = index.get(modelRefKey(from));
    const b = index.get(modelRefKey(to));
    if (!a || !b || a.meta.layer !== b.meta.layer) return;
    const key = `${modelRefKey(from)}|${relation}|${modelRefKey(to)}`;
    if (seenEdges.has(key)) return;
    seenEdges.add(key);
    edges.push(modelEdge(from, relation, to));
  };

  // 1. 渲染管线规范 -> 渲染框架规范（说明每条渲染管线可使用哪种组件框架）。
  for (const pid of ['static-prerender', 'server-render-per-request', 'client-only-spa', 'streaming-islands']) {
    for (const fw of ['react', 'vue']) {
      link(modelRef('runtime', 'RenderPipeline', pid), 'rendersWith', modelRef('frontend', 'RenderFramework', fw));
    }
  }

  // 2. 运行时拓扑规范 -> 部署目标规范（拓扑进程模型落到对应形态的部署目标）。
  const topologyDeploy: readonly (readonly [string, string])[] = [
    ['node-server-process', 'vm-server-process'],
    ['edge-worker-isolate', 'edge-worker-runtime'],
    ['static-origin-files', 'static-cdn-origin'],
  ];
  for (const [topo, target] of topologyDeploy) {
    link(modelRef('runtime', 'RuntimeTopology', topo), 'deploysTo', modelRef('runtime', 'DeploymentTargetSpec', target));
  }

  // 3. 项目原型规范（composition）组合前端外壳规范、存储端口规范与部署目标规范。
  const archetypeDeploy: Readonly<Record<string, string>> = {
    'fullstack-web-app': 'vm-server-process',
    'static-web-site': 'static-cdn-origin',
    'client-web-app': 'static-cdn-origin',
    'edge-worker-service': 'edge-worker-runtime',
  };
  for (const a of PROJECT_ARCHETYPE_SPECS) {
    const arcRef = modelRef('composition', 'ProjectArchetype', a.archetypeId);
    if (a.deliveryForms.some((d) => d === 'fullstack-web' || d === 'static-web' || d === 'client-web')) {
      link(arcRef, 'composes', modelRef('frontend', 'Shell', 'console-shell'));
    }
    if (a.defaultStoragePortId) {
      link(arcRef, 'storesIn', modelRef('backend', 'StoragePort', a.defaultStoragePortId));
    }
    const dep = archetypeDeploy[a.archetypeId];
    if (dep) link(arcRef, 'deploysTo', modelRef('runtime', 'DeploymentTargetSpec', dep));
  }

  // 4. 数据实体规范 -> 默认基础存储端口规范。
  for (const entityId of ['project', 'project_artifact', 'principal_identity']) {
    link(modelRef('backend', 'DataEntity', entityId), 'storesIn', modelRef('backend', 'StoragePort', 'record-store'));
  }

  return edges;
}

function edgeIdentity(e: ModelEdge): string {
  return `${modelRefKey(e.from)}|${e.relation}|${modelRefKey(e.to)}`;
}

/**
 * 把共址 `realizations.json` 声明幂等并入基础模型图（纯函数）：
 * - 槽位映射到既有规范 PSM 节点身份：图中已有该 PSM 节点时不重复建节点，只补齐侧车声明的缺失 `implements` 边；
 * - 未来新增能力目录自带侧车、但模型领域片段尚未写该节点时，自动纳入全量图；删除侧车目录后对应补充节点与边即退出。
 */
export function mergeSidecarRealizations(
  baseGraph: ModelGraph,
  items: readonly { ownerPackage: string; entry: ModelRealizationEntry }[],
): ModelGraph {
  const proj = projectRealizationsToPsm(items);
  const nodes = [...baseGraph.nodes];
  const nodeKeys = new Set(nodes.map((n) => modelRefKey(n.meta.ref)));
  for (const n of proj.nodes) {
    const key = modelRefKey(n.meta.ref);
    if (!nodeKeys.has(key)) {
      nodeKeys.add(key);
      nodes.push(n);
    }
  }
  const edges = [...baseGraph.edges];
  const edgeKeys = new Set(edges.map(edgeIdentity));
  for (const e of proj.edges) {
    if (!nodeKeys.has(modelRefKey(e.from)) || !nodeKeys.has(modelRefKey(e.to))) continue;
    const key = edgeIdentity(e);
    if (!edgeKeys.has(key)) {
      edgeKeys.add(key);
      edges.push(e);
    }
  }
  return { nodes, edges };
}

/** 主入口：同步构建完整 PIM+PSM 规范模型图并做强校验（失败直接抛错，不带病返回）。 */
export function buildPlatformModelGraph(repoRoot: string): PlatformModelGraph {
  const fragments: ModelFragment[] = [
    loadFrontendSpecificationFragment(),
    loadFrontendRealizationFragment(repoRoot),
    loadBackendSpecificationFragment(),
    loadBackendRealizationFragment(repoRoot),
    loadRuntimeSpecificationFragment(),
    loadRuntimeRealizationFragment(repoRoot),
    loadCompositionSpecificationFragment(),
    loadCompositionRealizationFragment(repoRoot),
  ];
  const domainGraph = composeModelFragments(...fragments);
  const sidecarItems = collectRealizationCatalog(repoRoot).items.map((i) => ({ ownerPackage: i.ownerPackage, entry: i.realization }));
  const baseGraph = mergeSidecarRealizations(domainGraph, sidecarItems);
  const graph: ModelGraph = {
    nodes: baseGraph.nodes,
    edges: [...baseGraph.edges, ...linkCrossDomainEdges(baseGraph)],
  };
  return assertValidModelGraph(graph, { strictReferences: true });
}

export function summarizePlatformModelGraph(graph: PlatformModelGraph): {
  readonly totalNodes: number;
  readonly specificationNodes: number;
  readonly realizationNodes: number;
  readonly totalEdges: number;
  readonly nodesByGroup: Record<string, number>;
  readonly edgesByRelation: Record<string, number>;
  readonly unusedRelationKinds: readonly RelationKind[];
} {
  const nodesByGroup: Record<string, number> = {};
  for (const n of graph.nodes) nodesByGroup[n.meta.ref.group] = (nodesByGroup[n.meta.ref.group] ?? 0) + 1;
  const edgesByRelation: Record<string, number> = {};
  for (const e of graph.edges) edgesByRelation[e.relation] = (edgesByRelation[e.relation] ?? 0) + 1;
  return {
    totalNodes: graph.nodes.length,
    specificationNodes: graph.nodes.filter((n) => n.meta.layer === 'specification').length,
    realizationNodes: graph.nodes.filter((n) => n.meta.layer === 'realization').length,
    totalEdges: graph.edges.length,
    nodesByGroup,
    edgesByRelation,
    unusedRelationKinds: RELATION_KINDS.filter((k) => !edgesByRelation[k]),
  };
}
