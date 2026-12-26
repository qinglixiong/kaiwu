import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderOrdersPage } from '../frontend/orders-render.ts';
import { createOrdersViewModel } from '../frontend/orders-view-model.ts';
import { toggleSort, toggleRowSelection, toggleAllPageSelection } from '../assets/table/src/table.ts';
import { seed } from '../backend/seed.ts';
import type { Order, OrderStatus } from '../contracts/types.d.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const ORDERS: Order[] = Array.from({ length: 25 }, (_, i) => {
  const base = seed.orders[i % seed.orders.length];
  if (!base) throw new Error('seed.orders 为空');
  const status: OrderStatus = i % 2 ? '已支付' : '待支付';
  return {
    ...base,
    id: `ord-t-${i}`,
    orderNo: `SO-T-${String(i).padStart(2, '0')}`,
    customer: `客户${String(i).padStart(2, '0')}`,
    amount: (i % 7 + 1) * 10,
    status,
  };
});

describe('storefront · Table 能力资产真实消费', () => {
  it('结构与委托钩子：排序/分页/行选择/无障碍属性，零 on* 事件属性', () => {
    const model = createOrdersViewModel(ORDERS, { canWrite: true });
    const html = renderOrdersPage(model);
    assert.match(html, /<div class="table-shell"/);
    assert.match(html, /data-sort-field="amount"/);
    assert.match(html, /data-page-action="prev"/);
    assert.match(html, /data-page-action="next"/);
    assert.match(html, /data-select-all="page"/);
    assert.match(html, /data-row-select="ord-t-0"/);
    assert.match(html, /aria-sort|aria-label="订单"/);
    assert.match(html, /共 25 条 · 第 1 \/ 2 页/);
    assert.doesNotMatch(html, /\bon[a-z]+=/i);
    assert.equal((html.match(/data-row-select="/g) ?? []).length, 20);
    assert.equal(html, renderOrdersPage(model));
  });

  it('排序与分页状态：相同 ViewModel 不同 tableState 输出可验证的页序与选择态', () => {
    const sorting = toggleSort([], 'amount');
    const rowSelection = toggleAllPageSelection(toggleRowSelection({}, 'ord-t-20'), ['ord-t-20', 'ord-t-21'], true);
    const model = createOrdersViewModel(ORDERS, { canWrite: true, tableState: {
      sorting,
      pagination: { pageIndex: 1, pageSize: 20 },
      rowSelection,
    } });
    const html = renderOrdersPage(model);
    assert.match(html, /共 25 条 · 第 2 \/ 2 页/);
    assert.equal((html.match(/data-row-select="/g) ?? []).length, 5);
    assert.match(html, /data-row-select="ord-t-20"[^>]*checked/);
    assert.match(html, /aria-sort="ascending"/);
    const amounts = [...html.matchAll(/<span[^>]*>¥ ([\d.]+)<\/span>/g)].map((m) => Number(m[1]));
    assert.deepEqual(amounts, [...amounts].sort((a, b) => a - b));
  });

  it('项目事件委托接线已就位（app.ts 消费资产纯函数）', () => {
    const app = fs.readFileSync(path.join(ROOT, 'frontend/app.ts'), 'utf8');
    for (const token of ['sortField', 'pageAction', 'selectAll', 'rowSelect']) {
      assert.ok(app.includes(token), `app.ts 缺少委托钩子 ${token}`);
    }
    for (const fn of ['toggleSort', 'toggleRowSelection', 'toggleAllPageSelection']) {
      assert.ok(app.includes(fn), `app.ts 未调用资产纯函数 ${fn}`);
    }
  });

  it('资产溯源与零平台运行引用', () => {
    const prov = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/table/.provenance.json'), 'utf8'));
    assert.equal(prov.asset, 'table');
    assert.equal(prov.version, '0.1.1');
    assert.equal(prov.source, 'platform/frontend/components/table');
    assert.equal(prov.side, 'frontend');
    assert.equal(prov.admission.contractSurface, true);
    assert.equal(prov.admission.removable, true);
    for (const name of ['table.ts', 'runtime.ts', 'serialize.ts', 'compute-core.ts', 'compute-query.ts']) {
      const code = fs.readFileSync(path.join(ROOT, 'assets/table/src', name), 'utf8');
      assert.doesNotMatch(code, /#platform|#a0\d|shell\.config|启动\.mjs/);
    }
  });
});
