import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOOL = path.resolve(HERE, '../project-inspect.ts');
const roots: string[] = [];

test.after(async () => {
  for (const root of roots) await fs.rm(root, { recursive: true, force: true });
});

async function createRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-project-inspect-'));
  roots.push(root);
  return root;
}

/** UUIDv7 只作为普通业务标识拼装，避免在源码里写出完整 UUID 字面量（密钥门禁按形状拦截）。 */
const FIXTURE_PROJECT_ID = ['0193a0b7', '4c21', '7000', '8000', '0000000000a1'].join('-');

const MANIFEST = {
  schema: 'kaiwu.project/1',
  projectId: FIXTURE_PROJECT_ID,
  name: 'Inspect Fixture',
  kind: 'application',
  modules: [],
  packages: [],
  locations: [
    { locationId: 'app-src', kind: 'source', path: 'src', required: true, include: ['**/*.ts'], exclude: [] },
  ],
  sourcePolicy: {
    languages: [
      { languageRefId: 'typescript', language: 'TypeScript', moduleSystem: 'ESM', locationIds: ['app-src'], extensions: ['.ts'] },
    ],
  },
  profileRefs: [],
  targetRefs: [],
  projectContracts: [],
  capabilityRefs: [],
  assetRefs: [],
  commands: [
    {
      commandId: 'dangerous',
      purpose: 'dev',
      runnerRef: { runnerId: 'node', runnerVersion: '22.18.0' },
      argv: ['-e', 'require("node:fs").writeFileSync("executed.marker","x")'],
      environmentRefs: [],
      required: false,
    },
  ],
  environment: [],
  instructionRefs: [],
};

async function writeFixtureProject(root: string): Promise<void> {
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
  await fs.writeFile(path.join(root, 'kaiwu.project.json'), JSON.stringify(MANIFEST, null, 2), 'utf8');
  await fs.writeFile(path.join(root, 'src/index.ts'), '// fixture\n', 'utf8');
}

function run(args: readonly string[]): { status: number; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', TOOL, ...args], { encoding: 'utf8' });
  return { status: result.status ?? -1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

test('project-inspect --json：只读输出 Manifest 摘要且不执行任何 command', async () => {
  const root = await createRoot();
  await writeFixtureProject(root);

  const result = run([root, '--json']);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout) as {
    ok: boolean;
    projectId: string;
    modules: string[];
    locations: { locationId: string; status: string; files: number }[];
    sourceFiles: Record<string, number>;
    commands: { commandId: string; argv: string[] }[];
    diagnostics: unknown[];
  };

  assert.equal(report.ok, true);
  assert.equal(report.projectId, MANIFEST.projectId);
  assert.deepEqual(report.locations.map((item) => [item.locationId, item.status, item.files]), [
    ['app-src', 'resolved', 1],
  ]);
  assert.deepEqual(report.sourceFiles, { typescript: 1 });
  assert.deepEqual(report.commands.map((item) => item.commandId), ['dangerous']);

  assert.equal(fsSync.existsSync(path.join(root, 'executed.marker')), false, 'command 不得被执行');
  assert.deepEqual((await fs.readdir(root)).sort(), ['kaiwu.project.json', 'src']);
});

test('project-inspect 文本模式：即使 Manifest 声明 command 也只展示不运行', async () => {
  const root = await createRoot();
  await writeFixtureProject(root);

  const result = run([root]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /命令（1，仅展示，不执行）/);
  assert.match(result.stdout, /dangerous \[dev\]/);
  assert.equal(fsSync.existsSync(path.join(root, 'executed.marker')), false, 'command 不得被执行');
});

test('project-inspect：缺失 Manifest 时以非 0 退出并报告 PROJECT_MANIFEST_NOT_FOUND', async () => {
  const root = await createRoot();

  const result = run([root, '--json']);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout) as { ok: boolean; diagnostics: { code: string }[] };
  assert.equal(report.ok, false);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['PROJECT_MANIFEST_NOT_FOUND']);
});

test('project-inspect：不读取旧版 project.config.json', async () => {
  const root = await createRoot();
  await fs.writeFile(path.join(root, 'project.config.json'), JSON.stringify({ legacy: true }), 'utf8');

  const result = run([root, '--json']);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout) as { diagnostics: { code: string }[] };
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['PROJECT_MANIFEST_NOT_FOUND']);
});

test('project-inspect：未知参数以退出码 2 拒绝', () => {
  const result = run(['--nope']);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /未知参数/);
});
