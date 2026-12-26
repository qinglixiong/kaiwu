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
import { flattenDTCG, resolveReferences, toCssVariables } from '../src/resolve.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, '../data');

describe('design-tokens 契约测试', () => {
  it('L1 基础刻度与 L2 语义角色均为真实 DTCG 数据', () => {
    const primitives = flattenDTCG(JSON.parse(fs.readFileSync(path.join(DATA, 'primitives.json'), 'utf8')));
    const semantic = flattenDTCG(JSON.parse(fs.readFileSync(path.join(DATA, 'semantic/color.json'), 'utf8')));
    assert.ok(Object.keys(primitives).length > 50);
    assert.equal(primitives['color.neutral.0'], '#ffffff');
    assert.ok(Object.keys(semantic).length > 10);
    assert.equal(semantic['color.text.primary'], '{color.neutral.900}');
  });
  it('语义引用全部可解析且无悬挂引用', () => {
    const flat = {};
    for (const f of fs.readdirSync(path.join(DATA, 'semantic'))) {
      Object.assign(flat, flattenDTCG(JSON.parse(fs.readFileSync(path.join(DATA, 'semantic', f), 'utf8'))));
    }
    Object.assign(flat, flattenDTCG(JSON.parse(fs.readFileSync(path.join(DATA, 'primitives.json'), 'utf8'))));
    const { resolved, unresolved } = resolveReferences(flat);
    assert.deepEqual(unresolved, []);
    assert.match(resolved['color.text.primary'] ?? '', /^#[0-9a-f]{6}$/);
    assert.ok(toCssVariables(resolved).includes('--color-text-primary:'));
  });
  it('悬挂引用显式报错列表，不静默产生 undefined', () => {
    const r = resolveReferences({ 'color.bad': '{color.missing.900}' });
    assert.deepEqual(r.unresolved, ['color.bad -> color.missing.900']);
    assert.equal(r.resolved['color.bad'], undefined);
  });
});
