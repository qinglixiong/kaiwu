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
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findIcon, iconsByCategory, iconUseVNode, resolveIconName } from '../src/icons.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(fs.readFileSync(path.resolve(HERE, '../data/index.json'), 'utf8'));

describe('svg-icons 契约测试', () => {
  it('图标清单为真实语义命名且核心 svg 随包', () => {
    assert.equal(catalog.grid, 24);
    assert.equal(catalog.stroke, 1.75);
    assert.equal(catalog.color, 'currentColor');
    assert.ok(catalog.icons.length > 2000, '全量 lucide 应超过 2000 个');
    assert.ok(findIcon(catalog, 'check'));
    assert.equal(findIcon(catalog, 'not-exist'), null);
    assert.ok(iconsByCategory(catalog, 'action').length > 5);
    assert.ok(fs.existsSync(path.resolve(HERE, '../appearance/svg/check.svg')));
  });
  it('语义别名解析到真实图标', () => {
    assert.equal(resolveIconName(catalog, 'close'), 'x');
    assert.equal(resolveIconName(catalog, 'error'), 'circle-alert');
    assert.equal(findIcon(catalog, 'close')?.name, 'x');
    assert.throws(() => resolveIconName(catalog, 'no-such-icon-xyz'), /未收录/);
  });
  it('图标节点只引用本地 sprite，拒绝非法名称', () => {
    const v = iconUseVNode('chevron-down');
    assert.equal(v.children?.[0]?.props?.href, '#icon-chevron-down');
    assert.equal(v.props?.['aria-hidden'], 'true');
    assert.throws(() => iconUseVNode('../evil'), /非法图标名/);
  });
});
