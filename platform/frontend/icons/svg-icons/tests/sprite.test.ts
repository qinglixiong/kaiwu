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
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectUsedIcons, spriteMarkup, svgToSymbol } from '../src/sprite.ts';
import { loadSprite } from '../src/sprite-node.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SVG_DIR = path.resolve(HERE, '../appearance/svg');

const RAW = '<!-- @license lucide-static v1.96.0 - ISC --><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>';

describe('sprite 纯函数', () => {
  it('svg 转 symbol：剥掉注释与外层 svg，保留图形', () => {
    const symbol = svgToSymbol('arrow-right', RAW);
    assert.match(symbol, /^<symbol id="icon-arrow-right" viewBox="0 0 24 24">/);
    assert.match(symbol, /M5 12h14/);
    assert.ok(!symbol.includes('<svg'), '不应保留外层 svg');
    assert.ok(!symbol.includes('@license'), '不应保留许可注释');
  });

  it('非法图标名拒绝', () => {
    assert.throws(() => svgToSymbol('../evil', RAW), /非法图标名/);
  });

  it('非 svg 输入产出空串而不是坏 symbol', () => {
    assert.equal(svgToSymbol('broken', 'not svg at all'), '');
  });

  it('空列表不产出空 svg 容器', () => {
    assert.equal(spriteMarkup([]), '');
    assert.equal(spriteMarkup(['']), '');
  });

  it('从页面 HTML 按需收集用到的图标名', () => {
    const html = '<svg><use href="#icon-chevron-down"></use></svg><svg><use href="#icon-x"></use></svg><span>#icon-check</span>';
    assert.deepEqual(collectUsedIcons(html), ['check', 'chevron-down', 'x']);
  });
});

describe('Node 侧 sprite 装载', () => {
  it('按名字读出真实 svg 并生成可用 sprite', () => {
    const sprite = loadSprite(SVG_DIR, ['chevron-down', 'x']);
    assert.match(sprite, /<symbol id="icon-chevron-down"/);
    assert.match(sprite, /<symbol id="icon-x"/);
    assert.match(sprite, /data-kaiwu-sprite/);
  });

  it('缺图标直接报错，不静默产出空白', () => {
    assert.throws(() => loadSprite(SVG_DIR, ['no-such-icon-xyz']), /图标文件缺失/);
  });
});
