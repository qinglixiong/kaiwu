/**
 * 订单业务闭环（同级模块）：工作流、自动化、主从下单与库存事务、取消回补、
 * 大额订单审批、报表与模块清单；由 service.ts 注入内核状态与通用 helper。
 */
import { createHash } from 'node:crypto';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { Actor } from '../contracts/types.d.ts';
import { conflict, forbidden, notFound, validationFailed } from './errors.ts';
import type { OrderOpsContext, OrderWithItemsResult, Row } from './types.d.ts';

export function createOrderOps(ctx: OrderOpsContext) {
  const { state, RESOURCES, CONTRACT_BY_NAME, rowsOf, inScope, audit, commit, now, nextId, require, maskRow } = ctx;

  function workflow(verb: string, actor: Actor, tenant: string, input: Record<string, any>) {
    const contract = CONTRACT_BY_NAME.orders;
    if (!contract) throw notFound('订单契约缺失');
    const step = contract.workflow?.[verb];
    if (!step) throw notFound(`未知流程动作：${verb}`);
    require(actor, step.permission);
    const row = rowsOf('orders', tenant).find((r) => r.id === input.id);
    if (!row) throw notFound('订单不存在');
    if (!inScope(row, actor, contract)) throw forbidden('行级数据范围拒绝访问');
    const from = Array.isArray(step.from) ? step.from : [step.from];
    if (!from.includes(String(row.status))) throw validationFailed(`当前状态 ${row.status} 不能执行 ${verb}`);
    if (step.guards?.includes('payLimit') && Number(row.amount) > CONSTANTS.PAY_LIMIT) {
      throw validationFailed(`单笔收款不得超过 ${CONSTANTS.PAY_LIMIT}`);
    }
    const before = structuredClone(row);
    row.status = step.to;
    row.updatedAt = now();
    row.version = Number(row.version ?? 1) + 1;
    audit(actor, tenant, 'orders', verb, String(row.id), before, row);
    if (verb === 'pay') runAutomation(actor, tenant, row);
    commit();
    return { id: row.id, status: row.status };
  }

  function runAutomation(actor: Actor, tenant: string, order: Row) {
    for (const rule of CONTRACT_BY_NAME.orders?.automations ?? []) {
      if (rule.event !== 'orders.pay') continue;
      if (Number(order.amount) < rule.when.value) continue;
      const runId = nextId('run');
      state.notifications.push({ id: runId, subject: `大额订单待跟进 ${order.id}`, amount: order.amount });
      state.inbox.push({ id: runId, kind: 'todo', to: String(order.ownerId ?? ''), title: `大额订单待跟进 ${order.id}`, body: `金额 ${order.amount}` });
      state.webhooks.push({ id: runId, connector: 'erp', payload: { orderId: order.id, amount: String(order.amount) } });
      state.events.push({ type: 'orders.pay', id: String(order.id), tenantId: tenant, actor: actor.id, at: now() });
    }
  }

  function createOrderWithItems(actor: Actor, tenant: string, body: Record<string, any>, idempotencyKey?: string) {
    const ordersContract = CONTRACT_BY_NAME.orders;
    if (!ordersContract) throw notFound('订单契约缺失');
    require(actor, 'orders:add');
    if (idempotencyKey && state.idempotency[idempotencyKey]) return { ...state.idempotency[idempotencyKey], idempotentReplay: true };
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) throw validationFailed('订单明细不能为空');
    const customer = rowsOf('customers', tenant).find((c) => c.id === body.customerId && !c.deleted);
    if (!customer) throw validationFailed('客户不存在');
    // 事务：先校验全部库存，全部通过才一次性写入，失败整单回滚
    const planned = items.map((item) => {
      const inv = rowsOf('inventory', tenant).find((i) => i.sku === item.sku);
      if (!inv) throw validationFailed(`库存 SKU 不存在：${item.sku}`);
      if (Number(inv.stock) < Number(item.qty)) throw conflict(`库存不足：${item.sku}`);
      return { inv, qty: Number(item.qty), price: Number(item.price ?? inv.stock) };
    });
    const stamp = now();
    const amount = planned.reduce((sum, p) => sum + p.qty * p.price, 0);
    const order = {
      id: nextId('o'), customerId: body.customerId, amount, status: 'draft', remark: body.remark ?? '',
      ownerId: actor.id, deptId: actor.deptIds[0] ?? 'd-root', tenantId: tenant, version: 1, createdAt: stamp, updatedAt: stamp,
    };
    const createdItems = planned.map((p) => ({
      id: nextId('oi'), orderId: order.id, sku: p.inv.sku, qty: p.qty, price: p.price,
      ownerId: actor.id, deptId: actor.deptIds[0] ?? 'd-root', tenantId: tenant, version: 1, createdAt: stamp, updatedAt: stamp,
    }));
    state.data.orders.push(order);
    state.data['order-items'].push(...createdItems);
    for (const p of planned) { p.inv.stock = Number(p.inv.stock) - p.qty; p.inv.updatedAt = stamp; }
    audit(actor, tenant, 'orders', 'createWithItems', order.id, null, order);
    const firstInv = planned[0]?.inv;
    const result: OrderWithItemsResult = { order: maskRow(order, actor, ordersContract), items: createdItems, stock: rowsOf('inventory', tenant).find((i) => i.sku === firstInv?.sku)?.stock };
    if (idempotencyKey) state.idempotency[idempotencyKey] = result;
    commit();
    return result;
  }

  function cancelOrderWithStock(actor: Actor, tenant: string, id: string) {
    const ordersContract = CONTRACT_BY_NAME.orders;
    if (!ordersContract) throw notFound('订单契约缺失');
    require(actor, 'orders:update');
    const order = rowsOf('orders', tenant).find((o) => o.id === id);
    if (!order) throw notFound('订单不存在');
    if (!['draft', 'submitted'].includes(String(order.status))) throw validationFailed('仅草稿或已提交订单可取消');
    const items = rowsOf('order-items', tenant).filter((i) => i.orderId === id);
    let restored = 0;
    for (const item of items) {
      const inv = rowsOf('inventory', tenant).find((i) => i.sku === item.sku);
      if (inv) { inv.stock = Number(inv.stock) + Number(item.qty); inv.updatedAt = now(); restored += 1; }
    }
    const before = structuredClone(order);
    order.status = 'cancelled';
    order.updatedAt = now();
    audit(actor, tenant, 'orders', 'cancelWithStock', id, before, order);
    commit();
    return { order: maskRow(order, actor, ordersContract), restored };
  }

  function approvals(actor: Actor, tenant: string, input: Record<string, any>) {
    require(actor, 'orders:approval:large-order');
    const order = rowsOf('orders', tenant).find((o) => o.id === input.orderId);
    if (!order) throw notFound('订单不存在');
    if (!(Number(order.amount) > 0)) throw validationFailed('金额必须大于 0');
    const approval = {
      id: nextId('ap'), name: 'large-order', orderId: String(order.id), status: 'pending', currentLevel: 0, tenantId: tenant,
      levels: [
        { name: '销售主管', mode: 'any', roles: ['sales'], decisions: [] },
        { name: '复核会签', mode: 'all', roles: ['viewer'], decisions: [] },
      ],
    };
    state.approvals.push(approval);
    commit();
    return approval;
  }

  function report(actor: Actor, tenant: string, name: string) {
    require(actor, 'orders:list');
    if (name !== 'orderByStatus') throw notFound(`未知报表：${name}`);
    const contract = CONTRACT_BY_NAME.orders;
    if (!contract) throw notFound('订单契约缺失');
    const rows = rowsOf('orders', tenant).filter((r) => inScope(r, actor, contract));
    const map = new Map<unknown, { status: unknown; count: number; total: number }>();
    for (const row of rows) {
      const key = row.status;
      const cur = map.get(key) ?? { status: key, count: 0, total: 0 };
      cur.count += 1;
      cur.total += Number(row.amount);
      map.set(key, cur);
    }
    return { name, rows: [...map.values()] };
  }

  function modulesDigest() {
    const names = RESOURCES.map((r) => r.name);
    const digest = `m-${createHash('sha256').update(names.join(',')).digest('hex').slice(0, 8)}`;
    return {
      order: ['crud-pilot', 'retail-purchase'],
      digest,
      pilot: { resources: names, count: names.length },
      retail: {
        resources: ['suppliers', 'purchase-orders', 'goods-receipts'],
        menus: [{ name: '供应商' }, { name: '采购单' }, { name: '收货单' }],
        reports: { purchaseByStatus: { title: '采购单状态分布' } },
        prints: { purchaseOrder: { html: '<h1>{{orderNo}}</h1>' } },
      },
      tools: RESOURCES.filter((r) => r.name === 'orders').map((r) => ({ name: `${r.name}_add`, 'x-requiresApproval': true })),
    };
  }

  return { workflow, createOrderWithItems, cancelOrderWithStock, approvals, report, modulesDigest };
}
