/** 组件外观皮肤契约：断言口径只写一份，每个组件只声明自己的资产目录。 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

export function describeSkinContract(assetDir: string): void {
  const component = path.basename(assetDir);
  describe(component + ' 外观皮肤契约', () => {
    it('存在独立 look.css / appearance.json，且只引用驾驶舱令牌与组件绑定变量', () => {
      const css = fs.readFileSync(path.join(assetDir, 'appearance/look.css'), 'utf8');
      const appearance = JSON.parse(fs.readFileSync(path.join(assetDir, 'appearance/appearance.json'), 'utf8')) as { component: string; anatomy: string[]; tokens: string[] };
      assert.equal(appearance.component, component);
      assert.ok(appearance.anatomy.length >= 3);
      assert.ok(css.includes('.' + component));
      for (const match of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
        const name = match[1] ?? '';
        assert.ok(name.startsWith('--kw-') || name.startsWith('--' + component), `非法令牌引用：${name}`);
      }
    });
  });
}
