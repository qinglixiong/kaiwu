import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHELL_SLOT_IDS } from '../../../../public/contracts/shell-slots/src/index.ts';

/** 资产预览说明：Console 以 stories 契约参与统一应用资产体验中心，不再维护静态示例 HTML。 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET = path.resolve(HERE, '..');
const FRONTEND = path.resolve(ASSET, '../..');
const STORIES = path.join(ASSET, 'stories/console-shell.json');

describe('Console 资产预览故事', () => {
  it('manifest.preview 指向存在且归属于 console 的 kaiwu.asset-preview/1 描述', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ASSET, 'manifest.json'), 'utf8')) as { version: string; preview?: { stories?: string } };
    assert.equal(manifest.preview?.stories, 'stories/console-shell.json');
    const catalog = JSON.parse(fs.readFileSync(STORIES, 'utf8')) as { schema: string; asset: string; version: string; kind: string; category: string; ends: Record<string, { label: string; width: number; height: number }>; stories: Array<{ id: string; title: string; ends?: string[]; defaultEnd?: string; themes?: string[]; defaultTheme?: string }> };
    assert.equal(catalog.schema, 'kaiwu.asset-preview/1');
    assert.equal(catalog.asset, 'console');
    assert.equal(catalog.version, manifest.version);
    assert.equal(catalog.kind, 'layout');
    assert.equal(catalog.category, 'app-shell');
    assert.deepEqual(Object.keys(catalog.ends), ['desktop', 'tablet', 'mobile']);
    assert.ok(catalog.stories.length >= 2);
  });

  it('多端维度：catalog.ends 声明桌面/平板/手机，故事收窄合法，支持 light/dark 且 id 唯一', () => {
    const catalog = JSON.parse(fs.readFileSync(STORIES, 'utf8')) as { ends: Record<string, { width: number; height: number }>; stories: Array<{ id: string; ends?: string[]; defaultEnd?: string; themes?: string[]; defaultTheme?: string }> };
    const endKeys = Object.keys(catalog.ends);
    const ids = catalog.stories.map((story) => story.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(catalog.ends.desktop!.width >= 1200, '需要桌面端视口');
    assert.ok(catalog.ends.mobile!.width <= 480, '需要手机端视口');
    for (const story of catalog.stories) {
      assert.deepEqual(story.themes, ['light', 'dark']);
      assert.equal(story.defaultTheme, 'light');
      const storyEnds = story.ends ?? endKeys;
      assert.ok(storyEnds.length > 0);
      for (const end of storyEnds) assert.ok(endKeys.includes(end), `故事 ${story.id} 引用了未声明的端 ${end}`);
      if (story.defaultEnd) assert.ok(storyEnds.includes(story.defaultEnd), `故事 ${story.id} 的默认端必须属于支持端`);
    }
    assert.ok(catalog.stories.some((story) => (story.ends ?? endKeys).includes('desktop')), '需要覆盖桌面端');
    assert.ok(catalog.stories.some((story) => (story.ends ?? endKeys).includes('mobile')), '需要覆盖手机端');
  });

  it('故事通过 props.slots 声明覆盖的固定语义槽位，供资产中心槽位树归类', () => {
    const catalog = JSON.parse(fs.readFileSync(STORIES, 'utf8')) as { stories: Array<{ id: string; props?: { slots?: unknown } }> };
    const known = new Set<string>(SHELL_SLOT_IDS);
    for (const story of catalog.stories) {
      const slots = story.props?.slots;
      assert.ok(Array.isArray(slots) && slots.length > 0, `故事 ${story.id} 必须声明 props.slots`);
      assert.equal(new Set(slots).size, slots.length, `故事 ${story.id} 的 props.slots 不得重复`);
      for (const slot of slots) assert.ok(typeof slot === 'string' && known.has(slot), `故事 ${story.id} 引用了未知槽位 ${String(slot)}`);
      assert.ok(slots.includes('primary-nav'), `故事 ${story.id} 应覆盖 primary-nav`);
    }
  });

  it('不再保留静态示例页作为预览入口', () => {
    assert.equal(fs.existsSync(path.join(ASSET, 'examples/cockpit-shell.html')), false);
    assert.equal(fs.existsSync(path.join(ASSET, 'preview/index.html')), false);
    const referencedStyles = ['tokens/cockpit-tokens/appearance/tokens.css', 'themes/cockpit-theme/appearance/theme.css', 'layouts/console/appearance/shell.css'];
    for (const rel of referencedStyles) assert.ok(fs.existsSync(path.resolve(FRONTEND, rel)), `资产栈缺少 ${rel}`);
  });
});
