/** 商品与订单业务服务：校验、CRUD、状态流转与筛选，与前端视图模型逻辑各自独立（AHA）。 */
import { randomUUID } from 'node:crypto';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import orderSchema from '../contracts/order.schema.json' with { type: 'json' };
import orderStatusSchema from '../contracts/order-status.schema.json' with { type: 'json' };
import productSchema from '../contracts/product.schema.json' with { type: 'json' };
import entityIdSchema from '../contracts/entity-id.schema.json' with { type: 'json' };
import type { Order, OrderStatus, Product, ProductStatus, SaveData } from '../contracts/types.d.ts';
import { notFound, validationFailed } from './errors.ts';
import type { Store } from './types.d.ts';
import { validateBody } from './validation.ts';

const trim = (value: unknown): string => String(value ?? '').trim();
const round2 = (value: number): number => Math.round(value * 100) / 100;
const productStatuses = CONSTANTS.PRODUCT_STATUSES as ProductStatus[];
const orderStatuses = CONSTANTS.ORDER_STATUSES as OrderStatus[];

function assertValid(schema: Parameters<typeof validateBody>[0], input: unknown, friendly?: (problem: string) => string): void {
  const problem = validateBody(schema, input);
  if (problem) throw validationFailed(friendly ? friendly(problem) : problem);
}

export async function listProducts(store: Store, query: URLSearchParams): Promise<Product[]> {
  const status = trim(query.get('status'));
  if (status && !productStatuses.includes(status as ProductStatus)) throw validationFailed('无效的商品状态');
  const minStockText = trim(query.get('minStock'));
  let minStock: number | null = null;
  if (minStockText) {
    const num = Number(minStockText);
    if (!/^\d+$/.test(minStockText) || !Number.isSafeInteger(num)) throw validationFailed('无效的最小库存');
    minStock = num;
  }
  const keyword = trim(query.get('q')).toLowerCase();
  const rows = await store.listProducts();
  return rows.filter((row) => {
    if (status && row.status !== status) return false;
    if (minStock !== null && (row.stock ?? 0) < minStock) return false;
    if (!keyword) return true;
    return [row.name, row.sku, row.note].some((field) => String(field ?? '').toLowerCase().includes(keyword));
  });
}

export async function saveProduct(store: Store, input: unknown): Promise<SaveData> {
  assertValid(productSchema, input, (problem) => {
    if (problem.includes('name')) return '商品名称必填';
    if (problem.includes('price')) return '价格需为不小于 0 的数字';
    return problem;
  });
  const body = input as Record<string, unknown>;
  const id = trim(body.id) || `prd-${randomUUID()}`;
  const existing = await store.getProduct(id);
  const row: Product = {
    id,
    name: trim(body.name),
    sku: trim(body.sku) || `SKU-${Date.now().toString(36).toUpperCase()}`,
    price: round2(Number(body.price)),
    stock: Math.max(0, Math.floor(Number(body.stock ?? (existing?.stock ?? 0)))),
    status: body.status === '下架' ? '下架' : '在售',
    note: trim(body.note),
  };
  await store.saveProduct(row);
  return { message: `商品「${row.name}」已保存`, row };
}

export async function removeProduct(store: Store, input: unknown): Promise<SaveData> {
  assertValid(entityIdSchema, input);
  const id = trim((input as Record<string, unknown>).id);
  const row = await store.getProduct(id);
  if (!row) throw notFound('商品不存在');
  await store.removeProduct(id);
  return { message: `商品「${row.name}」已删除`, row };
}

export async function listOrders(store: Store, query: URLSearchParams): Promise<Order[]> {
  const status = trim(query.get('status'));
  if (status && !orderStatuses.includes(status as OrderStatus)) throw validationFailed('无效的订单状态');
  const keyword = trim(query.get('q')).toLowerCase();
  const rows = await store.listOrders();
  const sorted = rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const filtered = status ? sorted.filter((row) => row.status === status) : sorted;
  if (!keyword) return filtered;
  return filtered.filter((row) => [row.orderNo, row.customer, row.note].some((field) => String(field ?? '').toLowerCase().includes(keyword)));
}

export async function saveOrder(store: Store, input: unknown): Promise<SaveData> {
  assertValid(orderSchema, input, (problem) => {
    if (problem.includes('customer')) return '客户名称必填';
    if (problem.includes('amount')) return '金额需为不小于 0 的数字';
    return problem;
  });
  const body = input as Record<string, unknown>;
  const id = trim(body.id);
  const existing = id ? await store.getOrder(id) : null;
  const now = new Date().toISOString();
  const row: Order = {
    id: id || `ord-${randomUUID()}`,
    orderNo: trim(body.orderNo) || `SO${Date.now().toString(36).toUpperCase()}`,
    customer: trim(body.customer),
    amount: round2(Number(body.amount)),
    status: orderStatuses.includes(body.status as OrderStatus) ? (body.status as OrderStatus) : '待支付',
    note: trim(body.note),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await store.saveOrder(row);
  return { message: `订单「${row.orderNo}」已保存`, row };
}

export async function updateOrderStatus(store: Store, input: unknown): Promise<SaveData> {
  assertValid(orderStatusSchema, input, (problem) => (problem.includes('status') ? '无效的订单状态' : problem));
  const body = input as Record<string, unknown>;
  const id = trim(body.id);
  const row = await store.getOrder(id);
  if (!row) throw notFound('订单不存在');
  const status = body.status as OrderStatus;
  const updated: Order = { ...row, status, updatedAt: new Date().toISOString() };
  await store.saveOrder(updated);
  return { message: `订单「${row.orderNo}」状态已改为${status}`, row: updated };
}

export async function removeOrder(store: Store, input: unknown): Promise<SaveData> {
  assertValid(entityIdSchema, input);
  const id = trim((input as Record<string, unknown>).id);
  const row = await store.getOrder(id);
  if (!row) throw notFound('订单不存在');
  await store.removeOrder(id);
  return { message: `订单「${row.orderNo}」已删除`, row };
}
