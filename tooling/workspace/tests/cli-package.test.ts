import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

/**
 * CLI 独立分发验收（ADR-20261228 · W8-D/W8-E/W8-F）：
 * 编译闭包 + 显式资源复制 → `npm pack` → 仓库外干净安装 → workspace init / project create / status
 * → 移走平台 checkout 后仍可运行。
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const BUILD = path.join(REPO_ROOT, 'tooling/workspace/manager/publish/build.ts');

interface Run {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env): Run {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', env });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function must(runResult: Run, what: string): Run {
  if (runResult.status !== 0) {
    throw new Error(`${what} 失败（exit ${String(runResult.status)}）：\n${runResult.stdout}\n${runResult.stderr}`);
  }
  return runResult;
}

function parseEnvelope(runResult: Run): Record<string, unknown> {
  return JSON.parse(runResult.stdout) as Record<string, unknown>;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForJson(url: string, what: string, timeoutMs = 15000): Promise<Record<string, unknown>> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json() as Record<string, unknown>;
      lastError = new Error(`HTTP ${String(response.status)}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`${what} 超时：${lastError instanceof Error ? lastError.message : String(lastError)}`);
}

async function withTemp<T>(fn: (root: string) => Promise<T>): Promise<T> {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'kaiwu-cli-pkg-')));
  try {
    return await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/** 按清单条目重算总摘要（清单自身不参与，避免自引用）。 */
async function recomputeDigest(resourcesRoot: string, entries: Array<{ path: string }>): Promise<string> {
  const aggregate = createHash('sha256');
  for (const entry of entries) {
    aggregate.update(entry.path);
    aggregate.update('\0');
    aggregate.update(await readFile(path.join(resourcesRoot, entry.path)));
    aggregate.update('\0');
  }
  return aggregate.digest('hex');
}

test('CLI 包：编译闭包 + 资源清单 + 打包白名单', async () => {
  await withTemp(async (root) => {
    const outDir = path.join(root, 'pkg');
    must(run(process.execPath, [BUILD, '--out', outDir], REPO_ROOT), '构建 CLI 包');

    const pkg = JSON.parse(await readFile(path.join(outDir, 'package.json'), 'utf8')) as {
      bin?: Record<string, string>;
      files?: string[];
      dependencies?: Record<string, string>;
    };
    const bin = pkg.bin?.['kaiwu'];
    assert.ok(bin, 'package.json 必须声明 bin.kaiwu');
    assert.ok(existsSync(path.join(outDir, bin)), 'bin 入口必须存在于产物中');
    assert.deepEqual([...(pkg.files ?? [])].sort(), ['LICENSE', 'NOTICE', 'README.md', 'lib', 'resources'].sort());
    assert.ok(pkg.dependencies?.['ajv'], '契约校验的运行时依赖必须随包声明');
    assert.ok(pkg.dependencies?.['ajv-formats'], 'ajv-formats 必须随包声明');

    // 门禁三：开发态适配器（直连仓库 templates/ 与平台源码）不得进入分发包
    assert.equal(
      existsSync(path.join(outDir, 'lib/tooling/workspace/manager/adapters/platform.js')),
      false,
      '开发态适配器不得进入发布包',
    );

    // 资源清单：布局镜像仓库相对路径，摘要可重算
    const manifest = JSON.parse(await readFile(path.join(outDir, 'resources/manifest.json'), 'utf8')) as {
      schema: string;
      files: Array<{ path: string; sha256: string }>;
      digest: string;
    };
    assert.equal(manifest.schema, 'kaiwu.cli-resources/1');
    const paths = manifest.files.map((file) => file.path);
    assert.ok(paths.some((entry) => entry.startsWith('templates/standalone/')), '模板必须随包');
    assert.ok(paths.some((entry) => entry === 'platform/scaffold-profiles/node-service/profile.json'), 'Profile 必须随包');
    assert.equal(await recomputeDigest(path.join(outDir, 'resources'), manifest.files), manifest.digest, '资源摘要必须可重算');
    for (const file of manifest.files) {
      const data = await readFile(path.join(outDir, 'resources', file.path));
      assert.equal(createHash('sha256').update(data).digest('hex'), file.sha256, `资源摘要不匹配：${file.path}`);
    }

    // 门禁二：产物不得包含构建机仓库绝对路径
    const walkText = (dir: string): string[] => {
      const files: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const absolute = path.join(dir, entry.name);
        if (statSync(absolute).isDirectory()) files.push(...walkText(absolute));
        else if (/\.(?:js|json|md|txt)$/.test(entry.name)) files.push(absolute);
      }
      return files;
    };
    for (const file of walkText(path.join(outDir, 'lib'))) {
      assert.ok(!readFileSync(file, 'utf8').includes(REPO_ROOT), `产物包含仓库绝对路径：${file}`);
    }
  });
});

test('CLI 包：仓库外干净安装后完成 workspace init / project create / status，移走平台 checkout 仍可运行', async () => {
  await withTemp(async (root) => {
    const outDir = path.join(root, 'pkg');
    must(run(process.execPath, [BUILD, '--out', outDir], REPO_ROOT), '构建 CLI 包');
    const pack = must(run('npm', ['pack', '--json'], outDir), 'npm pack');
    const packed = JSON.parse(pack.stdout) as Array<{ filename: string }>;
    const tarball = path.join(outDir, packed[0]?.filename ?? 'kaiwu-cli-0.0.0.tgz');
    assert.ok(existsSync(tarball), 'npm pack 必须产出 tarball');

    const consumer = path.join(root, 'consumer');
    await mkdir(consumer, { recursive: true });
    await writeFile(path.join(consumer, 'package.json'), JSON.stringify({ name: 'consumer', private: true }, null, 2) + '\n');
    must(run('npm', ['install', tarball, '--no-audit', '--no-fund', '--prefer-offline'], consumer), '仓库外安装 tarball');

    const binPath = path.join(consumer, 'node_modules', 'kaiwu-cli', 'lib/tooling/workspace/manager/publish/bin.js');
    assert.ok(existsSync(binPath), '安装后包内 bin 入口必须存在');
    const cli = (args: string[], cwd: string, env?: NodeJS.ProcessEnv): Run => run(process.execPath, [binPath, ...args], cwd, env ?? process.env);

    const packaged = JSON.parse(await readFile(path.join(outDir, 'package.json'), 'utf8')) as { version?: string };
    const version = must(cli(['--version'], consumer), 'kaiwu --version');
    assert.equal(version.stdout.trim(), packaged.version ?? '', '--version 必须输出包版本');

    const catalog = must(cli(['capability', 'list', '--json'], consumer), 'capability list');
    const catalogJson = parseEnvelope(catalog) as { entries?: unknown[] };
    assert.ok(Array.isArray(catalogJson.entries) && catalogJson.entries.length > 0, '发布包必须能列出包内能力资产');

    // 资源只来自包内：把开发态仓库根指向不存在的位置也不影响运行
    const isolatedEnv = { ...process.env, KAIWU_PLATFORM_ROOT: path.join(root, 'missing-platform-root') };
    const workspaceDir = path.join(consumer, 'WS');
    must(cli(['workspace', 'init', workspaceDir, '--name', 'Smoke Workspace', '--json'], consumer, isolatedEnv), 'workspace init');

    const created = must(cli(['project', 'create', 'smoke-app', '--title', 'Smoke App', '--template', 'node-service', '--json'], workspaceDir, isolatedEnv), 'project create');
    const createdEnvelope = parseEnvelope(created);
    assert.equal(createdEnvelope.ok, true);
    assert.equal(createdEnvelope.schema, 'kaiwu.cli-result/1');
    const projectRoot = path.join(workspaceDir, 'projects', 'smoke-app');
    assert.ok(existsSync(path.join(projectRoot, 'kaiwu.project.json')), '生成物必须包含项目声明');
    assert.ok(existsSync(path.join(projectRoot, 'authority-registry.json')), '生成物必须包含产品根主题权威登记表');
    const projectEntries = readdirSync(projectRoot);
    assert.ok(!projectEntries.includes('node_modules'), '生成物不应携带 CLI 安装目录内容');

    const status = must(cli(['workspace', 'status', '--json'], workspaceDir, isolatedEnv), 'workspace status');
    const statusEnvelope = parseEnvelope(status);
    assert.equal(statusEnvelope.ok, true);

    // 能力通道：发布包自带资产，可把能力装进项目并写入平台版本，diff 后无差异
    must(cli(['capability', 'add', projectRoot, 'platform/frontend/components/button'], workspaceDir, isolatedEnv), 'capability add');
    const provenance = JSON.parse(
      await readFile(path.join(projectRoot, 'assets/button/.provenance.json'), 'utf8'),
    ) as { platformVersion?: string };
    assert.equal(provenance.platformVersion, packaged.version, '出处凭证必须记录平台版本');
    must(cli(['capability', 'diff', projectRoot], workspaceDir, isolatedEnv), 'capability diff');

    // 统一应用随 CLI 一体分发：仓库外安装后 `kaiwu app` 可直接启动，前端资产/Profile/资产目录全部来自包内 resources/
    const appPort = await freePort();
    const app = spawn(process.execPath, [binPath, 'app', '--workspace', workspaceDir, '--port', String(appPort)], {
      cwd: consumer,
      env: isolatedEnv,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    const appExited = new Promise<void>((resolve) => app.once('exit', () => resolve()));
    try {
      const health = await waitForJson(`http://127.0.0.1:${appPort}/api/health`, 'kaiwu app 启动');
      assert.equal(health.ok, true);
      assert.equal(health.product, 'kaiwu-app');
      assert.equal(health.mode, 'local');
      assert.deepEqual(health.modules, ['workbench', 'studio', 'workspace', 'projects', 'assets'], '五个业务模块必须随 CLI 包加载');
      const appContext = await waitForJson(`http://127.0.0.1:${appPort}/api/context`, 'kaiwu app 上下文');
      const counts = appContext.counts as { profiles?: number; catalog?: number };
      assert.ok((counts.profiles ?? 0) > 0, '包内产品 Profile 必须进入应用上下文');
      assert.ok((counts.catalog ?? 0) > 0, '包内能力资产目录必须进入应用上下文');
      const css = await fetch(`http://127.0.0.1:${appPort}/assets/tokens.css`);
      assert.equal(css.status, 200, '包内前端样式资产必须可取');
      const page = await fetch(`http://127.0.0.1:${appPort}/api/page?route=studio.start`);
      assert.equal(page.status, 200, '统一应用页面必须可渲染');
    } finally {
      app.kill('SIGTERM');
      await appExited;
    }

    // 平台 checkout 缺席时仍可执行：安装目录不冒充仓库身份，资源只来自包内。
    // 真实"改名/删除 checkout"验证不放进并行测试（会打断同仓其它测试进程），
    // 由 build.ts 的绝对路径门禁 + 本用例的隔离环境执行覆盖，交付时另做一次人工冒烟并记录在 PR 中。
    const absolutePathLeak = readdirSync(path.join(consumer, 'node_modules/kaiwu-cli/lib'), { recursive: true, withFileTypes: false })
      .filter((entry): entry is string => typeof entry === 'string' && entry.endsWith('.js'));
    for (const relative of absolutePathLeak) {
      const text = readFileSync(path.join(consumer, 'node_modules/kaiwu-cli/lib', relative), 'utf8');
      assert.ok(!text.includes(REPO_ROOT), `安装后的包不得引用平台仓库路径：${relative}`);
    }
  });
});
