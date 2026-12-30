import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createKaiwuCore } from '../kaiwu-core.ts';
import { createProduct } from '../create-product.ts';
import { REPO_ROOT } from '../asset-catalog.ts';

test('CLI core：生成的产品通过 core 的 check/test/contract/capability', { timeout: 180000 }, async (t) => {
  const core = createKaiwuCore({ repoRoot: REPO_ROOT });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-cli-create-'));
  try {
    const out = path.join(tmp, 'demo-cli');
    const created = await createProduct({ id: 'demo-cli', title: 'CLI 演示', kind: 'node-service', out });
    const dir = created.output;
    // 输出目录会解析符号链接（macOS 的 /var → /private/var），按真实路径比较
    assert.equal(path.dirname(dir), fs.realpathSync(tmp));
    for (const rel of ['package.json', 'AGENTS.md', 'project-context.json', 'kaiwu.deps.lock.json', 'authority-registry.json']) {
      assert.ok(fs.existsSync(path.join(dir, rel)), `缺少 ${rel}`);
    }
    // 平台工具按依赖投放：产品里没有 assets 副本，位置由锁文件给出
    const lock = JSON.parse(fs.readFileSync(path.join(dir, 'kaiwu.deps.lock.json'), 'utf8')) as {
      dependencies: Array<{ kind: string; name: string; path: string }>;
    };
    assert.ok(lock.dependencies.some((dep) => dep.kind === 'tooling' && dep.name === 'project-gate'));
    assert.equal(fs.existsSync(path.join(dir, 'assets/project-gate')), false);

    const generatedDeclaration = JSON.parse(fs.readFileSync(path.join(dir, 'kaiwu.project.json'), 'utf8')) as { projectId?: string };
    const generatedContext = JSON.parse(fs.readFileSync(path.join(dir, 'project-context.json'), 'utf8')) as { projectId?: string };
    assert.match(generatedDeclaration.projectId ?? '', /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(generatedContext.projectId, generatedDeclaration.projectId);

    // TypeScript-first 产品门禁需要本地 tsc：与 CI create-product 步骤一致先安装项目依赖
    const install = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: dir, encoding: 'utf8' });
    const installLog = `${install.stdout}\n${install.stderr}`;
    // 受限环境（离线/沙箱）无法拉取 npm 依赖时跳过全链验证，但代码与断言不降级；CI 有网络时照常执行。
    if (install.status !== 0 && /EALLOWREMOTE|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT/.test(installLog)) {
      t.skip('当前环境无法访问 npm 注册表，跳过产品全链验证（非代码失败）');
      return;
    }
    assert.equal(install.status, 0, installLog);
    const check = core.checkProject(dir);
    assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
    const tests = core.testProject(dir);
    assert.equal(tests.status, 0, `${tests.stdout}\n${tests.stderr}`);
    const contracts = core.checkContracts(dir);
    assert.equal(contracts.ok, true, contracts.problems.join('；'));
    const context = core.getContext(dir);
    assert.match(context, /项目上下文 · demo-cli/);
    assert.match(context, /项目入口（AGENTS\.md）/);
    const status = core.capabilityStatus(dir);
    assert.equal(status.violations.length, 0);
    // 平台工具按依赖消费，不再产生 assets 副本，因此没有可枚举的本地能力副本
    assert.deepEqual(status.entries.map((entry: { asset: string }) => entry.asset).sort(), []);

    // 相对项目路径按当前工作目录解析，不落到仓库根下的同名路径
    const relative = path.relative(process.cwd(), dir);
    assert.equal(core.capabilityStatus(relative).dir, dir);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI core：能力目录可枚举，契约缺失会判红', () => {  const core = createKaiwuCore({ repoRoot: REPO_ROOT });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-cli-contract-'));
  try {
    fs.mkdirSync(path.join(tmp, 'contracts'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'contracts/constants.json'), '{bad json');
    const result = core.checkContracts(tmp);
    assert.equal(result.ok, false);
    assert.ok(result.problems.some((p) => p.includes('JSON 解析失败')));
    const catalog = core.listCapabilities();
    assert.ok(catalog.entries.some((entry) => entry.asset === 'project-gate'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});