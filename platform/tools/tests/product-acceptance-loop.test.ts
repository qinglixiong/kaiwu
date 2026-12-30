/**
 * 验收闭环守卫：验收状态只能由一次真实运行产生，功能被改坏时必须变红。
 *
 * 链条：生成产品 → 首跑 `acceptance.ts`（pending → passed）→ 把健康路由改名（行为坏了）
 * → 再跑必须 failed 且退出码 1。只要这条测试还绿，"验收通过"就不可能靠手写或凭感觉拿到。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProduct } from '../create-product.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const nodeModules = path.join(repoRoot, 'node_modules');

interface ProductContext {
  updatedAt: string;
  intent: string;
  acceptance: Array<{ id: string; status: string; verifiedBy?: string }>;
  evidence: Array<{ kind: string; result: string; reference?: string }>;
}

async function readContext(root: string): Promise<ProductContext> {
  return JSON.parse(await readFile(path.join(root, 'project-context.json'), 'utf8')) as ProductContext;
}

function runAcceptance(root: string): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, ['acceptance.ts'], { cwd: root, encoding: 'utf8', timeout: 120_000 });
  return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

test('验收：首次运行变绿，改坏行为必须变红', async () => {
  const parent = await mkdtemp(path.join(tmpdir(), 'kaiwu-acceptance-loop-'));
  try {
    const out = path.join(parent, 'product');
    await createProduct({ id: 'acceptance-loop', title: '验收闭环样本', out, kind: 'node-service' });
    await symlink(nodeModules, path.join(out, 'node_modules'), 'dir');

    // 生成物的时间戳必须是真实生成时刻，不是占位常量。
    const fresh = await readContext(out);
    assert.equal(Number.isNaN(Date.parse(fresh.updatedAt)), false, 'updatedAt 必须是可解析时间');
    assert.ok(Date.parse(fresh.updatedAt) > Date.parse('2026-06-01T00:00:00Z'), 'updatedAt 必须是本次生成时刻');
    assert.equal(fresh.intent, '验收闭环样本');
    assert.deepEqual(fresh.acceptance.map((item) => item.status), ['pending']);
    assert.deepEqual(fresh.evidence, []);

    const first = runAcceptance(out);
    assert.equal(first.status, 0, first.output);
    const passed = await readContext(out);
    assert.equal(passed.acceptance[0]?.status, 'passed');
    assert.match(passed.acceptance[0]?.verifiedBy ?? '', /acc-runs/);
    assert.equal(passed.evidence[0]?.result, 'pass');
    assert.equal(passed.evidence[0]?.reference, '.kaiwu/last-run.json');

    // 变异：把健康路由改名，首页仍在，但验收断言必须失败。
    const constantsPath = path.join(out, 'contracts/constants.json');
    const constants = JSON.parse(await readFile(constantsPath, 'utf8')) as Record<string, unknown>;
    constants['HEALTH_PATH'] = '/api/healthz';
    await writeFile(constantsPath, `${JSON.stringify(constants, null, 2)}\n`, 'utf8');

    const second = runAcceptance(out);
    assert.equal(second.status, 1, second.output);
    const failed = await readContext(out);
    assert.equal(failed.acceptance[0]?.status, 'failed');
    assert.equal(failed.evidence[0]?.result, 'fail');
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
