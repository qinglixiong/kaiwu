/** 项目级单测：契约、目录树元数据边界、文档正文与 Markdown 渲染（不依赖平台宿主）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.ts';
import type { SliceId } from '../contracts/types.d.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8')) as {
  SLICES: SliceId[];
  SLICE_TITLES: Record<SliceId, string>;
  PAGE_TITLE: string;
  DIRECTORY_METADATA_ONLY: boolean;
};
const errorCodes = JSON.parse(await readFile(join(root, 'contracts/error-codes.json'), 'utf8')) as Record<string, string>;
const typesDecl = await readFile(join(root, 'contracts/types.d.ts'), 'utf8');

async function importDist<T>(specifier: string): Promise<T> {
  return (await import(specifier)) as T;
}

const { DOCUMENTS, DIRECTORY } = await importDist<typeof import('../backend/seed-data.ts')>('../backend/dist/seed-data.mjs');
const vm = await importDist<typeof import('../frontend/view-model.ts')>('../frontend/dist/view-model.mjs');
const render = await importDist<typeof import('../frontend/render.ts')>('../frontend/dist/render.mjs');

test('contracts 仅含声明且彼此一致', () => {
  for (const code of Object.values(errorCodes)) assert.ok(typesDecl.includes(`'${code}'`), `ErrorCode 缺少 ${code}`);
  for (const name of ['ErrorCode', 'SliceId', 'DirectoryNode', 'DocumentEntry', 'ApiOk', 'ApiErrorBody', 'HealthData']) {
    assert.ok(typesDecl.includes(name), `types.d.ts 缺少 ${name}`);
  }
  assert.deepEqual(constants.SLICES, ['delivery', 'contracts', 'design', 'workbench', 'docs', 'directory']);
  assert.equal(constants.DIRECTORY_METADATA_ONLY, true);
  for (const slice of constants.SLICES) assert.ok(typesDecl.includes(`'${slice}'`));
});

test('内容所有权：目录树仅元数据、文档树拥有正文', () => {
  assert.equal(constants.DIRECTORY_METADATA_ONLY, true);
  assert.ok(DIRECTORY.length > 0);
  const nodes = vm.flattenNodes(DIRECTORY);
  assert.ok(nodes.length > 0);
  for (const node of nodes) {
    assert.equal('body' in node, false, `目录树节点不得内嵌正文：${node.path}`);
    assert.ok(Number.isFinite(node.files) && Number.isFinite(node.lines));
  }
  assert.ok(DOCUMENTS.length >= 6);
  for (const doc of DOCUMENTS) {
    assert.ok(doc.body.length > 0, `文档缺少正文：${doc.id}`);
    assert.ok(!doc.body.includes('shell.' + 'config') && !doc.body.includes('platform.' + 'lock.json'));
  }
  assert.ok(DOCUMENTS.some((d) => d.id.includes('目标态与全链条迁移规划')));
});

test('前端纯函数：视图模型、Markdown 渲染与 HTML 转义', () => {
  const model = vm.createViewModel({
    slice: 'docs',
    slices: constants.SLICES.map((id) => ({ id, title: constants.SLICE_TITLES[id], metadataOnly: id === 'directory' })),
    directory: DIRECTORY,
    docs: DOCUMENTS.map((d) => ({ id: d.id, label: d.label, group: d.group, path: d.path, length: d.body.length })),
    activeDoc: DOCUMENTS[0] ?? null, notes: {}, banner: null, error: null,
  });
  assert.equal(model.title, constants.PAGE_TITLE);
  assert.ok(vm.selectDoc(DOCUMENTS, 'missing')?.id === DOCUMENTS[0]?.id);
  const html = render.renderPage(model);
  assert.ok(html.includes('文档树'));
  assert.ok(html.includes('仅元数据'));
  assert.equal(html, render.renderPage(model));
  const md = render.renderMarkdown('# 标题\n\n<script>alert(1)</script>\n\n```js\nconst a = 1;\n```');
  assert.ok(md.includes('<h1>标题</h1>'));
  assert.ok(md.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!md.includes('<script>alert(1)</script>'));
  assert.ok(md.includes('<pre><code>const a = 1;</code></pre>'));
});
