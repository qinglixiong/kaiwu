import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET = path.resolve(HERE, '..');
const component = path.basename(ASSET);

describe(component + ' 外观皮肤契约', () => {
  it('存在独立 look.css / appearance.json，且只引用驾驶舱令牌与组件绑定变量', () => {
    const css = fs.readFileSync(path.join(ASSET, 'appearance/look.css'), 'utf8');
    const appearance = JSON.parse(fs.readFileSync(path.join(ASSET, 'appearance/appearance.json'), 'utf8')) as { component: string; anatomy: string[]; tokens: string[] };
    assert.equal(appearance.component, component);
    assert.ok(appearance.anatomy.length >= 3);
    assert.ok(css.includes('.' + component));
    for (const match of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
      const name = match[1] ?? '';
      assert.ok(name.startsWith('--kw-') || name.startsWith('--' + component), `非法令牌引用：${name}`);
    }
  });
});
