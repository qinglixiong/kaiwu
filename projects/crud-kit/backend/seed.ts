/** 业务装配套种子：演示账号、14 资源初始行与库存。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import { createHash, randomBytes } from 'node:crypto';
import type { Account, ServiceData, ServiceState } from './types.d.ts';

function hashPassword(password: string, salt = randomBytes(8).toString('hex')): string {
  return `${salt}:${createHash('sha256').update(`${salt}:${password}`).digest('hex')}`;
}

export function seedState(): ServiceState {
  const now = new Date().toISOString();
  const accounts: Account[] = [
    { id: 'u-admin', account: 'admin', name: '管理员', role: 'admin', deptIds: [], passwordHash: hashPassword(CONSTANTS.DEFAULT_PASSWORD) },
    { id: 'u-sales', account: 'sales', name: '销售', role: 'sales', deptIds: [], passwordHash: hashPassword(CONSTANTS.DEFAULT_PASSWORD) },
    { id: 'u-viewer', account: 'viewer', name: '访客', role: 'viewer', deptIds: ['d-root'], passwordHash: hashPassword(CONSTANTS.DEFAULT_PASSWORD) },
    { id: 'u-review1', account: 'review1', name: '复核一', role: 'viewer', deptIds: ['d-root'], passwordHash: hashPassword(CONSTANTS.DEFAULT_PASSWORD) },
    { id: 'u-review2', account: 'review2', name: '复核二', role: 'viewer', deptIds: ['d-root'], passwordHash: hashPassword(CONSTANTS.DEFAULT_PASSWORD) },
  ];
  const data: ServiceData = {
    customers: [], orders: [], 'order-items': [], inventory: [], products: [], organizations: [],
    departments: [], dictionaries: [], menus: [], roles: [], users: [], parameters: [],
    'notification-templates': [], 'audit-logs': [],
  };
  data.customers.push(
    { id: 'c-1', name: '遵义铝业', phone: 'k:v1:13800009999', level: 'vip', ownerId: 'u-admin', deptId: 'd-root', tenantId: 't1', deleted: false, version: 1, createdAt: now, updatedAt: now },
    { id: 'c-2', name: '贵阳建材', phone: 'k:v1:13800001111', level: 'normal', ownerId: 'u-sales', deptId: 'd-root', tenantId: 't1', deleted: false, version: 1, createdAt: now, updatedAt: now },
  );
  data.inventory.push(
    { id: 'i-1', sku: 'CU-BV25', stock: 10, ownerId: 'u-admin', deptId: 'd-root', tenantId: 't1', version: 1, createdAt: now, updatedAt: now },
  );
  data.products.push(
    { id: 'pr-1', name: 'BV2.5 铜线', sku: 'CU-BV25', price: 1500, active: true, status: 'on', ownerId: 'u-admin', deptId: 'd-root', tenantId: 't1', version: 1, createdAt: now, updatedAt: now },
  );
  data.orders.push(
    { id: 'o-1', customerId: 'c-1', amount: 6000, status: 'draft', remark: '首单', ownerId: 'u-admin', deptId: 'd-root', tenantId: 't1', version: 1, createdAt: now, updatedAt: now },
    { id: 'o-2', customerId: 'c-2', amount: 500, status: 'submitted', remark: '销售单', ownerId: 'u-sales', deptId: 'd-root', tenantId: 't1', version: 1, createdAt: now, updatedAt: now },
  );
  return {
    seq: 100,
    accounts,
    sessions: {},
    data,
    outbox: [],
    events: [],
    notifications: [],
    inbox: [],
    webhooks: [],
    approvals: [],
    idempotency: {},
    files: { 'contracts/demo.pdf': { contentType: 'application/pdf', size: 12 } },
  };
}
