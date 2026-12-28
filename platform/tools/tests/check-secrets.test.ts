import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/* 密钥扫描活跃实现；历史同名脚本已于 2026-12-28 移出仓库，check-all.ts 只调用本文件 */
const GATE = path.resolve(HERE, '../check-secrets.ts');

/** UUID 用分段拼装，避免本测试文件自身被该门禁按形状命中。 */
const join = (...parts: string[]): string => parts.join('-');
const UUID_V7 = join('0193a0b7', '4c21', '7000', '8000', '0000000000a1');
const UUID_V4 = join('0193a0b7', '4c21', '4000', '8000', '0000000000a1');
/** 假密钥同样分段拼装，避免本文件自身被门禁按形状命中。 */
const FAKE_RTH_KEY = join('abcdefghijklmnop', '1234');

const roots: string[] = [];

test.after(async () => {
  for (const root of roots) await fs.rm(root, { recursive: true, force: true });
});

async function createRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-secret-gate-'));
  roots.push(root);
  return root;
}

async function write(root: string, relative: string, body: string): Promise<void> {
  const absolute = path.join(root, relative);
  await fs.mkdir(path.dirname(absolute), { recursive: true });
  await fs.writeFile(absolute, body, 'utf8');
}

function manifest(projectId: string, extra: Record<string, string> = {}): string {
  return JSON.stringify({ schema: 'kaiwu.project/1', name: 'fixture', projectId, ...extra }, null, 2) + '\n';
}

function runGate(args: readonly string[]): { status: number; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [GATE, ...args], { encoding: 'utf8' });
  return { status: result.status ?? -1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function git(root: string, args: readonly string[]): void {
  const result = spawnSync('git', ['-c', 'user.email=ci@example.com', '-c', 'user.name=CI', '-c', 'commit.gpgsign=false', ...args], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
}

test('密钥门禁：仓库根 kaiwu.project.json 的 UUIDv7 projectId 豁免', async () => {
  const root = await createRoot();
  await write(root, 'kaiwu.project.json', manifest(UUID_V7));

  const result = runGate(['--root', root]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /未发现明文密钥/);
});

test('密钥门禁：子目录 Manifest 的同一 projectId 不豁免', async () => {
  const root = await createRoot();
  await write(root, 'apps/web/kaiwu.project.json', manifest(UUID_V7));

  const result = runGate(['--root', root]);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /apps\/web\/kaiwu\.project\.json:4 · UUID 形式的密钥/);
});

test('密钥门禁：普通文件中的 UUID 仍然红灯', async () => {
  const root = await createRoot();
  await write(root, 'notes.md', `token: ${UUID_V7}\n`);

  const result = runGate(['--root', root]);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /notes\.md:1 · UUID 形式的密钥/);
});

test('密钥门禁：UUIDv4 的 projectId 不豁免', async () => {
  const root = await createRoot();
  await write(root, 'kaiwu.project.json', manifest(UUID_V4));

  const result = runGate(['--root', root]);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /kaiwu\.project\.json:4 · UUID 形式的密钥/);
});

test('密钥门禁：根 Manifest 中其他字段的 UUID 不豁免', async () => {
  const root = await createRoot();
  await write(root, 'kaiwu.project.json', manifest(UUID_V7, { apiKey: UUID_V7 }));

  const result = runGate(['--root', root]);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /· UUID 形式的密钥/);
  assert.match(result.stderr, /:5 · UUID 形式的密钥/);
});

test('密钥门禁：合法 projectId 旁边的 API Key / Token 仍然红灯', async () => {
  const root = await createRoot();
  await write(root, 'kaiwu.project.json', manifest(UUID_V7, { note: 'ok' }));
  await write(root, '.env', ['RTH_API_KEY=', FAKE_RTH_KEY, '\n'].join(''));

  const result = runGate(['--root', root]);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /RTH_API_KEY 赋了真实值/);
  assert.doesNotMatch(result.stderr, /kaiwu\.project\.json/);
});

test('密钥门禁 --staged 与递归扫描判定一致：根豁免、子目录不豁免', async () => {
  const root = await createRoot();
  git(root, ['init', '-q']);
  await write(root, 'kaiwu.project.json', manifest(UUID_V7));
  await write(root, 'apps/web/kaiwu.project.json', manifest(UUID_V7));
  git(root, ['add', 'kaiwu.project.json']);
  git(root, ['commit', '-q', '-m', 'root manifest']);

  git(root, ['add', 'apps/web/kaiwu.project.json']);
  const staged = runGate(['--root', root, '--staged']);
  assert.equal(staged.status, 1, staged.stdout);
  assert.match(staged.stderr, /apps\/web\/kaiwu\.project\.json:4 · UUID 形式的密钥/);
  assert.doesNotMatch(staged.stderr, /(^|\s)kaiwu\.project\.json:4/m);

  git(root, ['reset', '-q', 'apps/web/kaiwu.project.json']);
  const clean = runGate(['--root', root, '--staged']);
  assert.equal(clean.status, 0, clean.stderr);

  const recursive = runGate(['--root', root]);
  assert.equal(recursive.status, 1, recursive.stdout, '未暂存的子目录 Manifest 在递归扫描中仍应命中');
});

test('密钥门禁 --root 缺少参数时以退出码 2 拒绝', () => {
  const result = runGate(['--root']);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /需要一个目录参数/);
});
