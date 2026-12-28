import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 令牌层架构检查（分批落地）。
 * 批次一「接链」：外壳几何有唯一真源契约，生成物可重建、可复现，旧来源不得回流。
 * 批次二「颜色归属」：主题只覆写令牌已有词汇，覆写清单是契约，装配顺序固定为令牌先主题后。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const PKG = path.join(ROOT, 'platform/frontend/tokens/cockpit-tokens');
const CONTRACT = path.join(PKG, 'geometry/app-shell/contract.json');
const GENERATED = path.join(PKG, 'appearance/shell-geometry.generated.css');
const GENERATOR = 'platform/tools/build-shell-tokens.ts';

const TOKEN_FILES = [
  'platform/frontend/tokens/cockpit-tokens/appearance/tokens.css',
  'platform/frontend/tokens/cockpit-tokens/appearance/texture.css',
  'platform/frontend/tokens/cockpit-tokens/appearance/base.css',
  'platform/frontend/tokens/cockpit-tokens/appearance/shell-geometry.generated.css',
];
const THEME_CSS = 'platform/frontend/themes/cockpit-theme/appearance/theme.css';
const THEME_MANIFEST = 'platform/frontend/themes/cockpit-theme/manifest.json';

function run(args: string[]): { status: number | null; out: string } {
  const result = spawnSync(process.execPath, [path.join(ROOT, GENERATOR), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return { status: result.status, out: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const hash = (file: string): string => fs.readFileSync(file, 'utf8');

const declared = (rel: string): Set<string> => new Set(read(rel).match(/--kw-[a-z0-9-]+(?=\s*:)/g) ?? []);

function selectorBlock(css: string, selector: string): string {
  const pattern = new RegExp(`${selector.replace(/[[\]'=]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'g');
  return [...css.matchAll(pattern)].map((m) => m[1] ?? '').join('\n');
}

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
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    assert.equal(pkg.scripts['tokens:build'], `node ${GENERATOR}`);
    assert.equal(pkg.scripts['tokens:check'], `node ${GENERATOR} --check`);
  });

  it('失效旧来源与旧供应商代号不得回流', () => {
    for (const file of ['platform/frontend/tokens/cockpit-tokens/manifest.json', 'platform/frontend/tokens/cockpit-tokens/README.md']) {
      const text = read(file);
      assert.equal(text.includes('foundation/kernel/design'), false, `${path.basename(file)} 仍引用失效的外部目录`);
      assert.equal(/qoder/i.test(text), false, `${path.basename(file)} 仍含旧供应商代号`);
    }
    const generated = hash(GENERATED);
    assert.equal(generated.includes('foundation/kernel/design'), false, '生成物仍引用失效的外部目录');
    assert.equal(/qoder/i.test(generated), false, '生成物仍含旧供应商代号');
  });
});

describe('令牌层架构：颜色归属（主题 ⊂ 令牌）', () => {
  it('主题声明的变量必须全部在令牌资产里已有定义（主题不得新造词汇）', () => {
    const tokenVars = new Set(TOKEN_FILES.flatMap((rel) => [...declared(rel)]));
    const orphans = [...declared(THEME_CSS)].filter((name) => !tokenVars.has(name));
    assert.deepEqual(orphans.sort(), [], '主题出现令牌资产未定义的变量');
  });

  it('主题覆写清单是契约：manifest 必须与 theme.css 实际内容逐项一致', () => {
    const css = read(THEME_CSS);
    const manifest = JSON.parse(read(THEME_MANIFEST)) as {
      tokenOverrides?: { light?: string[]; dark?: string[] };
    };
    const names = (block: string): string[] => [...new Set(block.match(/--kw-[a-z0-9-]+(?=\s*:)/g) ?? [])].sort();
    assert.ok(manifest.tokenOverrides, '主题 manifest 缺 tokenOverrides 清单');
    assert.deepEqual(manifest.tokenOverrides.light ?? [], names(selectorBlock(css, "[data-theme='cockpit']")));
    assert.deepEqual(manifest.tokenOverrides.dark ?? [], names(selectorBlock(css, "[data-theme='cockpit-dark']")));
  });

  it('装配顺序固定：令牌先、主题后，主题赢是设计意图而不是加载巧合', () => {
    const assets = read('platform/app/assets.ts');
    const themeAt = assets.indexOf('/assets/theme.css');
    assert.ok(themeAt >= 0, 'assets.ts 未注册 theme.css');
    for (const earlier of ['/assets/tokens.css', '/assets/base.css', '/assets/texture.css', '/assets/shell-geometry.css']) {
      const at = assets.indexOf(earlier);
      assert.ok(at >= 0 && themeAt > at, `${earlier} 必须在 theme.css 之前装配`);
    }
  });

  it('主题选择器里不得改写原始层：颜色归属只在语义层发生', () => {
    const offenders: string[] = [];
    for (const file of [THEME_CSS, ...TOKEN_FILES]) {
      const lines = read(file).split('\n');
      const stack: string[] = [];
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.endsWith('{')) {
          stack.push(trimmed.slice(0, -1).trim());
          continue;
        }
        if (trimmed.startsWith('}')) {
          stack.pop();
          continue;
        }
        const themed = stack.some((sel) => sel.includes('data-theme'));
        if (themed && /^\s*--kw-p-/.test(line)) offenders.push(`${path.basename(file)}: ${trimmed}`);
      }
    }
    assert.deepEqual(offenders, [], '主题块里出现原始层变量');
  });

  it('顶层 :root 里同一变量不得重复定义（后写的会静默压掉前面的）', () => {
    const lines = read(TOKEN_FILES[0]).split('\n');
    const stack: string[] = [];
    const seen = new Map<string, number>();
    const duplicates: string[] = [];
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      if (trimmed.endsWith('{')) {
        stack.push(trimmed.slice(0, -1).trim());
        return;
      }
      if (trimmed.startsWith('}')) {
        stack.pop();
        return;
      }
      if (stack.length !== 1 || stack[0] !== ':root') return;
      const name = line.match(/^\s*(--kw-[a-z0-9-]+)\s*:/)?.[1];
      if (!name) return;
      if (seen.has(name)) duplicates.push(`${name}（第 ${seen.get(name)! + 1} 行与第 ${index + 1} 行）`);
      else seen.set(name, index);
    });
    assert.deepEqual(duplicates, [], '顶层 :root 出现重复定义');
  });
});
