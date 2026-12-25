import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compileSources, rewriteSpecifiers } from '../src/build.ts';

describe('ts-node 构建预设契约测试', () => {
  it('剥离 TypeScript 类型并重写相对 .ts 导入为 .mjs', () => {
    const out = compileSources([
      { relPath: 'src/a.ts', content: 'export const a: number = 21;\n' },
      { relPath: 'src/b.ts', content: "import { a } from './a.ts';\nexport function add(n: number): number { return a + n; }\n" },
    ]);
    assert.deepEqual(out.map((f) => f.relPath), ['src/a.mjs', 'src/b.mjs']);
    assert.equal(out[0]?.code.includes(': number'), false);
    assert.ok(out[1]?.code.includes("from './a.mjs'"));
    assert.equal(rewriteSpecifiers("import './x.ts';"), "import './x.mjs';");
  });
  it('拒绝编译 .d.ts 声明文件', () => {
    assert.throws(() => compileSources([{ relPath: 'types.d.ts', content: 'export type A = number;' }]), /仅编译 .ts 源文件/);
  });
});
