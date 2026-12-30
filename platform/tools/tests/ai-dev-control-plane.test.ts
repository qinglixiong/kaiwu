/**
 * L5 冷启动验收：产品生成器产出的独立项目必须“开箱自带” AI 开发控制面，
 * 无需任何平台目录即可完成 任务→命中权威文档→校验登记表 的完整入口流程。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createProduct } from '../create-product.ts';

const SOURCE_ASSET = path.resolve(import.meta.dirname, '../../public/ai-engineering/ai-dev-control-plane');

/** 工具依赖的落盘位置由产品自己的锁文件给出，产品里不再有平台副本。 */
function toolingRelative(projectDir: string, name: string): string {
  const lock = JSON.parse(fs.readFileSync(path.join(projectDir, 'kaiwu.deps.lock.json'), 'utf8')) as {
    dependencies: Array<{ kind: string; name: string; path: string }>;
  };
  const hit = lock.dependencies.find((dep) => dep.kind === 'tooling' && dep.name === name);
  if (!hit) throw new Error(`锁文件缺少工具依赖：${name}`);
  return hit.path;
}

function runControlPlane(cwd: string, args: string[]): { status: number | null; output: string } {
  const entry = path.join(toolingRelative(cwd, 'ai-dev-control-plane'), 'tools/control-plane.ts');
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', entry, ...args], {
    cwd, encoding: 'utf8',
  });
  return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

async function withTempParent(fn: (parent: string) => Promise<void>): Promise<void> {
  const parent = await mkdtemp(path.join(tmpdir(), 'kaiwu-control-plane-'));
  try { await fn(parent); } finally { await rm(parent, { recursive: true, force: true }); }
}

for (const kind of ['custom', 'node-service'] as const) {
  test(`冷启动：${kind} 产品自带控制面并可直接运行入口/校验/篡改检测`, async () => {
    await withTempParent(async (parent) => {
      const out = path.join(parent, 'product');
      await createProduct({ id: `cold-${kind}`, title: `Cold ${kind}`, out, kind });

      // 入口资产完整：AGENTS 指向控制面、根登记表与工具落盘（不含任务卡/交付报告模板）
      const agents = await readFile(path.join(out, 'AGENTS.md'), 'utf8');
      assert.match(agents, /authority-registry\.json/);
      assert.match(agents, /deps\/tooling\/ai-dev-control-plane\/[^/]+\/tools\/control-plane\.ts/);
      assert.doesNotMatch(agents, /assets\/ai-dev-control-plane\//);
      // 入口事实必须与落盘文件一致：声明是 kaiwu.project.json，不得再指向已退役的 project.config.json
      assert.match(agents, /kaiwu\.project\.json/);
      assert.doesNotMatch(agents, /project\.config\.json/);
      const readme = await readFile(path.join(out, 'README.md'), 'utf8');
      assert.match(readme, /kaiwu\.project\.json/);
      assert.doesNotMatch(readme, /project\.config\.json/);
      const registry = JSON.parse(await readFile(path.join(out, 'authority-registry.json'), 'utf8'));
      assert.equal(registry.schema, 'kaiwu.ai-control-plane.registry/1');
      assert.equal(registry.nonAuthoritative.length, 0);
      assert.equal(registry.pending.length, 0);
      assert.ok(registry.topics.every((t: { owner: string }) => typeof t.owner === 'string' && t.owner.length > 0));

      // 冷启动入口：--task 按关键词只命中权威 owner 文档
      const task = runControlPlane(out, ['--task', '完善 README 产品目标说明']);
      assert.equal(task.status, 0, task.output);
      assert.match(task.output, /README\.md/);
      assert.match(task.output, /下一步/);

      // 机器可读视图
      const json = runControlPlane(out, ['--task', '修改产品目标', '--json']);
      assert.equal(json.status, 0, json.output);
      const view = JSON.parse(json.output);
      assert.equal(view.schema, 'kaiwu.ai-control-plane.view/1');
      assert.ok(view.matched.length >= 1);

      const check = runControlPlane(out, ['--check']);
      assert.equal(check.status, 0, check.output);

      // 产品自身门禁 npm run check 必须连带校验控制面登记表
      const productCheck = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'check.ts'], { cwd: out, encoding: 'utf8' });
      const productCheckOutput = `${productCheck.stdout ?? ''}${productCheck.stderr ?? ''}`;
      assert.equal(productCheck.status, 0, productCheckOutput);
      assert.match(productCheckOutput, /控制面登记表校验通过/);

      // 篡改登记表指向不存在/越界 owner 必须被 --check 与 --task 拒绝
      const broken = await readFile(path.join(out, 'authority-registry.json'), 'utf8');
      await writeFile(path.join(out, 'authority-registry.json'), broken.replace('"owner": "README.md"', '"owner": "../outside.md"'));
      const rejectedCheck = runControlPlane(out, ['--check']);
      assert.equal(rejectedCheck.status, 1, rejectedCheck.output);
      const rejectedTask = runControlPlane(out, ['--task', 'README']);
      assert.equal(rejectedTask.status, 1, rejectedTask.output);

      // 登记表坏了，产品自身门禁也必须红灯（不遵守就走不通）
      const rejectedProductCheck = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'check.ts'], { cwd: out, encoding: 'utf8' });
      const rejectedOutput = `${rejectedProductCheck.stdout ?? ''}${rejectedProductCheck.stderr ?? ''}`;
      assert.equal(rejectedProductCheck.status, 1, rejectedOutput);
      assert.match(rejectedOutput, /控制面登记表校验未通过/);
    });
  });
}

test('随包能力资产只有平台源一份，模板侧不再保存分发副本', async () => {
  const { readdirSync, existsSync } = await import('node:fs');
  const repo = path.resolve(import.meta.dirname, '../../..');
  const copies: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'deps') continue;
      if ((entry.name === 'project-gate' || entry.name === 'ai-dev-control-plane') && path.basename(dir) === 'assets') copies.push(full);
      walk(full);
    }
  };
  walk(path.join(repo, 'templates'));
  assert.deepEqual(copies, [], '随包能力资产由平台源注入，模板与产品模板不得再存第二份源码');
  assert.equal(existsSync(path.join(repo, 'templates/standalone/assets')), false);
});
