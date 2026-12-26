import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { failure, isErrno } from './errors.ts';
import { MEMBER_ID_PATTERN, UUID_V7_PATTERN } from './paths.ts';

export const LOCAL_DESCRIPTOR_SCHEMA = 'kaiwu.workspace-local/1';
export const LOCAL_DESCRIPTOR_RELATIVE_PATH = path.join('.kaiwu', 'workspace.local.json');

export type ExternalMemberKind = 'project' | 'repository';

export interface LocalExternalMember {
  readonly memberId: string;
  readonly kind: ExternalMemberKind;
  readonly projectId?: string;
  readonly path: string;
  readonly description?: string;
}

/**
 * Machine-local workspace overlay. It is never a shared S03 membership manifest:
 * it records out-of-root projects and non-Kaiwu repositories that cannot be
 * represented by kaiwu.workspace/1 (whose member paths must stay inside the root).
 */
export interface LocalWorkspaceDescriptor {
  readonly schema: typeof LOCAL_DESCRIPTOR_SCHEMA;
  readonly workspaceId: string;
  readonly name: string;
  externalMembers: LocalExternalMember[];
}

function hasControlCharacters(value: string): boolean {
  return /[\u0000-\u001f\u007f]/.test(value);
}

export function validateLocalDescriptor(value: unknown): LocalWorkspaceDescriptor {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', '本地工作区描述文件必须是 JSON 对象');
  }
  const record = value as Record<string, unknown>;
  if (record.schema !== LOCAL_DESCRIPTOR_SCHEMA) {
    throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', `本地工作区描述文件 schema 必须是 ${LOCAL_DESCRIPTOR_SCHEMA}`);
  }
  if (typeof record.workspaceId !== 'string' || !UUID_V7_PATTERN.test(record.workspaceId)) {
    throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', '本地工作区 workspaceId 必须是 UUIDv7');
  }
  if (typeof record.name !== 'string' || !record.name.trim() || hasControlCharacters(record.name)) {
    throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', '本地工作区 name 必须是非空可读文本');
  }
  if (!Array.isArray(record.externalMembers)) {
    throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', '本地工作区 externalMembers 必须是数组');
  }
  const memberIds = new Set<string>();
  const projectIds = new Set<string>();
  const externalMembers: LocalExternalMember[] = [];
  record.externalMembers.forEach((raw, index) => {
    const pointer = `externalMembers[${index}]`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', `${pointer} 必须是对象`);
    }
    const member = raw as Record<string, unknown>;
    if (typeof member.memberId !== 'string' || !MEMBER_ID_PATTERN.test(member.memberId)) {
      throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', `${pointer}.memberId 不合规`);
    }
    if (memberIds.has(member.memberId)) {
      throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', `本地工作区 memberId 重复：${member.memberId}`);
    }
    memberIds.add(member.memberId);
    if (member.kind !== 'project' && member.kind !== 'repository') {
      throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', `${pointer}.kind 必须是 project 或 repository`);
    }
    if (typeof member.path !== 'string' || !member.path.trim() || hasControlCharacters(member.path)) {
      throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', `${pointer}.path 必须是非空路径且不能包含控制字符`);
    }
    if (member.kind === 'project') {
      if (typeof member.projectId !== 'string' || !UUID_V7_PATTERN.test(member.projectId)) {
        throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', `${pointer}.projectId 必须是 UUIDv7`);
      }
      if (projectIds.has(member.projectId)) {
        throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', `本地工作区 projectId 重复：${member.projectId}`);
      }
      projectIds.add(member.projectId);
    } else if (member.projectId !== undefined) {
      throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', `${pointer} 是 repository 成员，不能声明 projectId`);
    }
    if (member.description !== undefined && (typeof member.description !== 'string' || hasControlCharacters(member.description))) {
      throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', `${pointer}.description 必须是可读文本`);
    }
    externalMembers.push({
      memberId: member.memberId,
      kind: member.kind,
      ...(member.kind === 'project' ? { projectId: member.projectId as string } : {}),
      path: member.path,
      ...(member.description === undefined ? {} : { description: member.description }),
    });
  });
  return {
    schema: LOCAL_DESCRIPTOR_SCHEMA,
    workspaceId: record.workspaceId,
    name: record.name.trim(),
    externalMembers,
  };
}

export async function readJsonFile(file: string): Promise<unknown | undefined> {
  let source: string;
  try {
    source = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (isErrno(error, 'ENOENT')) return undefined;
    throw failure('FILE_READ_FAILED', `无法读取文件：${file}`);
  }
  try {
    return JSON.parse(source) as unknown;
  } catch {
    throw failure('INVALID_JSON', `文件不是合法 JSON：${file}`);
  }
}

/** Write JSON through a same-directory temp file so readers never observe a partial manifest. */
export async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  const directory = path.dirname(file);
  await fs.mkdir(directory, { recursive: true });
  const temp = path.join(directory, `.${path.basename(file)}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`);
  try {
    await fs.writeFile(temp, JSON.stringify(value, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
    await fs.rename(temp, file);
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => undefined);
    throw failure('FILE_WRITE_FAILED', `无法写入文件：${file}`, { cause: error instanceof Error ? error.message : String(error) });
  }
}

export async function removeFileIfExists(file: string): Promise<boolean> {
  try {
    await fs.unlink(file);
    return true;
  } catch (error) {
    if (isErrno(error, 'ENOENT')) return false;
    throw failure('FILE_WRITE_FAILED', `无法删除文件：${file}`);
  }
}
