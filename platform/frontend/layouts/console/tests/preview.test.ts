import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** 资产预览说明：Console 以 stories 契约参与统一应用资产体验中心，不再维护静态示例 HTML。 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET = path.resolve(HERE, '..');
const FRONTEND = path.resolve(ASSET, '../..');
const STORIES = path.join(ASSET, 'stories/console-shell.json');

describe('Console 资产预览故事', () => {
  it('manifest.preview 指向存在且归属于 console 的 kaiwu.asset-preview/1 描述', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ASSET, 'manifest.json'), 'utf8')) as { version: string; preview?: { stories?: string } };
    assert.equal(manifest.preview?.stories, 'stories/console-shell.json');
    const catalog = JSON.parse(fs.readFileSync(STORIES, 'utf8')) as { schema: string; asset: string; version: string; kind: string; stories: Array<{ id: string; viewport: { width: number; height: number } }> };
    assert.equal(catalog.schema, 'kaiwu.asset-preview/1');
    assert.equal(catalog.asset, 'console');
    assert.equal(catalog.version, manifest.version);
    assert.equal(catalog.kind, 'layout');
    assert.ok(catalog.stories.length >= 2);
  });

  it('故事覆盖桌面与窄屏视口，支持 light/dark，且 id 唯一', () => {
    const catalog = JSON.parse(fs.readFileSync(STORIES, 'utf8')) as { stories: Array<{ id: string; viewport: { width: number; height: number }; themes?: string[]; defaultTheme?: string }> };
    const ids = catalog.stories.map((story) => story.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(catalog.stories.some((story) => story.viewport.width >= 1200), '需要桌面视口故事');
    assert.ok(catalog.stories.some((story) => story.viewport.width <= 480), '需要窄屏故事');
    for (const story of catalog.stories) {
      assert.deepEqual(story.themes, ['light', 'dark']);
      assert.equal(story.defaultTheme, 'light');
    }
  });

  it('不再保留静态示例页作为预览入口', () => {
    assert.equal(fs.existsSync(path.join(ASSET, 'examples/cockpit-shell.html')), false);
    assert.equal(fs.existsSync(path.join(ASSET, 'preview/index.html')), false);
    const referencedStyles = ['tokens/cockpit-tokens/appearance/tokens.css', 'themes/cockpit-theme/appearance/theme.css', 'layouts/console/appearance/shell.css'];
    for (const rel of referencedStyles) assert.ok(fs.existsSync(path.resolve(FRONTEND, rel)), `资产栈缺少 ${rel}`);
  });
});
