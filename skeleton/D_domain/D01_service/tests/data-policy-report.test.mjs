import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileRowCondition, deptSubtreeIds, buildDeptTree, isShareActive, allowsFieldRead, allowsFieldWrite,
  suggestIndexes, assertReportSpec, runReport, reportToCsv, timeBucketOf,
  renderTableSvg, renderKpiSvg, renderBarChartSvg, renderLineChartSvg, renderPieChartSvg,
  renderDashboardHtml, renderPrintHtml, renderBatchPrintHtml,
} from '../src/index.mjs';

test('D01 S30 行级条件 DSL：占位符解析、部门子树、共享过期、字段条件与索引建议', () => {
  const cond = { any: [
    { field: 'ownerId', op: 'eq', value: { $user: 'id' } },
    { field: 'deptId', op: 'in', value: { $user: 'deptIds' } },
  ] };
  const compiled = compileRowCondition(cond, { user: { id: 'u1', deptIds: ['d1', 'd2'] } });
  assert.equal(compiled.matches({ ownerId: 'u1', deptId: 'dx' }), true);
  assert.equal(compiled.matches({ ownerId: 'u2', deptId: 'd2' }), true);
  assert.equal(compiled.matches({ ownerId: 'u2', deptId: 'dx' }), false);
  assert.throws(() => compileRowCondition({ field: 'x', op: 'eq', value: { $user: 'nope' } }), /不支持/);

  const tree = buildDeptTree([{ id: 'root', parentId: null }, { id: 'east', parentId: 'root' }, { id: 'sh', parentId: 'east' }, { id: 'west', parentId: 'root' }]);
  assert.equal(tree.length, 1);
  assert.deepEqual(deptSubtreeIds([{ id: 'root', parentId: null }, { id: 'east', parentId: 'root' }, { id: 'sh', parentId: 'east' }], ['root']).sort(), ['east', 'root', 'sh']);
  assert.equal(isShareActive({ userId: 'u2', expiresAt: 100 }, { userId: 'u2', now: 100 }), true);
  assert.equal(isShareActive({ userId: 'u2', expiresAt: 100 }, { userId: 'u2', now: 101 }), false);
  assert.equal(isShareActive({ userId: 'u2', revoked: true }, { userId: 'u2', now: 1 }), false);

  const field = { name: 'phone', readWhen: { field: 'ownerId', op: 'eq', value: { $user: 'id' } } };
  assert.equal(allowsFieldRead(field, { ownerId: 'u1' }, { user: { id: 'u1' } }), true);
  assert.equal(allowsFieldRead(field, { ownerId: 'u2' }, { user: { id: 'u1' } }), false);
  const wField = { name: 'remark', writeWhen: { field: 'status', op: 'ne', value: 'closed' } };
  assert.equal(allowsFieldWrite(wField, { remark: 'x' }, { status: 'open' }, {}), true);
  assert.equal(allowsFieldWrite(wField, { remark: 'x' }, { status: 'closed' }, {}), false);

  const suggestions = suggestIndexes({ fields: [
    { name: 'code', unique: true }, { name: 'name', searchable: true }, { name: 'status', query: 'eq' },
  ], relations: [{ target: 'customers', foreignKey: 'customerId' }] }, { status: 10 });
  assert.ok(suggestions.some((s) => s.fields[0] === 'code' && s.priority === 'high'));
  assert.ok(suggestions.some((s) => s.fields[0] === 'status'));
});

test('D01 S30 报表聚合/时间桶/图表/看板/打印安全转义', () => {
  const rows = [
    { id: '1', status: 'paid', amount: 100, createdAt: '2026-01-05', name: '<script>alert(1)</script>' },
    { id: '2', status: 'paid', amount: 50, createdAt: '2026-01-20', name: 'b' },
    { id: '3', status: 'open', amount: 30, createdAt: '2026-02-03', name: 'c' },
    { id: '4', status: 'paid', amount: 20, createdAt: '2026-02-04', name: 'd' },
  ];
  const spec = {
    name: 'ordersByMonth', resource: 'orders', groupBy: [{ field: 'createdAt', bucket: 'month' }],
    metrics: [{ kind: 'count', as: 'count' }, { kind: 'sum', field: 'amount', as: 'total' }],
    sort: { key: 'month', direction: 'asc' },
  };
  assert.equal(assertReportSpec(spec).name, 'ordersByMonth');
  const report = runReport(rows, { ...spec, groupBy: [{ field: 'createdAt', bucket: 'month', as: 'month' }] });
  assert.deepEqual(report.rows, [
    { month: '2026-01', count: 2, total: 150 },
    { month: '2026-02', count: 2, total: 50 },
  ]);
  assert.equal(timeBucketOf('2026-01-05', 'week'), '2026-01-05');
  assert.equal(timeBucketOf('2026-01-05', 'day'), '2026-01-05');
  assert.throws(() => assertReportSpec({ name: 'bad', resource: 'x', metrics: [{ kind: 'sum' }] }), /field/);
  const csv = reportToCsv(report);
  assert.ok(csv.includes('2026-01,2,150'));
  assert.throws(() => runReport(rows, { name: 'bad', resource: 'x', metrics: [{ kind: 'median', field: 'a' }] }), /聚合/);

  assert.ok(renderTableSvg({ title: 'T', columns: [{ key: 'name', label: '名称' }], rows: [{ name: '<x>' }] }).includes('&lt;x&gt;'));
  assert.ok(renderKpiSvg({ label: '总金额', value: 150, unit: '元' }).includes('150'));
  assert.ok(renderBarChartSvg({ title: '柱', items: [{ label: '<b>', value: 10 }] }).includes('&lt;b&gt;'));
  assert.ok(renderLineChartSvg({ title: '折线', items: [{ label: 'a', value: 10 }, { label: 'b', value: 20 }] }).includes('polyline'));
  assert.ok(renderPieChartSvg({ title: '饼', items: [{ label: 'a', value: 2 }, { label: 'b', value: 3 }] }).includes('path'));

  const dash = { name: 'd1', title: '经营看板', widgets: [{ id: 'k', type: 'kpi', title: '总金额' }, { id: 'c', type: 'chart', title: '趋势' }] };
  const html = renderDashboardHtml(dash, { k: renderKpiSvg({ label: '总金额', value: 150 }), c: renderBarChartSvg({ items: [{ label: 'a', value: 1 }] }) });
  assert.ok(html.includes('kw-grid') && html.includes('经营看板'));
  assert.ok(html.includes('svg'));

  const printed = renderPrintHtml({
    title: '订单 <单>', template: '<h1>{{name}}</h1><p>{{remark}}</p>',
    data: { name: '<script>alert(1)</script>', remark: 'a & b' }, header: '页眉 <x>', footer: '页脚', watermark: '内部资料', pageNumber: true,
  });
  assert.ok(!printed.includes('<script>alert(1)</script>'));
  assert.ok(printed.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && printed.includes('&lt;x&gt;'));
  assert.ok(printed.includes('@page') && printed.includes('counter(page)') && printed.includes('kw-watermark'));
  const batch = renderBatchPrintHtml({ title: '批量', template: '<p>{{name}}</p>', rows: [{ name: 'A' }, { name: 'B' }], watermark: 'W' });
  assert.equal((batch.match(/<article class="kw-page">/g) ?? []).length, 2);
});
