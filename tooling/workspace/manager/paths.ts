import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ManagerError, failure, usageError } from './errors.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MEMBER_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
export const PROJECT_MANIFEST_FILE = 'kaiwu.project.json';
export const WORKSPACE_MANIFEST_FILE = 'kaiwu.workspace.json';
export const LOCAL_DESCRIPTOR_FILE = 'workspace.local.json';

/**
 * Root of the Kaiwu platform checkout used by the development adapter (repo templates + project-model source).
 * Only the development adapter calls this; published CLI packages ship their own bundled resources
 * and must not infer repository identity from the install directory.
 */
export function resolvePlatformRepoRoot(): string {
  const fromEnv = process.env.KAIWU_PLATFORM_ROOT;
  if (fromEnv && fromEnv.trim()) return path.resolve(fromEnv);
  return path.resolve(HERE, '../../..');
}

export function isPlatformRepoRoot(candidate: string): boolean {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(candidate, 'package.json'), 'utf8')) as { name?: unknown };
    return pkg.name === 'kaiwu' && fs.existsSync(path.join(candidate, 'templates'));
  } catch {
    return false;
  }
}

export function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}

function foldForComparison(value: string): string {
  return process.platform === 'win32' ? value.toLowerCase() : value;
}

/** Lexical containment check after resolving both sides; equal paths count as contained. */
export function isWithin(parent: string, candidate: string): boolean {
  const from = foldForComparison(path.resolve(parent));
  const to = foldForComparison(path.resolve(candidate));
  const relative = path.relative(from, to);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}

export function relativePosix(fromDir: string, target: string): string {
  return toPosix(path.relative(fromDir, target));
}

export function resolveMemberPath(workspaceRoot: string, memberPath: string): string {
  return path.isAbsolute(memberPath) ? path.resolve(memberPath) : path.resolve(workspaceRoot, memberPath);
}

export function validateSlug(value: string, label = '项目名称'): string {
  if (!SLUG_PATTERN.test(value) || value.length < 2 || value.length > 40) {
    throw new ManagerError('PROJECT_NAME_INVALID', `${label}必须是 2–40 位小写 kebab-case（小写字母、数字和连字符）`, 2, { value });
  }
  return value;
}

export function validateMemberId(value: string): string {
  if (!MEMBER_ID_PATTERN.test(value)) {
    throw usageError('memberId 必须以字母或数字开头，只能包含字母、数字、点、下划线、冒号和连字符', { value });
  }
  return value;
}

export function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  if (!slug) throw failure('PROJECT_NAME_DERIVATION_FAILED', `无法从 ${JSON.stringify(value)} 推导项目名称，请显式传入 --name`);
  return slug;
}

export function realpathOrUndefined(candidate: string): string | undefined {
  try {
    return fs.realpathSync(candidate);
  } catch {
    return undefined;
  }
}

export function pathEntryExists(candidate: string): boolean {
  try {
    fs.lstatSync(candidate);
    return true;
  } catch {
    return false;
  }
}
