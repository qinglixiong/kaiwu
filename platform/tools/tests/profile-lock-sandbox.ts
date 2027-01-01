/**
 * Profile Lock 测试沙箱：临时仓库、最小模板骨架、CLI 进程调用与文件摘要。
 *
 * 只给 `profile-lock-cli.test.ts` / `profile-lock-edge-cases.test.ts` 使用；
 * 所有路径都在系统临时目录下，绝不触碰真实 `platform/scaffold-profiles/profile.lock.json`。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_SCHEMA } from '../profile-registry.ts';

const here = path.dirname(fileURLToPath(import.meta.url));

/** 被测 CLI 入口（用真实子进程执行，验证退出码与磁盘副作用，而不是纯函数行为）。 */
export const CLI_PATH = path.join(here, '..', 'profile-lock.ts');

const TEMPLATE_ROOT = 'templates/demo';

export interface Sandbox {
  readonly root: string;
  readonly profilesRoot: string;
  readonly lockPath: string;
  dispose(): void;
}

export function profileDocument(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: PROFILE_SCHEMA,
    id,
    version: '1.0.0',
    templateId: id,
    templateVersion: '1.0.0',
    templateRoot: TEMPLATE_ROOT,
    kinds: [id],
    includeGate: true,
    projectKind: 'application',
    ...overrides,
  };
}

export function writeProfile(sandbox: Sandbox, id: string, overrides: Record<string, unknown> = {}): void {
  mkdirSync(path.join(sandbox.profilesRoot, id), { recursive: true });
  writeFileSync(
    path.join(sandbox.profilesRoot, id, 'profile.json'),
    `${JSON.stringify(profileDocument(id, overrides), null, 2)}\n`,
    'utf8',
  );
}

export function removeProfile(sandbox: Sandbox, id: string): void {
  rmSync(path.join(sandbox.profilesRoot, id), { recursive: true, force: true });
}

/** 建一个最小可加载的仓库：<root>/platform/scaffold-profiles + <root>/templates/demo。 */
export function createSandbox(documents: Record<string, Record<string, unknown>>): Sandbox {
  const root = mkdtempSync(path.join(tmpdir(), 'kaiwu-profile-lock-cli-'));
  const profilesRoot = path.join(root, 'platform', 'scaffold-profiles');
  const lockPath = path.join(profilesRoot, 'profile.lock.json');
  mkdirSync(path.join(root, TEMPLATE_ROOT), { recursive: true });
  writeFileSync(path.join(root, TEMPLATE_ROOT, 'kaiwu.project.json.tpl'), '{}\n', 'utf8');
  const sandbox: Sandbox = { root, profilesRoot, lockPath, dispose: () => rmSync(root, { recursive: true, force: true }) };
  for (const [id, overrides] of Object.entries(documents)) writeProfile(sandbox, id, overrides);
  return sandbox;
}

/** Lock 文件内容摘要；文件不存在返回 `absent`，用于断言「失败操作没有污染磁盘」。 */
export function lockFingerprint(lockPath: string): string {
  if (!existsSync(lockPath)) return 'absent';
  return createHash('sha256').update(readFileSync(lockPath)).digest('hex');
}

export interface CliResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** 以真实子进程运行 CLI；`--root` 固定指向沙箱，避免误操作真实仓库。 */
export function runCli(root: string, args: readonly string[]): CliResult {
  const result = spawnSync(process.execPath, [CLI_PATH, '--root', root, ...args], {
    encoding: 'utf8',
    timeout: 120_000,
  });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}
