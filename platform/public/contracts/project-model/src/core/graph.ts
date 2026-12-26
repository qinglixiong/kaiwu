import type { Diagnostic } from '../../../shared/types/index.js';
import type { ProjectManifest } from '../../types/index.js';

type Dependency = ProjectManifest['modules'][number]['dependencies'][number];

export interface ProjectGraphNode {
  readonly moduleId: string;
  readonly name: string;
  readonly kind: string;
}

export interface ProjectGraphEdge {
  readonly sourceModuleId: string;
  readonly dependencyId: string;
  readonly target: Dependency['target'];
  readonly kind: Dependency['kind'];
  readonly optional: boolean;
  readonly contractRef?: NonNullable<Dependency['contractRef']>;
}

export interface ProjectGraph {
  readonly projectId: string;
  readonly nodes: readonly ProjectGraphNode[];
  readonly edges: readonly ProjectGraphEdge[];
  readonly dependencyOrder: readonly string[];
}

interface InternalEdge {
  sourceModuleId: string;
  targetModuleId: string;
  dependencyId: string;
  kind: Dependency['kind'];
  pointer: string;
  optional: boolean;
  contractRef?: NonNullable<Dependency['contractRef']>;
}

interface DfsFrame {
  node: string;
  nextNeighbor: number;
  neighbors: string[];
}

function copyTarget(target: Dependency['target']): Dependency['target'] {
  if (target.kind === 'project-module') {
    return Object.freeze({ ...target, repository: Object.freeze({ ...target.repository }) });
  }
  return Object.freeze({ ...target });
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function addDiagnostic(
  diagnostics: Diagnostic[],
  code: string,
  severity: 'error' | 'warning',
  pointer: string | undefined,
  message: string,
): void {
  diagnostics.push({
    code,
    severity,
    ...(pointer === undefined ? {} : { pointer }),
    message,
  });
}

function isCyclicComponent(component: string[], adjacency: ReadonlyMap<string, string[]>): boolean {
  if (component.length > 1) return true;
  const only = component[0];
  return only !== undefined && (adjacency.get(only) ?? []).includes(only);
}

function adjacencyFor(nodes: string[], edges: InternalEdge[]): Map<string, string[]> {
  const adjacency = new Map<string, string[]>();
  for (const node of nodes) adjacency.set(node, []);
  for (const edge of edges) adjacency.get(edge.sourceModuleId)?.push(edge.targetModuleId);
  for (const [node, neighbors] of adjacency) {
    neighbors.sort(compareText);
    adjacency.set(node, [...new Set(neighbors)]);
  }
  return adjacency;
}

/** Iterative Tarjan SCC; avoids call-stack growth on user-authored dependency chains. */
function stronglyConnectedComponents(nodes: string[], edges: InternalEdge[]): string[][] {
  const adjacency = adjacencyFor(nodes, edges);
  const discovery = new Map<string, number>();
  const lowLink = new Map<string, number>();
  const active = new Set<string>();
  const componentStack: string[] = [];
  const components: string[][] = [];
  let nextIndex = 0;

  for (const root of [...nodes].sort(compareText)) {
    if (discovery.has(root)) continue;

    const rootNeighbors = adjacency.get(root) ?? [];
    discovery.set(root, nextIndex);
    lowLink.set(root, nextIndex);
    nextIndex += 1;
    active.add(root);
    componentStack.push(root);
    const frames: DfsFrame[] = [{ node: root, nextNeighbor: 0, neighbors: rootNeighbors }];

    while (frames.length > 0) {
      const frame = frames[frames.length - 1]!;
      const neighbor = frame.neighbors[frame.nextNeighbor];

      if (neighbor !== undefined) {
        frame.nextNeighbor += 1;
        if (!discovery.has(neighbor)) {
          discovery.set(neighbor, nextIndex);
          lowLink.set(neighbor, nextIndex);
          nextIndex += 1;
          active.add(neighbor);
          componentStack.push(neighbor);
          frames.push({
            node: neighbor,
            nextNeighbor: 0,
            neighbors: adjacency.get(neighbor) ?? [],
          });
        } else if (active.has(neighbor)) {
          lowLink.set(frame.node, Math.min(lowLink.get(frame.node)!, discovery.get(neighbor)!));
        }
        continue;
      }

      frames.pop();
      const parent = frames[frames.length - 1];
      if (parent !== undefined) {
        lowLink.set(parent.node, Math.min(lowLink.get(parent.node)!, lowLink.get(frame.node)!));
      }

      if (lowLink.get(frame.node) === discovery.get(frame.node)) {
        const component: string[] = [];
        while (componentStack.length > 0) {
          const member = componentStack.pop()!;
          active.delete(member);
          component.push(member);
          if (member === frame.node) break;
        }
        component.sort(compareText);
        components.push(component);
      }
    }
  }

  return components.sort((a, b) => compareText(a[0] ?? '', b[0] ?? ''));
}

/** Returns one deterministic cycle witness for an SCC, not every simple cycle. */
function findCyclePath(component: string[], graphAdjacency: ReadonlyMap<string, string[]>): string[] {
  const allowed = new Set(component);
  const adjacency = new Map<string, string[]>();
  for (const node of component) {
    adjacency.set(node, (graphAdjacency.get(node) ?? []).filter((neighbor) => allowed.has(neighbor)));
  }

  const state = new Map<string, 0 | 1 | 2>();
  const parent = new Map<string, string>();
  for (const root of [...component].sort(compareText)) {
    if ((state.get(root) ?? 0) !== 0) continue;
    state.set(root, 1);
    const frames: DfsFrame[] = [{ node: root, nextNeighbor: 0, neighbors: adjacency.get(root) ?? [] }];

    while (frames.length > 0) {
      const frame = frames[frames.length - 1]!;
      const neighbor = frame.neighbors[frame.nextNeighbor];
      if (neighbor === undefined) {
        state.set(frame.node, 2);
        frames.pop();
        continue;
      }

      frame.nextNeighbor += 1;
      const neighborState = state.get(neighbor) ?? 0;
      if (neighborState === 0) {
        parent.set(neighbor, frame.node);
        state.set(neighbor, 1);
        frames.push({ node: neighbor, nextNeighbor: 0, neighbors: adjacency.get(neighbor) ?? [] });
      } else if (neighborState === 1) {
        const reversed = [frame.node];
        let cursor = frame.node;
        while (cursor !== neighbor) {
          const previous = parent.get(cursor);
          if (previous === undefined) break;
          cursor = previous;
          reversed.push(cursor);
        }
        return [...reversed.reverse(), neighbor];
      }
    }
  }
  return [];
}

function edgePointerIndex(edges: InternalEdge[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const edge of [...edges].sort((a, b) => compareText(a.dependencyId, b.dependencyId))) {
    const key = edge.sourceModuleId + '\\u0000' + edge.targetModuleId;
    if (!index.has(key)) index.set(key, edge.pointer);
  }
  return index;
}

function pointerForPath(path: string[], pointers: ReadonlyMap<string, string>): string | undefined {
  const source = path[0];
  const target = path[1];
  if (source === undefined || target === undefined) return undefined;
  return pointers.get(source + '\\u0000' + target);
}

function appendCycleDiagnostics(
  diagnostics: Diagnostic[],
  code: string,
  severity: 'error' | 'warning',
  nodes: string[],
  edges: InternalEdge[],
): string[][] {
  const cyclic: string[][] = [];
  const adjacency = adjacencyFor(nodes, edges);
  const pointers = edgePointerIndex(edges);
  for (const component of stronglyConnectedComponents(nodes, edges)) {
    if (!isCyclicComponent(component, adjacency)) continue;
    cyclic.push(component);
    const path = findCyclePath(component, adjacency);
    addDiagnostic(
      diagnostics,
      code,
      severity,
      pointerForPath(path, pointers),
      '检测到依赖循环：' + path.join(' -> ') + '。',
    );
  }
  return cyclic;
}

class MinHeap {
  private readonly values: string[] = [];

  get size(): number {
    return this.values.length;
  }

  push(value: string): void {
    this.values.push(value);
    let index = this.values.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (compareText(this.values[parent]!, value) <= 0) break;
      this.values[index] = this.values[parent]!;
      index = parent;
    }
    this.values[index] = value;
  }

  pop(): string | undefined {
    if (this.values.length === 0) return undefined;
    const first = this.values[0]!;
    const last = this.values.pop()!;
    if (this.values.length === 0) return first;

    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      const right = left + 1;
      if (left >= this.values.length) break;
      const child = right < this.values.length && compareText(this.values[right]!, this.values[left]!) < 0
        ? right
        : left;
      if (compareText(last, this.values[child]!) <= 0) break;
      this.values[index] = this.values[child]!;
      index = child;
    }
    this.values[index] = last;
    return first;
  }
}

function providerFirstOrder(nodes: string[], requiredEdges: InternalEdge[]): string[] {
  const dependents = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const node of nodes) {
    dependents.set(node, []);
    indegree.set(node, 0);
  }

  // Manifest edges point consumer -> provider. Reverse them for provider-first ordering.
  for (const edge of requiredEdges) {
    dependents.get(edge.targetModuleId)?.push(edge.sourceModuleId);
    indegree.set(edge.sourceModuleId, (indegree.get(edge.sourceModuleId) ?? 0) + 1);
  }

  const ready = new MinHeap();
  for (const [node, degree] of indegree) if (degree === 0) ready.push(node);
  const order: string[] = [];
  while (ready.size > 0) {
    const provider = ready.pop()!;
    order.push(provider);
    for (const consumer of dependents.get(provider) ?? []) {
      const nextDegree = (indegree.get(consumer) ?? 0) - 1;
      indegree.set(consumer, nextDegree);
      if (nextDegree === 0) ready.push(consumer);
    }
  }
  return order;
}

export function buildProjectGraph(
  manifest: ProjectManifest,
): { graph?: ProjectGraph; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const moduleIds = manifest.modules.map((module) => module.moduleId);
  const internalEdges: InternalEdge[] = [];
  const graphEdges: ProjectGraphEdge[] = [];

  manifest.modules.forEach((module, moduleIndex) => {
    module.dependencies.forEach((dependency, dependencyIndex) => {
      const graphEdge: ProjectGraphEdge = {
        sourceModuleId: module.moduleId,
        dependencyId: dependency.id,
        target: copyTarget(dependency.target),
        kind: dependency.kind,
        optional: dependency.optional,
        ...(dependency.contractRef === undefined ? {} : { contractRef: Object.freeze({ ...dependency.contractRef }) }),
      };
      graphEdges.push(graphEdge);
      if (dependency.target.kind === 'module') {
        internalEdges.push({
          sourceModuleId: module.moduleId,
          targetModuleId: dependency.target.moduleId,
          dependencyId: dependency.id,
          kind: dependency.kind,
          pointer: '/modules/' + moduleIndex + '/dependencies/' + dependencyIndex,
          optional: dependency.optional,
          ...(dependency.contractRef === undefined ? {} : { contractRef: dependency.contractRef }),
        });
      }
    });
  });

  const buildEdges = internalEdges.filter((edge) =>
    edge.kind === 'compile' || edge.kind === 'runtime' || edge.kind === 'build');
  const requiredBuildEdges = buildEdges.filter((edge) => !edge.optional);
  const allBuildCycles = appendCycleDiagnostics(
    diagnostics, 'DEPENDENCY_CYCLE', 'error', moduleIds, requiredBuildEdges,
  );
  const requiredCycleNodes = new Set(allBuildCycles.flat());

  const optionalOnlyEdges = buildEdges.filter((edge) => edge.optional);
  const fullBuildEdges = [...requiredBuildEdges, ...optionalOnlyEdges];
  const fullBuildAdjacency = adjacencyFor(moduleIds, fullBuildEdges);
  const fullBuildPointers = edgePointerIndex(fullBuildEdges);
  for (const component of stronglyConnectedComponents(moduleIds, fullBuildEdges)) {
    if (!isCyclicComponent(component, fullBuildAdjacency)) continue;
    if (component.some((node) => requiredCycleNodes.has(node))) continue;
    const path = findCyclePath(component, fullBuildAdjacency);
    addDiagnostic(
      diagnostics,
      'OPTIONAL_DEPENDENCY_CYCLE',
      'warning',
      pointerForPath(path, fullBuildPointers),
      '检测到仅由可选边参与的依赖循环：' + path.join(' -> ') + '。',
    );
  }

  const testEdges = internalEdges.filter((edge) => edge.kind === 'test');
  appendCycleDiagnostics(diagnostics, 'TEST_DEPENDENCY_CYCLE', 'warning', moduleIds, testEdges);

  const dataFlowEdges = internalEdges.filter((edge) => edge.kind === 'data-flow');
  const dataFlowAdjacency = adjacencyFor(moduleIds, dataFlowEdges);
  const dataFlowPointers = edgePointerIndex(dataFlowEdges);
  for (const component of stronglyConnectedComponents(moduleIds, dataFlowEdges)) {
    if (!isCyclicComponent(component, dataFlowAdjacency)) continue;
    const members = new Set(component);
    const cycleEdges = dataFlowEdges.filter((edge) =>
      members.has(edge.sourceModuleId) && members.has(edge.targetModuleId));
    if (cycleEdges.every((edge) => edge.contractRef !== undefined)) continue;
    const path = findCyclePath(component, dataFlowAdjacency);
    addDiagnostic(
      diagnostics,
      'UNDECLARED_DATA_FLOW_CYCLE',
      'warning',
      pointerForPath(path, dataFlowPointers),
      '数据流循环缺少完整的边级 Contract 引用：' + path.join(' -> ') + '。',
    );
  }

  diagnostics.sort((a, b) =>
    compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message));

  if (diagnostics.some((item) => item.severity === 'error')) {
    return { diagnostics };
  }

  const dependencyOrder = providerFirstOrder(moduleIds, requiredBuildEdges);
  if (dependencyOrder.length !== moduleIds.length) {
    addDiagnostic(diagnostics, 'DEPENDENCY_CYCLE', 'error', undefined, '强制依赖图无法生成完整拓扑顺序。');
    return { diagnostics };
  }

  const nodes = manifest.modules
    .map((module) => Object.freeze({ moduleId: module.moduleId, name: module.name, kind: module.kind }))
    .sort((a, b) => compareText(a.moduleId, b.moduleId));
  graphEdges.sort((a, b) =>
    compareText(a.sourceModuleId, b.sourceModuleId)
    || compareText(a.dependencyId, b.dependencyId));

  return {
    graph: Object.freeze({
      projectId: manifest.projectId,
      nodes: Object.freeze(nodes),
      edges: Object.freeze(graphEdges.map((edge) => Object.freeze(edge))),
      dependencyOrder: Object.freeze([...dependencyOrder]),
    }),
    diagnostics,
  };
}
