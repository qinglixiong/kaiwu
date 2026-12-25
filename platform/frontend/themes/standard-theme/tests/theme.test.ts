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
import { selectModeFiles, mergeModeTokens } from '../src/theme.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, '../data');
const theme = JSON.parse(fs.readFileSync(path.join(DATA, 'theme.json'), 'utf8'));
const load = (file: string) => JSON.parse(fs.readFileSync(path.isAbsolute(file) ? file : path.join(DATA, file), 'utf8'));

describe('standard-theme 契约测试', () => {
  it('light/dark 双模式文件清单来自 theme.json', () => {
    assert.deepEqual(selectModeFiles(theme, 'light'), ['palette.json', 'light/color.json', 'light/typography.json', 'light/shape.json', 'light/size.json']);
    assert.deepEqual(selectModeFiles(theme, 'dark'), ['palette.json', 'dark/color.json']);
    assert.throws(() => selectModeFiles(theme, 'sepia'), /未知主题模式/);
  });
  it('合并求值得到完整语义令牌分组', () => {
    const light = mergeModeTokens(theme, 'light', load);
    assert.ok(light.color);
    assert.ok(light.text);
    assert.ok(light.size);
    assert.ok(light.radius);
    const dark = mergeModeTokens(theme, 'dark', load);
    assert.ok(dark.color);
    assert.notDeepEqual(dark.color, light.color);
  });
});
