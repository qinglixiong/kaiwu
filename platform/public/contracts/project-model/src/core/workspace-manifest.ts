import commonSchemaJson from '../../schemas/common.schema.json' with { type: 'json' };
import workspaceSchemaJson from '../../schemas/workspace.schema.json' with { type: 'json' };
import type { AnySchema, ErrorObject, ValidateFunction } from 'ajv';
import type { Diagnostic, Result } from '../../../shared/types/index.js';
import type { WorkspaceManifest } from '../../types/index.js';
import { createContractAjv } from '../../../shared/src/ajv.ts';
import { parseProjectRelativePath } from './location-path.ts';

const ajv = createContractAjv();
ajv.addSchema(commonSchemaJson as AnySchema);
ajv.addSchema(workspaceSchemaJson as AnySchema);

function requireWorkspaceValidator(): ValidateFunction {
  const validator = ajv.getSchema('urn:kaiwu:schema:workspace:1');
  if (validator === undefined) throw new Error('Workspace schema registration failed.');
  return validator;
}

const validate = requireWorkspaceValidator();

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function memberIndex(pointer: string | undefined): number | undefined {
  if (!pointer?.startsWith('/members/')) return undefined;
  const segment = pointer.slice('/members/'.length).split('/', 1)[0] ?? '';
  if (segment.length === 0 || !segment.split('').every((character) => character >= '0' && character <= '9')) {
    return undefined;
  }
  const index = Number(segment);
  return Number.isSafeInteger(index) ? index : undefined;
}

/** Shared `identifier` pattern from `schemas/common.schema.json`, used to gate `subjectRef`. */
const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/u;

/**
 * Read the declared member identity for a Schema error located inside `/members/<index>`.
 * Returns undefined unless the member declares a `memberId` that satisfies the shared `identifier`
 * contract, so structural errors are never attributed to an absent or malformed identity.
 */
function declaredMemberId(value: unknown, index: number): string | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const members = (value as { members?: unknown }).members;
  if (!Array.isArray(members)) return undefined;
  const member = members[index] as unknown;
  if (typeof member !== 'object' || member === null || Array.isArray(member)) return undefined;
  const memberId = (member as { memberId?: unknown }).memberId;
  return typeof memberId === 'string' && IDENTIFIER_PATTERN.test(memberId) ? memberId : undefined;
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.sort((a, b) => {
    const aIndex = memberIndex(a.pointer);
    const bIndex = memberIndex(b.pointer);
    const memberOrder = aIndex !== undefined && bIndex !== undefined ? aIndex - bIndex : 0;
    return memberOrder
      || compareText(a.pointer ?? '', b.pointer ?? '')
      || compareText(a.code, b.code)
      || compareText(a.message, b.message);
  });
}

function failure<T>(code: string, message: string, pointer?: string): Result<T> {
  return {
    ok: false,
    diagnostics: [{
      code,
      severity: 'error',
      message,
      ...(pointer === undefined ? {} : { pointer }),
    }],
  };
}

function schemaPointer(error: ErrorObject): string | undefined {
  let pointer = error.instancePath;
  const params = error.params as Record<string, unknown>;
  const property = error.keyword === 'required'
    ? params.missingProperty
    : error.keyword === 'additionalProperties'
      ? params.additionalProperty
      : undefined;
  if (typeof property === 'string') {
    pointer += '/' + property.replace(/~/g, '~0').replace(/\//g, '~1');
  }
  return pointer || undefined;
}

function schemaMessage(error: ErrorObject): string {
  switch (error.keyword) {
    case 'required': return '缺少必填字段。';
    case 'additionalProperties': return '包含契约未定义的字段。';
    case 'type': return '字段类型不符合契约。';
    case 'enum':
    case 'const': return '字段值不符合契约。';
    default: return '字段不符合契约（' + error.keyword + '）。';
  }
}

type WorkspaceRepositoryPin = NonNullable<Extract<WorkspaceManifest['members'][number]['ref'], { kind: 'project' }>['repository']>;

export interface WorkspaceProjectMembership {
  readonly projectId: string;
  readonly path: string;
  readonly memberIds: readonly string[];
  readonly packageIds: readonly string[];
  readonly repository?: WorkspaceRepositoryPin;
}

export interface WorkspaceManifestAnalysis {
  readonly projects: readonly WorkspaceProjectMembership[];
}

export function parseWorkspaceManifest(source: string): Result<unknown> {
  try {
    return { ok: true, value: JSON.parse(source) as unknown, diagnostics: [] };
  } catch {
    return failure('INVALID_WORKSPACE_JSON', 'Workspace Manifest 不是有效的 JSON 文本。');
  }
}

export function validateWorkspaceManifest(value: unknown): Result<WorkspaceManifest> {
  if (validate(value)) {
    return { ok: true, value: value as WorkspaceManifest, diagnostics: [] };
  }

  const diagnostics: Diagnostic[] = (validate.errors ?? []).map((error: ErrorObject): Diagnostic => {
    const pointer = schemaPointer(error);
    const index = memberIndex(pointer);
    const subjectRef = index === undefined ? undefined : declaredMemberId(value, index);
    return {
      code: 'INVALID_WORKSPACE_SCHEMA',
      severity: 'error',
      message: schemaMessage(error),
      ...(pointer === undefined ? {} : { pointer }),
      ...(subjectRef === undefined ? {} : { subjectRef }),
      remediation: '请按照 kaiwu.workspace/1 契约修正对应字段。',
    };
  });
  return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
}

/** Validate Workspace member identity and grouping without filesystem access. */
export function analyzeWorkspaceManifest(value: unknown): Result<WorkspaceManifestAnalysis> {
  const validated = validateWorkspaceManifest(value);
  if (!validated.ok) return validated;

  const manifest = validated.value;
  const diagnostics: Diagnostic[] = [];
  const memberIds = new Set<string>();
  const groups = new Map<string, {
    path: string;
    memberIds: string[];
    packageIds: string[];
    hasProjectMember: boolean;
    projectMemberCount: number;
    hasPackageMember: boolean;
    repository?: NonNullable<WorkspaceProjectMembership['repository']>;
  }>();
  const projectPaths = new Map<string, string>();

  manifest.members.forEach((member, index) => {
    const pointer = '/members/' + index;
    if (memberIds.has(member.memberId)) {
      diagnostics.push({
        code: 'DUPLICATE_WORKSPACE_MEMBER_ID',
        severity: 'error',
        pointer: pointer + '/memberId',
        subjectRef: member.memberId,
        message: 'Workspace 内 memberId 必须唯一。',
      });
    } else {
      memberIds.add(member.memberId);
    }

    if (parseProjectRelativePath(member.path, true) === undefined) {
      diagnostics.push({
        code: 'INVALID_WORKSPACE_MEMBER_PATH',
        severity: 'error',
        pointer: pointer + '/path',
        subjectRef: member.memberId,
        message: '成员 path 必须是规范化的 POSIX 相对路径；只有 "." 可表示 Workspace root。',
      });
    }

    const projectId = member.ref.projectId;
    let group = groups.get(projectId);
    if (group === undefined) {
      group = {
        path: member.path,
        memberIds: [],
        packageIds: [],
        hasProjectMember: false,
        projectMemberCount: 0,
        hasPackageMember: false,
      };
      groups.set(projectId, group);
    } else if (group.path !== member.path) {
      diagnostics.push({
        code: 'INCONSISTENT_WORKSPACE_PROJECT_MEMBERSHIP',
        severity: 'error',
        pointer: pointer + '/path',
        subjectRef: member.memberId,
        message: '同一 Project 的所有 Workspace members 必须指向同一个 Project root path。',
      });
    }

    group.memberIds.push(member.memberId);
    if (member.ref.kind === 'project') {
      if (group.hasPackageMember) {
        diagnostics.push({
          code: 'INCONSISTENT_WORKSPACE_PROJECT_MEMBERSHIP',
          severity: 'error',
          pointer: pointer,
          subjectRef: member.memberId,
          message: '同一 Project 不能同时以完整 Project member 和 Engineering Package members 声明。',
        });
      }
      if (group.projectMemberCount > 0) {
        diagnostics.push({
          code: 'DUPLICATE_WORKSPACE_PROJECT_MEMBER',
          severity: 'error',
          pointer,
          subjectRef: member.memberId,
          message: '同一 Project 在 Workspace 中只能声明一个完整 Project member。',
        });
      }
      group.hasProjectMember = true;
      group.projectMemberCount += 1;
    } else {
      if (group.hasProjectMember) {
        diagnostics.push({
          code: 'INCONSISTENT_WORKSPACE_PROJECT_MEMBERSHIP',
          severity: 'error',
          pointer,
          subjectRef: member.memberId,
          message: '同一 Project 不能同时以完整 Project member 和 Engineering Package members 声明。',
        });
      }
      group.hasPackageMember = true;
      if (group.packageIds.includes(member.ref.packageId)) {
        diagnostics.push({
          code: 'DUPLICATE_WORKSPACE_PACKAGE_MEMBER',
          severity: 'error',
          pointer: pointer + '/ref/packageId',
          subjectRef: member.memberId,
          message: '同一 Project 的 Package 不能在 Workspace 中重复声明。',
        });
      } else {
        group.packageIds.push(member.ref.packageId);
      }
    }

    if (member.ref.repository !== undefined) {
      if (group.repository === undefined) {
        group.repository = member.ref.repository;
      } else if (
        group.repository.canonicalUrl !== member.ref.repository.canonicalUrl
        || group.repository.commit !== member.ref.repository.commit
      ) {
        diagnostics.push({
          code: 'WORKSPACE_REPOSITORY_PIN_CONFLICT',
          severity: 'error',
          pointer: pointer + '/ref/repository',
          subjectRef: member.memberId,
          message: '同一 Project 的多个 Workspace members 必须声明一致的 repository pin。',
        });
      }
    }
  });

  for (const [projectId, group] of groups) {
    const memberIndex = manifest.members.findIndex((member) => member.ref.projectId === projectId);
    const member = manifest.members[memberIndex]!;
    const previousProjectId = projectPaths.get(group.path);
    if (previousProjectId !== undefined && previousProjectId !== projectId) {
      diagnostics.push({
        code: 'DUPLICATE_WORKSPACE_PROJECT_PATH',
        severity: 'error',
        pointer: '/members/' + memberIndex + '/path',
        message: '不同 Project identity 不能声明相同的 Workspace-relative root path。',
        subjectRef: member.memberId,
      });
    } else {
      projectPaths.set(group.path, projectId);
    }
  }

  if (diagnostics.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }

  const projects: WorkspaceProjectMembership[] = [...groups.entries()]
    .map(([projectId, group]) => ({
      projectId,
      path: group.path,
      memberIds: [...group.memberIds].sort(compareText),
      packageIds: [...group.packageIds].sort(compareText),
      ...(group.repository === undefined ? {} : { repository: { ...group.repository } }),
    }))
    .sort((a, b) => compareText(a.projectId, b.projectId));

  return {
    ok: true,
    value: Object.freeze({
      projects: Object.freeze(projects.map((project) => Object.freeze({
        ...project,
        memberIds: Object.freeze([...project.memberIds]),
        packageIds: Object.freeze([...project.packageIds]),
        ...(project.repository === undefined ? {} : { repository: Object.freeze({ ...project.repository }) }),
      }))),
    }),
    diagnostics: [],
  };
}
