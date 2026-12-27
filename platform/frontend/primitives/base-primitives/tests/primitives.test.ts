import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRIMITIVE_FILES, primitiveCssFiles } from '../src/index.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');

describe('base-primitives 契约', () => {
  it('三类原语文件齐全', () => {
    assert.deepEqual(primitiveCssFiles(), [...PRIMITIVE_FILES]);
    for (const file of primitiveCssFiles()) {
      assert.ok(fs.existsSync(path.resolve(PKG, file)), `缺 ${file}`);
    }
    assert.ok(fs.existsSync(path.resolve(PKG, 'appearance/contract.json')));
  });

  it('只消费 --kw- 令牌，无旧前缀残留', () => {
    for (const file of primitiveCssFiles()) {
      const css = fs.readFileSync(path.resolve(PKG, file), 'utf8');
      assert.ok(!/--hs-/.test(css), `${file} 残留 --hs-`);
      assert.ok(!/--color-/.test(css), `${file} 残留旧语义变量 --color-`);
    }
  });
});
