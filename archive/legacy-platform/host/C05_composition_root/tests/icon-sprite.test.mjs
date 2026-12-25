// 图标雪碧图回归：宿主 <symbol> 必须携带 Lucide 线性描边语义，避免 <use> 继承默认黑色填充变成黑块。
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIconSprite } from '../src/app/server-http.mjs';

const platformDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('宿主雪碧图所有 symbol 均以 fill=none / stroke=currentColor 的 g 包裹', () => {
  const sprite = buildIconSprite(platformDir);
  const symbols = [...sprite.matchAll(/<symbol id="icon-([^"]+)"[^>]*>([\s\S]*?)<\/symbol>/g)];
  assert.ok(symbols.length >= 80, '应包含完整图标库');
  for (const [, id, inner] of symbols) {
    assert.match(inner, /^<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">/, `icon-${id} 缺少统一线性描边包裹`);
  }
  const columns = symbols.find(([, id]) => id === 'columns');
  assert.ok(columns, '显示列使用的 columns 图标必须存在');
  assert.match(columns[2], /<rect[^>]*>/, 'columns 图形内容不得为空');
});
