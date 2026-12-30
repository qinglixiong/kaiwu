import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET = path.resolve(HERE, '..');

describe('template-list 外观皮肤契约', () => {
  it('存在独立 look.css / appearance.json，只引用驾驶舱令牌与模板绑定变量', () => {
    const css = fs.readFileSync(path.join(ASSET, 'appearance/look.css'), 'utf8');
    const appearance = JSON.parse(fs.readFileSync(path.join(ASSET, 'appearance/appearance.json'), 'utf8')) as { component: string; anatomy: string[]; tokens: string[] };
    assert.equal(appearance.component, 'template-list');
    assert.ok(appearance.anatomy.length >= 4);
    assert.ok(css.includes('.template-list'));
    assert.ok(css.includes('@media (max-width: 768px)'), '必须声明手机端折叠规则');
    assert.ok(css.includes('.template-list[data-state="batch"] .template-list__footer'), '批量选中态底部条应贴底固定');
    for (const match of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
      const name = match[1] ?? '';
      assert.ok(name.startsWith('--kw-') || name.startsWith('--tpl-'), `非法令牌引用：${name}`);
    }
  });

  it('manifest 声明页面模板口径：标准区域、必备状态与多端折叠', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ASSET, 'manifest.json'), 'utf8')) as {
      pageTemplate?: { regions: Array<{ id: string }>; states: string[]; responsive: Array<{ end: string }> };
    };
    const meta = manifest.pageTemplate;
    assert.ok(meta, '缺少 pageTemplate 声明');
    assert.deepEqual(meta.regions.map((region) => region.id), ['page-header', 'toolbar', 'collection', 'footer']);
    for (const state of ['normal', 'loading', 'empty', 'no-results', 'error', 'batch', 'row-actions']) {
      assert.ok(meta.states.includes(state), '缺少必备状态：' + state);
    }
    assert.deepEqual(meta.responsive.map((item) => item.end), ['desktop', 'tablet', 'mobile']);
  });
});
