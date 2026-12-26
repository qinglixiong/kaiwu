import type { Diagnostic, Result } from '../../../shared/types/index.js';
import type { ProjectManifest } from '../../types/index.js';

type Dependency = ProjectManifest['modules'][number]['dependencies'][number];

export interface WorkspaceModuleIdentity {
  readonly projectId: string;
  readonly moduleId: string;
}

export interface WorkspaceDependencyEdge {
  readonly source: WorkspaceModuleIdentity;
  readonly dependencyId: string;
  readonly declaredTarget: Dependency['target'];
  readonly resolvedModule?: WorkspaceModuleIdentity;
  readonly kind: Dependency['kind'];
  readonly optional: boolean;
  readonly resolution: 'internal-module' | 'workspace-module' | 'external-project' | 'non-module';
  readonly contractRef?: NonNullable<Dependency['contractRef']>;
  readonly pointer: string;
}

export interface WorkspaceGraph {
  readonly projects: readonly {
    readonly projectId: string;
    readonly name: string;
    readonly kind: ProjectManifest['kind'];
  }[];
  readonly modules: readonly WorkspaceModuleIdentity[];
  readonly edges: readonly WorkspaceDependencyEdge[];
  readonly providerFirstOrder: readonly WorkspaceModuleIdentity[];
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function key(identity: WorkspaceModuleIdentity): string {
  return identity.projectId + '\u0000' + identity.moduleId;
}

function compareIdentity(a: WorkspaceModuleIdentity, b: WorkspaceModuleIdentity): number {
  return compareText(a.projectId, b.projectId) || compareText(a.moduleId, b.moduleId);
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.sort((a, b) =>
    compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message));
}

class IdentityHeap {
  private readonly values: WorkspaceModuleIdentity[] = [];

  get size(): number {
    return this.values.length;
  }

  push(value: WorkspaceModuleIdentity): void {
    this.values.push(value);
    let index = this.values.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (compareIdentity(this.values[parent]!, value) <= 0) break;
      this.values[index] = this.values[parent]!;
      index = parent;
    }
    this.values[index] = value;
  }

  pop(): WorkspaceModuleIdentity | undefined {
    if (this.values.length === 0) return undefined;
    const first = this.values[0]!;
    const last = this.values.pop()!;
    if (this.values.length === 0) return first;
    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      const right = left + 1;
      if (left >= this.values.length) break;
      const child = right < this.values.length
        && compareIdentity(this.values[right]!, this.values[left]!) < 0 ? right : left;
      if (compareIdentity(last, this.values[child]!) <= 0) break;
      this.values[index] = this.values[child]!;
      index = child;
    }
    this.values[index] = last;
    return first;
  }
}

function topologicalOrder(
  nodes: readonly WorkspaceModuleIdentity[],
  edges: readonly WorkspaceDependencyEdge[],
): { order: WorkspaceModuleIdentity[]; remaining: Set<string> } {
  const byKey = new Map(nodes.map((node) => [key(node), node]));
  const dependents = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const node of nodes) {
    const id = key(node);
    dependents.set(id, []);
    indegree.set(id, 0);
  }
  for (const edge of edges) {
    if (edge.resolvedModule === undefined) continue;
    const source = key(edge.source);
    const provider = key(edge.resolvedModule);
    dependents.get(provider)?.push(source);
    indegree.set(source, (indegree.get(source) ?? 0) + 1);
  }
  for (const values of dependents.values()) values.sort(compareText);
  const ready = new IdentityHeap();
  for (const node of nodes) {
    if ((indegree.get(key(node)) ?? 0) === 0) ready.push(node);
  }
  const order: WorkspaceModuleIdentity[] = [];
  while (ready.size > 0) {
    const node = ready.pop()!;
    const id = key(node);
    order.push(byKey.get(id)!);
    for (const dependent of dependents.get(id) ?? []) {
      const degree = (indegree.get(dependent) ?? 0) - 1;
      indegree.set(dependent, degree);
      if (degree === 0) ready.push(byKey.get(dependent)!);
    }
  }
  const included = new Set(order.map(key));
  return { order, remaining: new Set(nodes.map(key).filter((id) => !included.has(id))) };
}

export function buildWorkspaceGraph(
  manifests: readonly ProjectManifest[],
): Result<WorkspaceGraph> {
  const diagnostics: Diagnostic[] = [];
  const projectById = new Map(manifests.map((manifest) => [manifest.projectId, manifest]));
  const projects = manifests
    .map((manifest) => ({ projectId: manifest.projectId, name: manifest.name, kind: manifest.kind }))
    .sort((a, b) => compareText(a.projectId, b.projectId));
  const modules: WorkspaceModuleIdentity[] = [];
  const edges: WorkspaceDependencyEdge[] = [];

  for (const manifest of manifests) {
    for (const module of manifest.modules) {
      modules.push({ projectId: manifest.projectId, moduleId: module.moduleId });
    }
  }
  modules.sort(compareIdentity);

  for (const manifest of manifests) {
    manifest.modules.forEach((module, moduleIndex) => {
      module.dependencies.forEach((dependency, dependencyIndex) => {
        const pointer = '/modules/' + moduleIndex + '/dependencies/' + dependencyIndex;
        const source = { projectId: manifest.projectId, moduleId: module.moduleId };
        let resolvedModule: WorkspaceModuleIdentity | undefined;
        let resolution: WorkspaceDependencyEdge['resolution'] = 'non-module';

        if (dependency.target.kind === 'module') {
          resolvedModule = { projectId: manifest.projectId, moduleId: dependency.target.moduleId };
          resolution = 'internal-module';
        } else if (dependency.target.kind === 'project-module') {
          const targetProjectId = dependency.target.projectId;
          const targetModuleId = dependency.target.moduleId;
          const targetProject = projectById.get(targetProjectId);
          if (targetProject === undefined) {
            resolution = 'external-project';
          } else if (!targetProject.modules.some((item) => item.moduleId === targetModuleId)) {
            diagnostics.push({
              code: 'WORKSPACE_DEPENDENCY_MODULE_NOT_FOUND',
              severity: 'error',
              pointer,
              subjectRef: manifest.projectId + '/' + module.moduleId,
              message: 'Workspace 内目标 Project 不包含声明的 Module。',
            });
            resolution = 'workspace-module';
          } else {
            resolvedModule = {
              projectId: targetProjectId,
              moduleId: targetModuleId,
            };
            resolution = 'workspace-module';
          }
        }

        edges.push({
          source,
          dependencyId: dependency.id,
          declaredTarget: dependency.target,
          ...(resolvedModule === undefined ? {} : { resolvedModule }),
          kind: dependency.kind,
          optional: dependency.optional,
          resolution,
          ...(dependency.contractRef === undefined ? {} : { contractRef: dependency.contractRef }),
          pointer,
        });
      });
    });
  }

  const buildEdges = edges.filter((edge) =>
    (edge.kind === 'compile' || edge.kind === 'runtime' || edge.kind === 'build')
    && !edge.optional
    && edge.resolvedModule !== undefined);
  const requiredOrder = topologicalOrder(modules, buildEdges);
  if (requiredOrder.remaining.size > 0) {
    const firstCycleEdge = buildEdges
      .filter((edge) => requiredOrder.remaining.has(key(edge.source))
        && edge.resolvedModule !== undefined
        && requiredOrder.remaining.has(key(edge.resolvedModule)))
      .sort((a, b) => compareText(a.pointer, b.pointer))[0];
    diagnostics.push({
      code: 'WORKSPACE_DEPENDENCY_CYCLE',
      severity: 'error',
      ...(firstCycleEdge === undefined ? {} : { pointer: firstCycleEdge.pointer }),
      message: 'Workspace 内 required compile/runtime/build Module dependencies 存在循环。',
    });
  } else {
    const allBuildEdges = edges.filter((edge) =>
      (edge.kind === 'compile' || edge.kind === 'runtime' || edge.kind === 'build')
      && edge.resolvedModule !== undefined);
    const fullOrder = topologicalOrder(modules, allBuildEdges);
    if (fullOrder.remaining.size > 0) {
      const firstCycleEdge = allBuildEdges
        .filter((edge) => fullOrder.remaining.has(key(edge.source))
          && edge.resolvedModule !== undefined
          && fullOrder.remaining.has(key(edge.resolvedModule)))
        .sort((a, b) => compareText(a.pointer, b.pointer))[0];
      diagnostics.push({
        code: 'WORKSPACE_OPTIONAL_DEPENDENCY_CYCLE',
        severity: 'warning',
        ...(firstCycleEdge === undefined ? {} : { pointer: firstCycleEdge.pointer }),
        message: 'Workspace 内存在仅由 optional build dependency 引入的循环。',
      });
    }
  }

  if (diagnostics.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }

  const frozenModules = modules.map((node) => Object.freeze({ ...node }));
  const frozenEdges = edges
    .sort((a, b) =>
      compareIdentity(a.source, b.source)
      || compareText(a.dependencyId, b.dependencyId))
    .map((edge) => Object.freeze({
      ...edge,
      source: Object.freeze({ ...edge.source }),
      ...(edge.resolvedModule === undefined ? {} : { resolvedModule: Object.freeze({ ...edge.resolvedModule }) }),
      declaredTarget: Object.freeze({ ...edge.declaredTarget }),
      ...(edge.contractRef === undefined ? {} : { contractRef: Object.freeze({ ...edge.contractRef }) }),
    }));

  return {
    ok: true,
    value: Object.freeze({
      projects: Object.freeze(projects.map((project) => Object.freeze(project))),
      modules: Object.freeze(frozenModules),
      edges: Object.freeze(frozenEdges),
      providerFirstOrder: Object.freeze(requiredOrder.order.map((node) => Object.freeze({ ...node }))),
    }),
    diagnostics: sortDiagnostics(diagnostics),
  };
}
