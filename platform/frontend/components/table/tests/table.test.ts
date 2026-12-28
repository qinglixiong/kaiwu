import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Table, renderToHtml, h, escapeHtml, assertSafeUrl, SERIALIZE_PROTOCOL,
  normalizeColumns, applyTableQuery, toggleSort, sortRows, paginateRows,
  toggleRowSelection, toggleAllPageSelection, selectionSummary,
} from '../src/table.ts';
import type { TableColumn, TableProps } from '../src/table.ts';
/* A01 Table 竖切等价的冻结快照（采集自 A01View Table + 01-html-serialize-v1，eventHandlers: omit）。
   冻结后本资产可在项目内独立测试，不依赖平台源码路径。 */
const A01_TABLE_SNAPSHOT = '<div class="table-shell" data-variant="default" data-density="standard" data-mode="client" data-state="default"><div class="table__scroll" role="region" aria-label="价目表" tabindex="0"><table class="table" data-density="standard" data-variant="default" data-state="default"><caption class="table__caption">价目表</caption><colgroup><col class="table__select-col"><col data-col="name"><col data-col="amount"></colgroup><thead class="table__head"><tr><th scope="col" class="table__select-cell"><input type="checkbox" class="table__checkbox" data-select-all="page" aria-label="全选当前页" aria-checked="false"></th><th scope="col" class="table__head-cell is-align-start" data-col-key="name"><span class="table__head-inner"><button type="button" class="table__sort" data-sort-field="name" data-sort-dir="none" aria-label="商品，未排序" title="点击排序；Shift+点击追加多键排序"><span class="table__sort-label">商品</span><span class="table__sort-indicator" aria-hidden="true">↕</span></button><span class="table__resizer" role="separator" aria-orientation="vertical" aria-label="调整列宽：商品" aria-valuemin="48" aria-valuemax="1200" aria-valuenow="48" tabindex="0" data-resize-field="name"></span></span></th><th scope="col" class="table__head-cell is-align-end" data-col-key="amount" aria-sort="ascending"><span class="table__head-inner"><button type="button" class="table__sort" data-sort-field="amount" data-sort-dir="asc" aria-label="金额，升序" title="点击排序；Shift+点击追加多键排序"><span class="table__sort-label">金额</span><span class="table__sort-indicator" aria-hidden="true">▲</span></button><span class="table__resizer" role="separator" aria-orientation="vertical" aria-label="调整列宽：金额" aria-valuemin="48" aria-valuemax="1200" aria-valuenow="48" tabindex="0" data-resize-field="amount"></span></span></th></tr></thead><tbody class="table__body"><tr class="table__row" data-row-key="e"><td class="table__select-cell"><input type="checkbox" class="table__checkbox" data-row-select="e" aria-label="选择行 e"></td><td class="table__cell is-align-start" data-field="name"><span class="table__cell-text">西瓜</span></td><td class="table__cell is-align-end" data-field="amount"><span class="table__cell-text">3</span></td></tr><tr class="table__row" data-row-key="b"><td class="table__select-cell"><input type="checkbox" class="table__checkbox" data-row-select="b" aria-label="选择行 b"></td><td class="table__cell is-align-start" data-field="name"><span class="table__cell-text">香蕉</span></td><td class="table__cell is-align-end" data-field="amount"><span class="table__cell-text">5</span></td></tr></tbody></table></div><div class="table__pagination" role="navigation" aria-label="分页"><span class="table__pagination-summary" data-page-summary="">共 5 条 · 第 1 / 3 页</span><span class="table__pagination-controls"><button type="button" class="table__page-btn" data-page-action="prev" disabled>上一页</button><button type="button" class="table__page-btn" data-page-action="next">下一页</button></span></div></div>';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');
const COLUMNS: TableColumn[] = [
  { field: 'name', headerName: '商品' },
  { field: 'amount', headerName: '金额', cellType: 'number', sortable: true },
];
const ROWS = [
  { id: 'a', name: '苹果', amount: 12 },
  { id: 'b', name: '香蕉', amount: 5 },
  { id: 'c', name: '橘子', amount: 9 },
  { id: 'd', name: '葡萄', amount: 20 },
  { id: 'e', name: '西瓜', amount: 3 },
];

describe('table 能力资产 · 完整依赖闭包与行为', () => {
  it('与 A01 Table 声明式入口结构逐字节一致（来源竖切等价）', () => {
    const props: TableProps = { columns: COLUMNS, rows: ROWS, caption: '价目表', sorting: [{ field: 'amount', dir: 'asc' }], pagination: { pageIndex: 0, pageSize: 2 }, selectable: true };
    assert.equal(renderToHtml(Table(props), { eventHandlers: 'omit' }), A01_TABLE_SNAPSHOT);
  });

  it('结构：表头/排序/分页/无障碍属性与事件委托钩子', () => {
    const html = renderToHtml(Table({ columns: COLUMNS, rows: ROWS, caption: '价目表', sorting: [{ field: 'amount', dir: 'desc' }], pagination: { pageIndex: 0, pageSize: 2 }, selectable: true, rowSelection: { selectedKeys: ['a'] } }), { eventHandlers: 'omit' });
    assert.match(html, /<table class="table"[^>]*aria-label| aria-sort="descending"/);
    assert.match(html, /data-sort-field="amount"/);
    assert.match(html, /data-page-action="prev"/);
    assert.match(html, /data-page-action="next"/);
    assert.match(html, /data-row-select="[a-e]"/);
    assert.match(html, /data-select-all="page"/);
    assert.match(html, /aria-checked="mixed"/);
    assert.match(html, /scope="col"/);
    assert.match(html, /共 5 条 · 第 1 \/ 3 页/);
    assert.doesNotMatch(html, /\bon\w+=/);
  });

  it('排序：三态切换、多键稳定排序与空值恒排最后', () => {
    assert.deepEqual(toggleSort([], 'amount'), [{ field: 'amount', dir: 'asc' }]);
    assert.deepEqual(toggleSort([{ field: 'amount', dir: 'asc' }], 'amount'), [{ field: 'amount', dir: 'desc' }]);
    assert.deepEqual(toggleSort([{ field: 'amount', dir: 'desc' }], 'amount'), []);
    const sorted = sortRows([{ n: 2 }, { n: null }, { n: 1 }], [{ field: 'n', dir: 'asc' }], [{ field: 'n' }]);
    assert.deepEqual(sorted.map((r) => r.n), [1, 2, null]);
  });

  it('分页：pageIndex 从 0 起、越界收敛', () => {
    const page = paginateRows(ROWS, { pageIndex: 9, pageSize: 2 });
    assert.equal(page.pageIndex, 2);
    assert.equal(page.pageCount, 3);
    assert.equal(page.rows.length, 1);
    assert.equal(page.rows[0]?.id, 'e');
  });

  it('行选择：跨页保留、页内全选与 summary', () => {
    const one = toggleRowSelection({ selectedKeys: [] }, 'a');
    const two = toggleRowSelection(one, 'c');
    assert.deepEqual(two.selectedKeys, ['a', 'c']);
    const all = toggleAllPageSelection(two, ['b', 'd'], true);
    assert.deepEqual(all.selectedKeys, ['a', 'c', 'b', 'd']);
    assert.equal(selectionSummary(ROWS, 'id', all.selectedKeys).someSelected, true);
  });

  it('序列化安全：事件拒绝 / omit 接管 / 危险 URL / 属性名 / 原始文本边界', () => {
    assert.equal(SERIALIZE_PROTOCOL, '01-html-serialize-v1');
    assert.throws(() => renderToHtml(h('button', { onClick: () => {} }, '点')), /不支持事件属性/);
    assert.equal(renderToHtml(h('button', { onClick: () => {} }, '点'), { eventHandlers: 'omit' }), '<button>点</button>');
    assert.throws(() => renderToHtml(h('a', { href: 'javascript:alert(1)' }, 'x')), /危险 URL/);
    assert.throws(() => renderToHtml(h('a', { href: 'java\nscript:alert(1)' }, 'x')), /危险 URL/);
    assert.equal(assertSafeUrl('href', '#icon-home'), '#icon-home');
    assert.throws(() => renderToHtml(h('div', { 'x"onerror': '1' })), /非法属性名/);
    assert.throws(() => renderToHtml(h('script', {}, 'alert(1)')), /原始文本/);
    assert.equal(renderToHtml(h('script', {}, 'alert(1)'), { allowRawText: true }), '<script>alert(1)</script>');
    assert.equal(renderToHtml(h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('use', { href: '#icon-home' }))), '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-home"></use></svg>');
    assert.equal(renderToHtml(h('img', { alt: 'A&B', src: 'a.png' })), '<img alt="A&amp;B" src="a.png">');
    assert.equal(escapeHtml('<"&\'>'), '&lt;&quot;&amp;&#39;&gt;');
  });

  it('输出稳定性：同输入同输出、HTML 转义不破坏结构', () => {
    const props: TableProps = { columns: COLUMNS, rows: [{ id: 'x', name: '<img src=x onerror=alert(1)>', amount: 7 }] };
    const first = renderToHtml(Table(props), { eventHandlers: 'omit' });
    assert.equal(first, renderToHtml(Table(props), { eventHandlers: 'omit' }));
    assert.ok(!first.includes('<img src=x'));
    assert.ok(first.includes('&lt;img src=x onerror=alert(1)&gt;'));
  });

  it('纯计算闭包：列白名单、查询管线与 A01 同源', () => {
    assert.equal(normalizeColumns(COLUMNS).length, 2);
    assert.throws(() => normalizeColumns([{ field: 'x', unknown: 1 }]), /未登记属性/);
    const q = applyTableQuery({ rows: ROWS, columns: COLUMNS, sorting: [{ field: 'amount', dir: 'asc' }], pagination: { pageSize: 2 } });
    assert.deepEqual(q.pageRows.map((r) => r.id), ['e', 'b']);
  });

  it('零平台引用：源码仅做相对导入', () => {
    for (const name of ['table.ts', 'runtime.ts', 'serialize.ts', 'compute-core.ts', 'compute-query.ts']) {
      const code = fs.readFileSync(path.join(HERE, '..', 'src', name), 'utf8');
      const specs = [...code.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] ?? '');
      for (const spec of specs) assert.match(spec, /^\.\//, `${name} 非相对导入：${spec}`);
    }
    void ROOT;
  });
});
