import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COCKPIT_THEME_MODES, isCockpitThemeMode, themeAttributeFor } from '../src/index.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');

describe('cockpit-theme 契约', () => {
  it('两种模式都声明，属性值即模式名', () => {
    assert.deepEqual([...COCKPIT_THEME_MODES], ['cockpit', 'cockpit-dark']);
    for (const mode of COCKPIT_THEME_MODES) {
      assert.equal(themeAttributeFor(mode), mode);
      assert.equal(isCockpitThemeMode(mode), true);
    }
    assert.equal(isCockpitThemeMode('standard'), false);
  });

  it('theme.css 用 cockpit 选择器且只覆写 --kw- 变量', () => {
    const css = fs.readFileSync(path.resolve(PKG, 'appearance/theme.css'), 'utf8');
    assert.ok(css.includes("data-theme='cockpit'"));
    assert.ok(css.includes("data-theme='cockpit-dark'"));
    assert.ok(!css.includes('qoder'));
    assert.ok(!/--hs-/.test(css));
    const declared = [...css.matchAll(/^\s*(--[a-z0-9-]+):/gm)].flatMap((m) => (m[1] ? [m[1]] : []));
    assert.ok(declared.length > 20, '主题应声明足量语义变量');
    for (const name of declared) assert.ok(name.startsWith('--kw-'), `主题不得声明非 --kw- 变量：${name}`);
  });

  it('主题不覆盖几何（不声明 radius / size-control / icon）', () => {
    const css = fs.readFileSync(path.resolve(PKG, 'appearance/theme.css'), 'utf8');
    assert.ok(!/--kw-s-radius-/.test(css), '圆角属于几何，主题不得覆盖');
    assert.ok(!/--kw-s-size-control-/.test(css), '控件高属于几何，主题不得覆盖');
  });

  it('不得出现自引用变量（--x: var(--x) 会让变量失效为空）', () => {
    const css = fs.readFileSync(path.resolve(PKG, 'appearance/theme.css'), 'utf8');
    const selfRef = [...css.matchAll(/(--[a-z0-9-]+)\s*:\s*var\(\1\)/g)].flatMap((m) => (m[1] ? [m[1]] : []));
    assert.deepEqual(selfRef, [], '存在自引用变量');
  });
});
