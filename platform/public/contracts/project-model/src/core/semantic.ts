import type { Diagnostic } from '../../../shared/types/index.js';
import type { ProjectManifest } from '../../types/index.js';

type Module = ProjectManifest['modules'][number];
type Package = ProjectManifest['packages'][number];
type Location = ProjectManifest['locations'][number];
type ProfileReference = ProjectManifest['profileRefs'][number];
type TargetReference = ProjectManifest['targetRefs'][number];
type ProjectContract = ProjectManifest['projectContracts'][number];
type CapabilityReference = ProjectManifest['capabilityRefs'][number];
type ScopeReference = NonNullable<ProfileReference['scope']>;

export interface ProjectSemanticIndexes {
  modules: Map<string, Module>;
  packages: Map<string, Package>;
  locations: Map<string, Location>;
  profiles: Map<string, ProfileReference>;
  targets: Map<string, TargetReference>;
  contracts: Map<string, ProjectContract>;
  capabilities: Map<string, CapabilityReference>;
  commands: Map<string, ProjectManifest['commands'][number]>;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function escapePointerToken(value: string): string {
  return value.replace(/~/g, '~0').replace(/\//g, '~1');
}

function addDiagnostic(
  diagnostics: Diagnostic[],
  code: string,
  pointer: string,
  message: string,
): void {
  diagnostics.push({
    code,
    severity: 'error',
    pointer,
    message,
    remediation: '请修正 Project Manifest 中对应的实体标识或引用。',
  });
}

function indexById<T>(
  items: readonly T[],
  getId: (item: T) => string,
  pointer: string,
  idField: string,
  diagnostics: Diagnostic[],
): Map<string, T> {
  const index = new Map<string, T>();
  items.forEach((item, position) => {
    const id = getId(item);
    if (index.has(id)) {
      addDiagnostic(
        diagnostics,
        'DUPLICATE_ENTITY_ID',
        pointer + '/' + position + '/' + idField,
        '同一实体集合中存在重复 ID。',
      );
      return;
    }
    index.set(id, item);
  });
  return index;
}

function requireReference<T>(
  index: ReadonlyMap<string, T>,
  id: string,
  pointer: string,
  diagnostics: Diagnostic[],
  code = 'UNRESOLVED_REFERENCE',
): T | undefined {
  const value = index.get(id);
  if (value === undefined) {
    addDiagnostic(diagnostics, code, pointer, '引用的本地实体不存在。');
  }
  return value;
}

function validateScope(
  scope: ScopeReference | undefined,
  pointer: string,
  indexes: ProjectSemanticIndexes,
  diagnostics: Diagnostic[],
): void {
  if (scope === undefined || scope.kind === 'project') return;
  if (scope.id === undefined) {
    addDiagnostic(diagnostics, 'INVALID_SCOPE_REFERENCE', pointer + '/id', '非 Project 级 scope 必须指定实体 ID。');
    return;
  }
  if (scope.kind === 'module') {
    requireReference(indexes.modules, scope.id, pointer + '/id', diagnostics);
  } else if (scope.kind === 'package') {
    requireReference(indexes.packages, scope.id, pointer + '/id', diagnostics);
  } else if (scope.kind === 'command') {
    requireReference(indexes.commands, scope.id, pointer + '/id', diagnostics);
  }
}

function validateInstructionScope(
  scope: ProjectManifest['instructionRefs'][number]['scope'],
  targetId: string | undefined,
  pointer: string,
  indexes: ProjectSemanticIndexes,
  diagnostics: Diagnostic[],
): void {
  if (scope === 'project') {
    if (targetId !== undefined) {
      addDiagnostic(diagnostics, 'INVALID_SCOPE_REFERENCE', pointer + '/targetId', 'Project 级指令不能指定实体 targetId。');
    }
    return;
  }
  if (targetId === undefined) {
    addDiagnostic(diagnostics, 'INVALID_SCOPE_REFERENCE', pointer + '/targetId', '非 Project 级指令必须指定 targetId。');
    return;
  }
  if (scope === 'module') requireReference(indexes.modules, targetId, pointer + '/targetId', diagnostics);
  else if (scope === 'package') requireReference(indexes.packages, targetId, pointer + '/targetId', diagnostics);
  else if (scope === 'command') requireReference(indexes.commands, targetId, pointer + '/targetId', diagnostics);
}

export function validateProjectReferences(
  manifest: ProjectManifest,
): { indexes: ProjectSemanticIndexes; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const indexes: ProjectSemanticIndexes = {
    modules: indexById(manifest.modules, (item) => item.moduleId, '/modules', 'moduleId', diagnostics),
    packages: indexById(manifest.packages, (item) => item.packageId, '/packages', 'packageId', diagnostics),
    locations: indexById(manifest.locations, (item) => item.locationId, '/locations', 'locationId', diagnostics),
    profiles: indexById(manifest.profileRefs, (item) => item.refId, '/profileRefs', 'refId', diagnostics),
    targets: indexById(manifest.targetRefs, (item) => item.refId, '/targetRefs', 'refId', diagnostics),
    contracts: indexById(manifest.projectContracts, (item) => item.id, '/projectContracts', 'id', diagnostics),
    capabilities: indexById(manifest.capabilityRefs, (item) => item.refId, '/capabilityRefs', 'refId', diagnostics),
    commands: indexById(manifest.commands, (item) => item.commandId, '/commands', 'commandId', diagnostics),
  };

  const dependencyIds = new Set<string>();
  manifest.modules.forEach((module, moduleIndex) => {
    const modulePointer = '/modules/' + moduleIndex;
    module.dependencies.forEach((dependency, dependencyIndex) => {
      const pointer = modulePointer + '/dependencies/' + dependencyIndex;
      if (dependencyIds.has(dependency.id)) {
        addDiagnostic(diagnostics, 'DUPLICATE_DEPENDENCY_ID', pointer + '/id', 'Project 内 DependencyEdge.id 必须唯一。');
      } else {
        dependencyIds.add(dependency.id);
      }
    });
  });

  const instructionIds = new Set<string>();
  manifest.instructionRefs.forEach((item, index) => {
    if (instructionIds.has(item.instructionId)) {
      addDiagnostic(diagnostics, 'DUPLICATE_ENTITY_ID', '/instructionRefs/' + index + '/instructionId', '同一实体集合中存在重复 ID。');
    } else {
      instructionIds.add(item.instructionId);
    }
  });

  const assetReferences = new Set<string>();
  manifest.assetRefs.forEach((item, index) => {
    const identity = item.assetId + '\u0000' + item.assetVersion;
    if (assetReferences.has(identity)) {
      addDiagnostic(diagnostics, 'DUPLICATE_ENTITY_ID', '/assetRefs/' + index, '同一 Asset 及版本不能重复声明。');
    } else {
      assetReferences.add(identity);
    }
  });

  const locationIdsByModule = new Map<string, Set<string>>();
  for (const module of manifest.modules) locationIdsByModule.set(module.moduleId, new Set(module.locationIds));

  manifest.modules.forEach((module, moduleIndex) => {
    const pointer = '/modules/' + moduleIndex;
    module.locationIds.forEach((id, index) => {
      const location = requireReference(indexes.locations, id, pointer + '/locationIds/' + index, diagnostics);
      if (location?.ownerModuleId !== undefined && location.ownerModuleId !== module.moduleId) {
        addDiagnostic(diagnostics, 'INCONSISTENT_LOCATION_OWNERSHIP', pointer + '/locationIds/' + index, '该 Location 已声明由其他 Module 拥有。');
      }
    });
    module.publicInterfaces.forEach((item, index) => {
      if (item.kind === 'project-contract') {
        requireReference(indexes.contracts, item.id, pointer + '/publicInterfaces/' + index + '/id', diagnostics, 'INVALID_CONTRACT_REFERENCE');
      } else {
        const capability = requireReference(indexes.capabilities, item.refId, pointer + '/publicInterfaces/' + index + '/refId', diagnostics, 'INVALID_CONTRACT_REFERENCE');
        if (capability !== undefined && capability.role !== 'provides') {
          addDiagnostic(diagnostics, 'INVALID_CAPABILITY_ROLE', pointer + '/publicInterfaces/' + index + '/refId', '公开 Capability Interface 必须引用 role 为 provides 的 CapabilityReference。');
        }
      }
    });
    module.dependencies.forEach((dependency, dependencyIndex) => {
      const edgePointer = pointer + '/dependencies/' + dependencyIndex;
      if (dependency.target.kind === 'module') {
        requireReference(indexes.modules, dependency.target.moduleId, edgePointer + '/target/moduleId', diagnostics);
      } else if (dependency.target.kind === 'capability') {
        const capability = requireReference(indexes.capabilities, dependency.target.capabilityRefId, edgePointer + '/target/capabilityRefId', diagnostics);
        if (capability !== undefined && capability.role !== 'consumes') {
          addDiagnostic(diagnostics, 'INVALID_CAPABILITY_ROLE', edgePointer + '/target/capabilityRefId', 'Capability dependency 必须引用 role 为 consumes 的 CapabilityReference。');
        }
      } else if (dependency.target.kind === 'project-module' && dependency.target.projectId === manifest.projectId) {
        addDiagnostic(diagnostics, 'INVALID_DEPENDENCY_TARGET', edgePointer + '/target', '当前 Project 内部依赖必须使用 module target。');
      }
      if (dependency.contractRef?.kind === 'project-contract') {
        requireReference(indexes.contracts, dependency.contractRef.id, edgePointer + '/contractRef/id', diagnostics, 'INVALID_CONTRACT_REFERENCE');
      } else if (dependency.contractRef?.kind === 'capability-contract') {
        requireReference(indexes.capabilities, dependency.contractRef.refId, edgePointer + '/contractRef/refId', diagnostics, 'INVALID_CONTRACT_REFERENCE');
      }
    });
    module.projectContractRefs.forEach((id, index) => {
      requireReference(indexes.contracts, id, pointer + '/projectContractRefs/' + index, diagnostics, 'INVALID_CONTRACT_REFERENCE');
    });
    module.provides.forEach((id, index) => {
      const capability = requireReference(indexes.capabilities, id, pointer + '/provides/' + index, diagnostics);
      if (capability !== undefined && capability.role !== 'provides') {
        addDiagnostic(diagnostics, 'INVALID_CAPABILITY_ROLE', pointer + '/provides/' + index, 'provides 必须引用 role 为 provides 的 CapabilityReference。');
      }
    });
    module.consumes.forEach((id, index) => {
      const capability = requireReference(indexes.capabilities, id, pointer + '/consumes/' + index, diagnostics);
      if (capability !== undefined && capability.role !== 'consumes') {
        addDiagnostic(diagnostics, 'INVALID_CAPABILITY_ROLE', pointer + '/consumes/' + index, 'consumes 必须引用 role 为 consumes 的 CapabilityReference。');
      }
    });
    module.targetRefIds.forEach((id, index) => {
      requireReference(indexes.targets, id, pointer + '/targetRefIds/' + index, diagnostics);
    });
  });

  manifest.locations.forEach((location, index) => {
    if (location.ownerModuleId !== undefined) {
      const owner = requireReference(indexes.modules, location.ownerModuleId, '/locations/' + index + '/ownerModuleId', diagnostics);
      if (owner !== undefined && !(locationIdsByModule.get(owner.moduleId)?.has(location.locationId) ?? false)) {
        addDiagnostic(diagnostics, 'INCONSISTENT_LOCATION_OWNERSHIP', '/locations/' + index + '/ownerModuleId', 'Location ownerModuleId 必须在对应 Module.locationIds 中声明该 Location。');
      }
    }
  });

  manifest.packages.forEach((item, index) => {
    const pointer = '/packages/' + index;
    item.moduleIds.forEach((id, position) => requireReference(indexes.modules, id, pointer + '/moduleIds/' + position, diagnostics));
    if (item.manifestLocationId !== undefined) requireReference(indexes.locations, item.manifestLocationId, pointer + '/manifestLocationId', diagnostics);
    if (item.profileRefId !== undefined) requireReference(indexes.profiles, item.profileRefId, pointer + '/profileRefId', diagnostics);
    item.projectContractRefs.forEach((id, position) => requireReference(indexes.contracts, id, pointer + '/projectContractRefs/' + position, diagnostics, 'INVALID_CONTRACT_REFERENCE'));
  });

  manifest.sourcePolicy.languages.forEach((language, index) => {
    language.locationIds.forEach((id, position) => requireReference(indexes.locations, id, '/sourcePolicy/languages/' + index + '/locationIds/' + position, diagnostics));
  });

  manifest.projectContracts.forEach((contract, index) => {
    requireReference(indexes.locations, contract.locationId, '/projectContracts/' + index + '/locationId', diagnostics);
    contract.consumers.forEach((id, position) => requireReference(indexes.modules, id, '/projectContracts/' + index + '/consumers/' + position, diagnostics));
  });

  manifest.profileRefs.forEach((profile, index) => {
    validateScope(profile.scope, '/profileRefs/' + index + '/scope', indexes, diagnostics);
  });

  manifest.targetRefs.forEach((target, index) => {
    requireReference(indexes.profiles, target.profileRefId, '/targetRefs/' + index + '/profileRefId', diagnostics);
    validateScope(target.scope, '/targetRefs/' + index + '/scope', indexes, diagnostics);
  });

  const environmentNames = new Set<string>();
  manifest.environment.forEach((item, index) => {
    if (environmentNames.has(item.name)) {
      addDiagnostic(diagnostics, 'DUPLICATE_ENTITY_ID', '/environment/' + index + '/name', '环境变量名称必须唯一。');
    } else {
      environmentNames.add(item.name);
    }
  });
  manifest.commands.forEach((command, index) => {
    const pointer = '/commands/' + index;
    if (command.workingDirectoryLocationId !== undefined) {
      requireReference(indexes.locations, command.workingDirectoryLocationId, pointer + '/workingDirectoryLocationId', diagnostics);
    }
    if (command.requiredTargetRefId !== undefined) {
      requireReference(indexes.targets, command.requiredTargetRefId, pointer + '/requiredTargetRefId', diagnostics);
    }
    command.environmentRefs.forEach((name, position) => {
      if (!environmentNames.has(name)) {
        addDiagnostic(diagnostics, 'UNRESOLVED_REFERENCE', pointer + '/environmentRefs/' + position, 'Command 引用了未声明的环境变量。');
      }
    });
  });

  manifest.instructionRefs.forEach((instruction, index) => {
    const pointer = '/instructionRefs/' + index;
    requireReference(indexes.locations, instruction.locationId, pointer + '/locationId', diagnostics);
    validateInstructionScope(instruction.scope, instruction.targetId, pointer, indexes, diagnostics);
  });

  diagnostics.sort((a, b) =>
    compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message));

  return { indexes, diagnostics };
}
