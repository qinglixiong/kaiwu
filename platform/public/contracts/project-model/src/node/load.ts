import fs from 'node:fs/promises';
import path from 'node:path';
import type { Diagnostic, Result } from '../../../shared/types/index.js';
import type { ProjectManifest } from '../../types/index.js';
import { parseProjectManifest } from '../core/parse.ts';
import { validateProjectManifest } from '../core/validate.ts';

function failure<T>(code: string, message: string): Result<T> {
  const diagnostic: Diagnostic = { code, severity: 'error', message };
  return { ok: false, diagnostics: [diagnostic] };
}

function isWithinRoot(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}

function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined;
}

/** Load only <projectRoot>/kaiwu.project.json; never infer the root or execute manifest content. */
export async function loadProjectManifest(projectRoot: string): Promise<Result<ProjectManifest>> {
  if (!path.isAbsolute(projectRoot)) {
    return failure('PROJECT_ROOT_NOT_ABSOLUTE', '项目根目录必须是绝对路径。');
  }

  let realRoot: string;
  try {
    realRoot = await fs.realpath(projectRoot);
    const rootStat = await fs.stat(realRoot);
    if (!rootStat.isDirectory()) return failure('PROJECT_ROOT_NOT_FOUND', '指定的项目根目录不存在或不是目录。');
  } catch {
    return failure('PROJECT_ROOT_NOT_FOUND', '指定的项目根目录不存在或不可访问。');
  }

  const manifestCandidate = path.join(realRoot, 'kaiwu.project.json');
  let realManifest: string;
  try {
    realManifest = await fs.realpath(manifestCandidate);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') {
      return failure('PROJECT_MANIFEST_NOT_FOUND', '项目根目录中不存在 kaiwu.project.json。');
    }
    return failure('PROJECT_MANIFEST_READ_FAILED', '无法读取项目 Manifest 文件。');
  }

  if (!isWithinRoot(realRoot, realManifest)) {
    return failure('PROJECT_MANIFEST_PATH_ESCAPE', 'Project Manifest 文件不能通过符号链接指向项目根目录之外。');
  }

  let source: string;
  try {
    const manifestStat = await fs.stat(realManifest);
    if (!manifestStat.isFile()) return failure('PROJECT_MANIFEST_READ_FAILED', 'kaiwu.project.json 必须是普通文件。');
    source = await fs.readFile(realManifest, 'utf8');
  } catch {
    return failure('PROJECT_MANIFEST_READ_FAILED', '无法读取项目 Manifest 文件。');
  }

  const parsed = parseProjectManifest(source);
  if (!parsed.ok) return parsed;
  return validateProjectManifest(parsed.value);
}
