import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COCKPIT_TOKEN_FILES, TOKEN_LAYERS, TOKEN_PREFIX, isTokenVariable, tokenCssFiles } from '../src/index.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');

describe('cockpit-tokens 契约', () => {
  it('令牌文件齐全且按固定顺序加载', () => {
    assert.deepEqual(tokenCssFiles(), [...COCKPIT_TOKEN_FILES]);
    for (const file of tokenCssFiles()) {
      assert.ok(fs.existsSync(path.resolve(PKG, file)), `缺文件 ${file}`);
    }
  });

  it('三层声明固定，前缀唯一', () => {
    assert.deepEqual([...TOKEN_LAYERS], ['primitives', 'semantic', 'components']);
    assert.equal(TOKEN_PREFIX, '--kw');
    assert.equal(isTokenVariable('--kw-s-color-brand-fill'), true);
    assert.equal(isTokenVariable('--color-brand-bg'), false);
  });

  it('tokens.css 只出现 --kw- 前缀变量，且三个层都有内容', () => {
    const css = fs.readFileSync(path.resolve(PKG, 'appearance/tokens.css'), 'utf8');
    assert.ok(!/--hs-/.test(css), '不得残留 --hs- 前缀');
    assert.ok(!/--ds-/.test(css), '不得残留 --ds- 前缀');
    assert.ok(/--kw-p-space-1:/.test(css), '缺 primitives 层');
    assert.ok(/--kw-s-color-brand-fill:/.test(css), '缺 semantic 层');
    assert.ok(/--kw-c-|--kw-button-/.test(css) || css.includes('components'), '缺 components 层说明');
  });

  it('主题选择器使用 cockpit 命名', () => {
    const tokensCss = fs.readFileSync(path.resolve(PKG, 'appearance/tokens.css'), 'utf8');
    assert.ok(tokensCss.includes("data-theme='cockpit-dark'") || tokensCss.includes('data-theme=cockpit-dark'));
    assert.ok(!tokensCss.includes('qoder'));
  });

  it('基础层不含业务样式（无组件类名）', () => {
    const base = fs.readFileSync(path.resolve(PKG, 'appearance/base.css'), 'utf8');
    assert.ok(!/\.button\b/.test(base));
    assert.ok(!/\.toast\b/.test(base));
  });

  it('暗色块必须覆盖全部颜色语义变量（否则暗色下会漏出浅色值）', () => {
    const css = fs.readFileSync(path.resolve(PKG, 'appearance/tokens.css'), 'utf8');
    const blockOf = (selector: string): string => {
      const m = css.match(new RegExp(selector.replace(/[[\]'=]/g, '\\$&') + '\\s*\\{([\\s\\S]*?)\\n\\}'));
      return m?.[1] ?? '';
    };
    const light = blockOf(':root');
    const dark = blockOf("[data-theme='cockpit-dark']");
    assert.ok(light.length > 0 && dark.length > 0, '缺明/暗变量块');
    // 只校验"浅色给的是字面色值"的变量：由 var() 组合出的变量（如焦点环）随底层变量自动翻转
    const literal = new Map([...light.matchAll(/(--kw-s-color-[a-z0-9-]+)\s*:\s*([^;]+);/g)].flatMap((m) => (m[1] && m[2] ? [[m[1], m[2].trim()] as [string, string]] : [])));
    const darkNames = new Set([...dark.matchAll(/(--kw-s-color-[a-z0-9-]+)\s*:/g)].flatMap((m) => (m[1] ? [m[1]] : [])));
    const missing = [...literal].filter(([name, value]) => !value.includes('var(') && !darkNames.has(name)).map(([name]) => name);
    assert.deepEqual(missing.sort(), [], '暗色块缺少颜色语义变量覆盖');
  });

  it('样式不得使用 @import（装配按序 <link>，@import 会串行阻塞且内联时断链）', () => {
    for (const rel of COCKPIT_TOKEN_FILES) {
      const text = fs.readFileSync(path.resolve(PKG, rel), 'utf8');
      assert.equal(/@import/.test(text), false, `${rel} 含 @import`);
    }
  });
});
