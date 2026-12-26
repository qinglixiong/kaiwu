import { page, renderHtml, read, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export async function demo(): Promise<AssetDemo> {
  const { Table } = await import('../src/table.ts');
  const table = Table({
    caption: '最近订单',
    columns: [
      { field: 'order', headerName: '订单号' },
      { field: 'amount', headerName: '金额', cellType: 'number' },
      { field: 'status', headerName: '状态' },
    ],
    rows: [
      { order: 'KW-1001', amount: '¥ 1,280.00', status: '已支付' },
      { order: 'KW-1002', amount: '¥ 560.00', status: '待发货' },
      { order: 'KW-1003', amount: '¥ 2,400.00', status: '已退款' },
    ],
    rowKey: 'order',
  } as never) as unknown as DemoVNode;
  return {
    id: 'components-table',
    dir: 'components/table',
    title: 'table · 数据行与表头语义',
    html: page({
      title: 'table',
      css: [BASE_CSS, '.evidence{padding:24px;font-family:system-ui;background:#fff;color:#1f2328}table{border-collapse:collapse;width:100%}caption{text-align:left;font-size:13px;color:#3d4652;padding:0 0 8px}th,td{padding:8px 12px;border-bottom:1px solid #dcdfe5;text-align:left;font-size:13px}th{background:#f6f7f9}.table__resizer{display:inline-block;width:6px;height:18px;cursor:col-resize;border-left:1px solid #c9ced8}'],
      body: `<main class="evidence"><h1>table</h1>${renderHtml(table)}</main>`,
    }),
    checks: [
      { name: '表头与三行数据渲染', run: async ({ page: p }) => { await expectVisible(p, 'table thead th', 3); await expectVisible(p, 'table tbody tr', 3); } },
      { name: '表格有可访问名（caption/aria-label）', run: async ({ page: p }) => {
        const ok = await p.locator('table').first().evaluate((n) => Boolean(n.querySelector('caption')?.textContent?.trim() || n.getAttribute('aria-label')));
        if (!ok) throw new Error('table 缺少 caption 或 aria-label');
      } },
    ],
  };
}
