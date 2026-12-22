// I03 组件展台内容模型测试（S63）：画廊优先、真实交互舞台、精选示例+可复制代码、治理信息折叠
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderWorkbenchProjection, stateToProps } from '../../../delivery/I01_build/generators/component-workbench/render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../..');

async function projection() {
  return renderWorkbenchProjection({ skeleton });
}

test('组件画廊：真实组件小样 + 可搜索索引，不铺参数统计数字', async () => {
  const p = await projection();
  const html = p.catalogHtml;
  assert.ok(html.includes('data-wb-search'), '总览页应有组件搜索框');
  assert.ok(html.includes('data-wb-gallery'), '总览页应有画廊容器');
  const cards = html.match(/class="wb-card"/g) || [];
  assert.equal(cards.length, p.components.length, '画廊卡片应覆盖全部已文档化组件');
  assert.equal((html.match(/class="wb-card__preview"/g) || []).length, p.components.length, '每张卡片应有真实组件小样舞台');
  assert.ok(!/变体 \d+ · 色调 \d+/.test(html), '画廊不应展示参数统计数字');
  assert.ok(html.includes('data-search='), '卡片应带搜索索引字段');
  assert.ok(!/(class="wb-side"|data-wb-nav|class="wb-nav)/.test(html), '内容区不得出现第二套侧栏导航');
});

test('组件详情：单一交互舞台，控件轴真实有效，CSS 伪类态不造假下拉', async () => {
  const p = await projection();
  const btn = p.components.find((c) => c.key === 'button/default').html;
  assert.equal((btn.match(/<div class="wb-playground" data-wb-playground>/g) || []).length, 1, '详情页应只有一个交互体验舞台');
  const controls = [...btn.matchAll(/data-wb-control="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(controls, ['variant', 'tone', 'size', 'state']);
  assert.ok(btn.includes('<option value="disabled">禁用</option>'));
  assert.ok(btn.includes('<option value="loading">加载中</option>'));
  assert.ok(!btn.includes('悬停（CSS）') && !btn.includes('焦点可见（CSS）'), 'CSS 伪类态不得作为假下拉');
  assert.ok(btn.includes('data-wb-codes') && btn.includes('data-wb-live-code'), '舞台状态变化应联动代码');
  assert.ok(btn.includes('data-wb-copy'), '交互舞台与示例应有复制按钮');
});

test('组件详情：精选示例限量、带代码与复制，治理信息默认折叠', async () => {
  const p = await projection();
  const btn = p.components.find((c) => c.key === 'button/default').html;
  const examples = btn.match(/class="wb-example"/g) || [];
  assert.ok(examples.length >= 3 && examples.length <= 6, `精选示例应为 3~6 个，实际 ${examples.length}`);
  assert.ok(btn.includes('<details class="wb-governance"'), '能力矩阵/令牌/版本来源应折叠在治理信息里');
  assert.ok(!btn.includes('<h2>能力矩阵</h2>'), '能力矩阵不应占据主内容章节');
  assert.ok(!btn.includes('全量能力预览'), '不应再出现全量铺卡提示');
  assert.ok(btn.includes('基础用法'), '示例标题应是可读中文场景名');
  assert.ok(btn.includes('复制代码'), '代码块应有复制按钮');
  const table = p.components.find((c) => c.key === 'table/default').html;
  const tableExamples = table.match(/class="wb-example"/g) || [];
  assert.ok(tableExamples.length >= 5 && tableExamples.length <= 8, `表格精选示例应为 5~8 个，实际 ${tableExamples.length}`);
});

test('舞台状态映射：选中表格行等真实状态可渲染且不含伪类关键词', () => {
  assert.deepEqual(stateToProps('button', 'loading'), { loading: true });
  assert.deepEqual(stateToProps('button', 'disabled'), { disabled: true });
  assert.deepEqual(stateToProps('field', 'invalid'), { error: '校验失败：请检查填写内容' });
  const tableSel = stateToProps('table', 'selected', { rows: [{ id: 'ORD-001' }] });
  assert.equal(tableSel.selectable, true);
  assert.deepEqual(tableSel.rowSelection.selectedKeys, ['ORD-001']);
  assert.ok(!JSON.stringify([stateToProps('button', 'hover'), stateToProps('button', 'active'), stateToProps('button', 'focus-visible')]).includes('CSS'));
});
