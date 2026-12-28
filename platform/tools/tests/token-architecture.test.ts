import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 令牌层架构检查（分批落地，当前覆盖批次一「接链」）：
 * - 外壳几何有唯一真源契约，生成物由生成器重建，且生成可复现；
 * - 生成物与契约不一致（被手改、或改了契约没重生成）即失败；
 * - 失效的旧来源路径与旧供应商代号不得回流到令牌资产说明里。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const PKG = path.join(ROOT, 'platform/frontend/tokens/cockpit-tokens');
const CONTRACT = path.join(PKG, 'geometry/app-shell/contract.json');
const GENERATED = path.join(PKG, 'appearance/shell-geometry.generated.css');
const GENERATOR = 'platform/tools/build-shell-tokens.ts';

function run(args: string[]): { status: number | null; out: string } {
  const result = spawnSync(process.execPath, [path.join(ROOT, GENERATOR), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return { status: result.status, out: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

const hash = (file: string): string => fs.readFileSync(file, 'utf8');

describe('令牌层架构：外壳几何接链', () => {
  it('几何契约存在、schema 正确且指向同一条产物路径', () => {
    assert.ok(fs.existsSync(CONTRACT), `缺几何契约 ${CONTRACT}`);
    const contract = JSON.parse(fs.readFileSync(CONTRACT, 'utf8')) as {
      $schema: string;
      output: string;
      generator: string;
      tokens: unknown[];
    };
    assert.equal(contract.$schema, 'kaiwu.shell-geometry/1');
    assert.equal(contract.output, 'platform/frontend/tokens/cockpit-tokens/appearance/shell-geometry.generated.css');
    assert.equal(contract.generator, GENERATOR);
    assert.ok(contract.tokens.length > 0, '契约不得为空');
  });

  it('生成可复现：重生成不改动产物，且产物与契约一致', () => {
    const before = hash(GENERATED);
    const built = run([]);
    assert.equal(built.status, 0, `重生成失败：${built.out}`);
    assert.equal(hash(GENERATED), before, '生成不确定：同一份契约两次生成产物不同');
    const checked = run(['--check']);
    assert.equal(checked.status, 0, `产物与契约不一致：${checked.out}`);
  });

  it('生成器与校验脚本成对存在，命令可发现', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    assert.equal(pkg.scripts['tokens:build'], `node ${GENERATOR}`);
    assert.equal(pkg.scripts['tokens:check'], `node ${GENERATOR} --check`);
  });

  it('失效旧来源与旧供应商代号不得回流', () => {
    const files = [
      path.join(PKG, 'manifest.json'),
      path.join(PKG, 'README.md'),
      GENERATED,
    ];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      assert.equal(text.includes('foundation/kernel/design'), false, `${path.basename(file)} 仍引用失效的外部目录`);
      assert.equal(/qoder/i.test(text), false, `${path.basename(file)} 仍含旧供应商代号`);
    }
  });
});
