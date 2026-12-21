/**
 * 业务装配套 S28 多资源试点：业务契约 + 系统管理域契约 + 一个 C05 装配根。
 * 业务侧只写契约与守卫；系统管理域（用户/角色/菜单/组织/部门/字典/参数/通知模板/审计日志）
 * 由 B07 契约套件提供、C05 系统域桥接 F04 会话/角色策略并完成空租户种子初始化。
 */
import { readFile } from 'node:fs/promises';
import { defineResourceContract, defineModuleManifest, allActionsOf, systemAdminContractsByName } from '../../skeleton/B_edge/B07_contract/src/index.mjs';
import {
  createCrudApplication, createStoreRegistry, defineRoutes,
  createSessionActorResolver, createAuthPolicy, createSystemAdminBridge,
  createCrudEventStoreSink, createCrudSearchBridge, createCrudReadModelBridge, createCrudToolkit,
  createConnectorRegistry, createAutomationEngine, createOutboxWorker,
  createDataOperationsBridge, createTenantQuotaManager, createRateLimiter, createEventCacheInvalidator,
  createAiOperationsBridge, createMcpGateway, assembleModules, createTenantConsoleBridge, createOfflineSyncBridge,
} from '../../skeleton/C_application/C05_composition_root/src/index.mjs';
import { createUseCaseRuntime, createApprovalService, createApprovalDirectory } from '../../skeleton/C_application/C01_service/src/index.mjs';
import { createMemoryAuth, buildSessionCookie } from '../../skeleton/F_infrastructure/F04_auth/src/index.mjs';
import { createMemoryObjectStore } from '../../skeleton/F_infrastructure/F05_object_storage/src/index.mjs';
import { createFieldCipher, bytesToBase64Url, sha256 } from '../../skeleton/F_infrastructure/F07_kernel_capability/src/index.mjs';
import { createMemoryCache } from '../../skeleton/E_data/E03_cache/src/index.mjs';
import { renderReportPage, renderImportWizard } from '../../skeleton/A_client/A01_view/src/index.mjs';
import { createMemoryDataSource, createOutboxStore } from '../../skeleton/E_data/E04_persistence/src/index.mjs';
import { createMemoryEventStore } from '../../skeleton/E_data/E06_event_store/src/index.mjs';
import { createMemoryBus, createMemoryCursorStore } from '../../skeleton/F_infrastructure/F01_message_bus/src/index.mjs';
import { createNotificationService } from '../../skeleton/F_infrastructure/F06_notification/src/index.mjs';
import { menuSeedFromContract } from '../../skeleton/I_delivery/I02_codegen/src/index.mjs';
import { productContract, productGuards } from './products.mjs';
import { retailModule, retailReports, retailPrints } from './modules/retail-module.mjs';
import { deriveI18nCatalog, createI18nRuntime } from '../../skeleton/H_cross_cutting/H07_i18n/src/index.mjs';
import { buildContractToolDefinitions, createContractToolOrchestrator } from '../../skeleton/G_ai/G06_agent/src/index.mjs';
import { buildContractEvalCases, runToolEval } from '../../skeleton/G_ai/G08_evaluation/src/index.mjs';
import { parseNaturalLanguageFilter } from '../../skeleton/D_domain/D01_service/src/index.mjs';
import { deriveContractBundle } from '../../skeleton/B_edge/B07_contract/src/index.mjs';
import { S31_SLOTS } from '../../skeleton/A_client/A10_design_system/src/index.mjs';

export const rolePermissions = {
  admin: ['*'],
  sales: [
    'customers:list', 'customers:add', 'customers:update',
    'orders:list', 'orders:add', 'orders:update', 'orders:pay', 'orders:approval:large-order',
    'order-items:list', 'inventory:list',
    'products:list', 'files:upload', 'files:download',
  ],
  viewer: ['customers:list', 'orders:list', 'products:list', 'dictionaries:list', 'menus:list', 'files:download'],
};

const ownerFields = [
  { name: 'ownerId', label: '归属人', type: 'string', default: 'u-admin', query: 'eq', list: false, form: false },
  { name: 'deptId', label: '部门', type: 'string', default: 'd-root', query: 'eq', list: false, form: false },
];
const scope = { ownerField: 'ownerId', deptField: 'deptId' };

export const customerContract = defineResourceContract({
  name: 'customers', title: '客户',
  fields: [
    { name: 'name', label: '客户名', type: 'string', required: true, maxLength: 40, query: 'like', searchable: true },
    { name: 'phone', label: '电话', type: 'string', sensitive: true, encrypted: true },
    { name: 'level', label: '等级', type: 'enum', enum: ['normal', 'vip'], default: 'normal', query: 'eq' },
    ...ownerFields,
  ],
  relations: [{ name: 'orders', type: 'hasMany', target: 'orders', foreignKey: 'customerId', label: '订单', readPermission: 'orders:list' }],
  softDelete: true, timestamps: true, audit: true, dataScope: scope,
});

export const orderContract = defineResourceContract({
  name: 'orders', title: '订单',
  fields: [
    { name: 'customerId', label: '客户', type: 'string', required: true, query: 'eq' },
    { name: 'amount', label: '金额', type: 'number', required: true, min: 0, sensitive: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'submitted', 'paid', 'cancelled'], default: 'draft', query: 'eq' },
    { name: 'attachment', label: '附件', type: 'file' },
    { name: 'remark', label: '备注', type: 'string', query: 'like', searchable: true },
    ...ownerFields,
  ],
  relations: [{ name: 'customer', type: 'belongsTo', target: 'customers', foreignKey: 'customerId', label: '客户' }],
  workflow: {
    stateField: 'status',
    actions: {
      submit: { title: '提交', from: 'draft', to: 'submitted', permission: 'orders:update' },
      pay: { title: '收款', from: 'submitted', to: 'paid', permission: 'orders:pay', guards: ['payLimit'] },
      cancel: { title: '取消', from: ['draft', 'submitted'], to: 'cancelled', permission: 'orders:update', confirm: true },
    },
  },
  useCases: [
    { name: 'createOrderWithItems', title: '主从下单并扣减库存', permission: 'orders:add' },
    { name: 'cancelOrderWithStock', title: '取消订单并回补库存', permission: 'orders:update' },
    { name: 'payOrder', title: '收款并写入 Outbox 事件', permission: 'orders:pay' },
  ],
  automations: [{
    name: 'paid-followup', event: 'orders.pay',
    when: { field: 'amount', op: 'gte', value: 5000 },
    maxAttempts: 2, backoffMs: 1000,
    actions: [
      { type: 'notify', channel: 'memory', template: 'order-paid', to: '{{ownerId}}' },
      { type: 'inbox', kind: 'todo', to: '{{ownerId}}', title: '大额订单待跟进 {{id}}', body: '金额 {{amount}}' },
      { type: 'webhook', connector: 'erp', payload: { orderId: '{{id}}', amount: '{{amount}}' } },
    ],
  }],
  approvals: [{
    name: 'large-order', title: '大额订单审批', permission: 'orders:approval:large-order', guards: ['positiveAmount'],
    levels: [
      { name: '销售主管', mode: 'any', roles: ['sales'] },
      { name: '复核会签', mode: 'all', roles: ['viewer'], timeoutMs: 86400000, timeoutAction: 'autoReject' },
    ],
  }],
  rowPolicy: { condition: { any: [
    { field: 'ownerId', op: 'eq', value: { $user: 'id' } },
    { field: 'deptId', op: 'in', value: { $user: 'deptIds' } },
  ] }, bypassPermission: 'orders:list:all' },
  sharing: true,
  timestamps: true, audit: true, dataScope: scope,
});

export const orderItemContract = defineResourceContract({
  name: 'order-items', title: '订单明细',
  fields: [
    { name: 'orderId', label: '订单', type: 'string', required: true, query: 'eq' },
    { name: 'sku', label: 'SKU', type: 'string', required: true, query: 'eq' },
    { name: 'qty', label: '数量', type: 'integer', required: true, min: 1 },
    { name: 'price', label: '单价', type: 'number', required: true, min: 0 },
    ...ownerFields,
  ],
  timestamps: true, audit: true,
});

export const inventoryContract = defineResourceContract({
  name: 'inventory', title: '库存',
  fields: [
    { name: 'sku', label: 'SKU', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'stock', label: '库存', type: 'integer', required: true, min: 0 },
    ...ownerFields,
  ],
  timestamps: true, audit: true,
});

export const dictionaryContract = systemAdminContractsByName.dictionaries;
export const menuContract = systemAdminContractsByName.menus;
export const roleContract = systemAdminContractsByName.roles;
export const userContract = systemAdminContractsByName.users;
export const auditLogContract = systemAdminContractsByName['audit-logs'];
export const organizationContract = systemAdminContractsByName.organizations;
export const departmentContract = systemAdminContractsByName.departments;
export const parameterContract = systemAdminContractsByName.parameters;
export const notificationTemplateContract = systemAdminContractsByName['notification-templates'];

export const pilotContracts = Object.freeze([
  customerContract, orderContract, orderItemContract, inventoryContract, productContract,
  organizationContract, departmentContract,
  dictionaryContract, menuContract, roleContract, userContract,
  parameterContract, notificationTemplateContract, auditLogContract,
]);

export const pilotGuards = {
  ...productGuards,
  payLimit: ({ input }) => (input.amount > 10000 ? '单笔收款不得超过 10000' : null),
  positiveAmount: ({ input }) => (Number(input?.amount) > 0 ? null : '金额必须大于 0'),
};

function sourceWithFields(fields) {
  const raw = createMemoryDataSource({ versioned: true });
  return { fields, get: (id) => raw.get(id), list: (q) => raw.list(q), save: (e, o) => raw.save(e, o), remove: (id) => raw.remove(id), transaction: (work) => raw.transaction(work) };
}

function plainSourceWithFields(fields) {
  const raw = createMemoryDataSource();
  return { fields, get: (id) => raw.get(id), list: (q) => raw.list(q), save: (e, o) => raw.save(e, o), remove: (id) => raw.remove(id), transaction: (work) => raw.transaction(work) };
}

export function headersFor(token, { tenant = 't1', allScope = true } = {}) {
  return { headers: { cookie: buildSessionCookie(token), 'x-tenant': tenant, ...(allScope ? { 'x-all-scope': '1' } : {}) } };
}

export async function createBusinessExample() {
  const fieldsOf = {
    customers: ['id', 'name', 'phone', 'level', 'ownerId', 'deptId', 'tenantId', 'deleted', 'deletedAt', 'version', 'createdAt', 'updatedAt'],
    orders: ['id', 'customerId', 'amount', 'status', 'attachment', 'remark', 'ownerId', 'deptId', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    'order-items': ['id', 'orderId', 'sku', 'qty', 'price', 'ownerId', 'deptId', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    inventory: ['id', 'sku', 'stock', 'ownerId', 'deptId', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    products: ['id', 'name', 'sku', 'price', 'active', 'status', 'meta', 'ownerId', 'deptId', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    organizations: ['id', 'code', 'name', 'parentId', 'sort', 'remark', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    departments: ['id', 'code', 'name', 'orgId', 'parentId', 'sort', 'remark', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    dictionaries: ['id', 'code', 'label', 'value', 'sort', 'remark', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    menus: ['id', 'code', 'label', 'type', 'parentId', 'path', 'permission', 'sort', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    roles: ['id', 'code', 'name', 'dataScope', 'permissions', 'remark', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    users: ['id', 'account', 'name', 'role', 'deptId', 'phone', 'status', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    parameters: ['id', 'code', 'name', 'value', 'scope', 'remark', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    'notification-templates': ['id', 'code', 'name', 'channel', 'subject', 'body', 'enabled', 'remark', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    'audit-logs': ['id', 'resource', 'action', 'resourceId', 'actorId', 'at', 'before', 'after', 'tenantId'],
  };
  const sources = {};
  for (const contract of pilotContracts) {
    const fields = fieldsOf[contract.name];
    sources[contract.name] = contract.name === 'audit-logs' ? plainSourceWithFields(fields) : sourceWithFields(fields);
  }
  const registry = createStoreRegistry(pilotContracts.map((contract) => ({
    name: contract.name, kind: 'primary', engine: 'memory', source: sources[contract.name],
  })));
  const routes = defineRoutes(Object.fromEntries(pilotContracts.map((contract) => [
    contract.name, { store: contract.name, tenantKey: 'tenantId' },
  ])), registry);

  const auth = createMemoryAuth({ rolePermissions, passwordIterations: 50 });
  await auth.initAdmin('admin', '123456');
  const adminCookie = buildSessionCookie((await auth.login('admin', '123456')).token);
  await auth.createUser(adminCookie, { account: 'sales', password: '123456', name: '销售' });
  await auth.createUser(adminCookie, { account: 'viewer', password: '123456', name: '访客' });
  await auth.createUser(adminCookie, { account: 'review1', password: '123456', name: '复核一' });
  await auth.createUser(adminCookie, { account: 'review2', password: '123456', name: '复核二' });
  let userRows = await auth.listUsers(adminCookie);
  const userIdOf = Object.fromEntries(userRows.map((u) => [u.account, u.id]));
  await auth.accountControl.setUserRole(adminCookie, userIdOf.sales, 'sales');
  for (const account of ['viewer', 'review1', 'review2']) await auth.accountControl.setUserRole(adminCookie, userIdOf[account], 'viewer');
  userRows = await auth.listUsers(adminCookie);
  const tokens = {
    admin: (await auth.login('admin', '123456')).token,
    sales: (await auth.login('sales', '123456')).token,
    viewer: (await auth.login('viewer', '123456')).token,
    review1: (await auth.login('review1', '123456')).token,
    review2: (await auth.login('review2', '123456')).token,
  };

  const objectStore = createMemoryObjectStore({ bucket: 'crud-kit', presignSecret: 'crud-kit-s30-presign-secret' });
  await objectStore.put('contracts/demo.pdf', 'demo-pdf', { contentType: 'application/pdf' });
  const files = { exists: async (key) => (await objectStore.head(key)) !== null };

  const eventStore = createMemoryEventStore();
  const auditEntries = [];
  let auditSeq = 0;
  let seq = 0;
  const auditPort = {
    async record(entry) {
      auditEntries.push(entry);
      await sources['audit-logs'].save({
        id: `a${++auditSeq}`,
        resource: entry.resource,
        action: entry.action,
        resourceId: entry.id,
        actorId: entry.user,
        at: entry.at,
        before: entry.before,
        after: entry.after,
        tenantId: entry.tenant ?? 'system',
      });
    },
  };
  const observed = [];
  let systemAdmin = null;
  const app = createCrudApplication({
    contracts: pilotContracts,
    registry,
    routes,
    ids: { newId: () => `r${++seq}` },
    clock: { now: () => 1700000000000 + seq },
    policy: createAuthPolicy({ authService: auth }),
    guards: pilotGuards,
    audit: auditPort,
    events: createCrudEventStoreSink(eventStore),
    files,
    resolveActor: createSessionActorResolver({
      authService: auth,
      userLoader: (id, req) => (systemAdmin ? systemAdmin.actorFor(id, req) : { id, allScope: req.headers?.['x-all-scope'] === '1' }),
    }),
    resolveTenant: (req) => req.headers?.['x-tenant'],
    observe: (info) => observed.push(info),
    afterAction: (info) => systemAdmin?.observe(info),
  });

  systemAdmin = createSystemAdminBridge({
    app,
    auth,
    tenant: 't1',
    defaultRolePermissions: rolePermissions,
    contracts: pilotContracts,
    menuSeedFor: menuSeedFromContract,
  });
  await systemAdmin.syncFromAuth({ adminCookie, tenant: 't1', actor: systemAdmin.bootstrapActor });
  const bootstrap = await systemAdmin.bootstrap({ tenant: 't1', actor: systemAdmin.bootstrapActor });

  const adminHeaders = headersFor(tokens.admin);
  const seed = async (action, body) => {
    const res = await app.handle({ action, ...adminHeaders, body });
    if (res.status !== 200) throw new Error(`试点种子写入失败 ${action}: ${JSON.stringify(res.body)}`);
    return res.body;
  };
  const customer = await seed('api/customers/add', { name: '遵义铝业', phone: '0851-1234567', level: 'vip', ownerId: 'u-admin', deptId: 'd-root' });
  const order = await seed('api/orders/add', { customerId: customer.id, amount: 8800, attachment: 'contracts/demo.pdf', remark: '首批铜线', ownerId: 'u-admin', deptId: 'd-root' });
  await seed('api/products/add', { name: 'BV2.5 铜线', sku: 'CU-BV25', price: 128.5, active: true, status: 'on' });
  await seed('api/inventory/add', { sku: 'CU-BV25', stock: 10, ownerId: 'u-admin', deptId: 'd-root' });

  const toolkit = createCrudToolkit({
    app,
    contracts: pilotContracts,
    resolveActor: () => ({ id: userIdOf.admin, perms: ['*'], allScope: true }),
    resolveTenant: () => 't1',
  });

  // ---- S29 业务闭环装配：用例 + Outbox + 声明式自动化 + 轻量审批 ----
  const outboxSource = plainSourceWithFields(['id', 'position', 'topic', 'key', 'event', 'createdAt']);
  const outbox = createOutboxStore({ source: outboxSource, ids: { newId: () => `ob${++seq}` }, now: () => 1700000000000 + seq });
  const useCaseRuntime = createUseCaseRuntime({
    contracts: [orderContract, orderItemContract, inventoryContract],
    sources: {
      orders: sources.orders, 'order-items': sources['order-items'], inventory: sources.inventory,
      'audit-logs': sources['audit-logs'],
    },
    handlers: {
      async createOrderWithItems(ctx) {
        const { customerId, items = [], remark = '', ownerId = 'u-admin', deptId = 'd-root' } = ctx.payload;
        if (!Array.isArray(items) || items.length === 0) throw Object.assign(new Error('订单明细不能为空'), { status: 400, code: 'ITEMS_REQUIRED' });
        let total = 0;
        for (const it of items) total += Number(it.qty) * Number(it.price);
        const order = await ctx.addRow('orders', { customerId, amount: total, remark, ownerId, deptId });
        const createdItems = [];
        for (const it of items) {
          const stockRows = (await ctx.list('inventory', { filters: [{ field: 'sku', op: 'eq', value: it.sku }] })).rows;
          const stock = stockRows[0];
          if (!stock || stock.stock < it.qty) {
            throw Object.assign(new Error(`库存不足：${it.sku}`), { status: 422, code: 'INSUFFICIENT_STOCK' });
          }
          const item = await ctx.addRow('order-items', { orderId: order.id, sku: it.sku, qty: it.qty, price: it.price, ownerId, deptId });
          createdItems.push(item);
          await ctx.updateRow('inventory', stock.id, { stock: stock.stock - it.qty }, { action: 'deduct' });
        }
        return { order, items: createdItems };
      },
      async cancelOrderWithStock(ctx) {
        const order = await ctx.get('orders', ctx.payload.orderId);
        if (!order) throw Object.assign(new Error('订单不存在'), { status: 404 });
        const items = (await ctx.list('order-items', { filters: [{ field: 'orderId', op: 'eq', value: order.id }] })).rows;
        const cancelled = await ctx.updateRow('orders', order.id, { status: 'cancelled' }, { action: 'cancel', expectVersion: ctx.payload.version ?? order.version });
        let restored = 0;
        for (const it of items) {
          const stock = (await ctx.list('inventory', { filters: [{ field: 'sku', op: 'eq', value: it.sku }] })).rows[0];
          if (stock) await ctx.updateRow('inventory', stock.id, { stock: stock.stock + it.qty }, { action: 'restock' });
          restored += it.qty;
        }
        return { order: cancelled, restored };
      },
      async payOrder(ctx) {
        const order = await ctx.get('orders', ctx.payload.orderId);
        if (!order) throw Object.assign(new Error('订单不存在'), { status: 404 });
        if (order.status !== 'submitted') throw Object.assign(new Error('仅已提交订单可收款'), { status: 422, code: 'ORDER_STATE_INVALID' });
        ctx.guard(['payLimit'], { action: 'pay', contract: ctx.contracts.get('orders'), input: { amount: order.amount }, current: order, user: ctx.actor, tenant: ctx.tenant });
        const paid = await ctx.updateRow('orders', order.id, { status: 'paid' }, { action: 'pay', expectVersion: ctx.payload.version ?? order.version });
        return { order: paid };
      },
    },
    outbox,
    ids: { newId: () => `uc${++seq}` },
    clock: { now: () => 1700000000000 + seq },
    policy: createAuthPolicy({ authService: auth }),
    guards: pilotGuards,
    audit: auditPort,
  });

  // 审批：用户/角色来自 F04 账户（deptId 兜底为根部门），两级（销售或签 + 复核会签）
  const approvalsSource = sourceWithFields(['id', 'resource', 'approval', 'title', 'resourceId', 'tenantId', 'applicantId', 'status', 'currentLevel', 'levels', 'history', 'data', 'version', 'createdAt', 'updatedAt']);
  const approvalUrges = [];
  const approvalUsers = userRows.map((u) => ({ id: u.id, role: u.role, deptId: u.deptId ?? 'd-root' }));
  const approvalService = createApprovalService({
    contracts: [orderContract], source: approvalsSource, ids: { newId: () => `ap${++seq}` },
    clock: { now: () => 1700000000000 + seq }, policy: createAuthPolicy({ authService: auth }),
    directory: createApprovalDirectory({ users: approvalUsers }),
    guards: pilotGuards, audit: auditPort, outbox, notify: (msg) => approvalUrges.push(msg),
  });

  // 自动化：F06 通知 + 内存渠道（演示无供应商账号）+ 连接器清单 + Outbox relay/worker
  const notificationsSent = [];
  const notificationService = createNotificationService({
    channels: { memory: { send: async (message) => { notificationsSent.push(message); } } },
    now: () => 1700000000000 + seq, idFactory: () => `ntf${++seq}`,
  });
  notificationService.registerTemplate('order-paid', { subject: '订单 {{id}} 已收款', text: '金额 {{amount}}' });
  const webhookDeliveries = [];
  const connectors = createConnectorRegistry({
    adapters: {
      erp: { kind: 'webhook', title: 'ERP 演示连接器（内存）', invoke: async ({ payload, idempotencyKey }) => { webhookDeliveries.push({ payload, idempotencyKey }); return { status: 200, replayed: false }; } },
    },
  });
  // 站内信/待办使用专用内存源（不进入菜单契约）
  sources['inbox-messages'] = plainSourceWithFields(['id', 'tenantId', 'kind', 'to', 'title', 'body', 'status', 'sourceRunId', 'createdAt']);
  const automationRunsSource = plainSourceWithFields(['id', 'automation', 'contract', 'autoName', 'eventKey', 'event', 'tenant', 'status', 'attempts', 'stepIndex', 'steps', 'error', 'nextRunAt', 'createdAt', 'updatedAt', 'finishedAt', 'deadAt']);
  const automationEngine = createAutomationEngine({
    contracts: [orderContract], source: automationRunsSource, ids: { newId: () => `au${++seq}` },
    clock: { now: () => 1700000000000 + seq }, connectors, notificationService, inboxSource: sources['inbox-messages'],
    audit: auditPort,
  });
  const bus = createMemoryBus();
  const cursorStore = createMemoryCursorStore();
  const seenSet = new Set();
  const seenStore = { async has(key) { return seenSet.has(key); }, async mark(key) { seenSet.add(key); } };
  const outboxSink = createCrudEventStoreSink(eventStore, { namespace: 'outbox:' });
  const worker = createOutboxWorker({
    outbox, bus, cursorStore, seenStore, group: 'crud-example',
    handler: async (event) => {
      const data = event.data ?? {};
      await outboxSink.emit({ resource: data.resource ?? 'events', id: data.id ?? event.id, action: data.action ?? 'event', type: event.type, ...data });
      if (event.type === 'orders.pay') await automationEngine.handleEvent(event);
    },
  });
  const pumpOutbox = () => worker.pump();
  const runAutomations = () => automationEngine.runOnce({ now: 1700000000000 + seq });
  const s29 = {
    useCases: useCaseRuntime, outbox, bus, cursorStore, worker, pumpOutbox, runAutomations,
    automationEngine, connectors, notificationService, approvals: approvalService, approvalsSource,
    approvalUrges, notificationsSent, webhookDeliveries, connectorManifest: connectors.manifest(),
    adminActor: { id: userIdOf.admin, perms: ['*'], allScope: true },
    salesActor: { id: userIdOf.sales, perms: [] },
    viewerActor: { id: userIdOf.viewer, perms: [] },
    review1Actor: { id: userIdOf.review1, perms: [] },
    review2Actor: { id: userIdOf.review2, perms: [] },
    userIdOf,
  };

  // ---- S30 数据运营装配：加密、行级条件、报表/看板/打印、异步导入导出、配额限流与缓存 ----
  const s30Reports = {
    orderByStatus: {
      name: 'orderByStatus', title: '订单状态汇总', resource: 'orders', groupBy: ['status'],
      metrics: [{ kind: 'count', as: 'count' }, { kind: 'sum', field: 'amount', as: 'total' }],
      sort: { key: 'status', direction: 'asc' },
    },
    customerByLevel: {
      name: 'customerByLevel', title: '客户等级分布', resource: 'customers', groupBy: ['level'],
      metrics: [{ kind: 'count', as: 'count' }],
    },
  };
  const s30Dashboards = {
    orders: {
      name: 'orders', title: '订单经营看板',
      widgets: [
        { id: 'totalCount', type: 'kpi', title: '订单总数', report: 'orderByStatus', metric: 'count', span: 3 },
        { id: 'byStatus', type: 'chart', title: '状态金额分布', report: 'orderByStatus', chart: 'bar', metric: 'total', span: 9 },
      ],
    },
  };
  const s30Clock = () => 1700000000000 + seq;
  const s30Cache = createMemoryCache({ now: s30Clock });
  const s30FieldCipher = createFieldCipher({
    keys: { v1: bytesToBase64Url(sha256('kaiwu-s30-demo-key-v1')) },
    active: 'v1',
  });
  const s30Quotas = createTenantQuotaManager({ quotas: { maxImportRows: 20000, maxExportRows: 50000 }, now: s30Clock });
  const s30RateLimiter = createRateLimiter({ cache: s30Cache, limit: 1000, windowMs: 60000, now: s30Clock });
  const s30Actors = {
    admin: { id: userIdOf.admin, perms: ['*'], allScope: true, deptIds: ['d-root'] },
    sales: { id: userIdOf.sales, perms: [], allScope: false, deptIds: ['d-root'] },
    viewer: { id: userIdOf.viewer, perms: [], allScope: false, deptIds: [] },
  };
  const deptRows = (await sources.departments.list({})).rows.map((d) => ({ id: d.id, name: d.name, parentId: d.parentId ?? null }));
  const s30Bridge = createDataOperationsBridge({
    contracts: pilotContracts, sources, policy: createAuthPolicy({ authService: auth }),
    ids: { newId: () => `do${++seq}` }, clock: { now: s30Clock }, audit: auditPort,
    fieldCipher: s30FieldCipher, deptRows,
    reports: s30Reports, dashboards: s30Dashboards,
    cache: s30Cache, cacheTtlMs: 60000,
    quotaManager: s30Quotas, rateLimiter: s30RateLimiter,
    maxImportRows: 20000, maxExportRows: 50000,
    resolveActor: async (actorId) => (Object.values(s30Actors).find((a) => a.id === actorId) ?? null),
  });
  const s30Invalidator = createEventCacheInvalidator({ dataOps: s30Bridge.dataOps });
  const s30 = {
    dataOps: s30Bridge.dataOps, reports: s30Bridge.reports, jobs: s30Bridge.jobs,
    submitImport: s30Bridge.submitImport, submitExport: s30Bridge.submitExport, errorReport: s30Bridge.errorReport,
    cache: s30Cache, fieldCipher: s30FieldCipher, quotaManager: s30Quotas, rateLimiter: s30RateLimiter,
    invalidator: s30Invalidator, reportSpecs: s30Reports, dashboardSpecs: s30Dashboards,
    actors: s30Actors, adminActor: s30Actors.admin, salesActor: s30Actors.sales, viewerActor: s30Actors.viewer,
    presignUpload: (key, expiresInSec = 300) => objectStore.presign({ method: 'PUT', key, expiresInSec }),
    verifyPresigned: (url, method = 'PUT') => objectStore.verifyPresigned(url, { method }),
    view: { renderReportPage, renderImportWizard },
  };

  // ---- S31 规模化与智能装配：模块组合、契约 DX、AI 审批闭环、MCP、离线、多语言、评测 ----
  const pilotModule = defineModuleManifest({
    name: 'crud-pilot', title: '通用试点模块', version: '1.0.0',
    resources: pilotContracts,
    menus: pilotContracts.map((c) => ({ id: c.name, title: c.title, permission: `${c.name}:list` })),
    permissions: pilotContracts.flatMap((c) => [`${c.name}:list`, `${c.name}:add`, `${c.name}:update`]),
    connectors: ['erp'], featureFlags: ['crud.ai-assistant'],
  });
  const s31Modules = assembleModules([pilotModule, retailModule]);
  const s31CompQueue = { tasks: [], async enqueue(task) { const t = { id: `comp${++seq}`, ...task }; this.tasks.push(t); return t; } };
  const s31AiOps = createAiOperationsBridge({
    app, contracts: pilotContracts, policy: createAuthPolicy({ authService: auth }), audit: auditPort, clock: { now: s30Clock }, compensationQueue: s31CompQueue, allowDelete: false,
  });
  const s31Mcp = createMcpGateway({
    aiOps: s31AiOps, contracts: pilotContracts, schemaOpsEnabled: true, allowedOrigins: ['https://console.demo'],
    schemaTools: [{ name: 'schema_add_field', description: '管理员新增契约字段', handler: async () => ({ ok: true }) }],
    skills: [{ name: 'crud-guide', description: '平台 CRUD 操作指南（按需读取）', body: '# CRUD 操作指南\n写动作需审批与幂等键。' }],
    audit: auditPort, clock: { now: s30Clock },
  });
  const s31Offline = createOfflineSyncBridge({ app, contracts: pilotContracts, clock: { now: s30Clock } });
  const s31Tenant = createTenantConsoleBridge({
    tenants: [{ id: 't1', name: '演示租户', plan: 'pro', status: 'active' }, { id: 't2', name: '二号租户', plan: 'free', status: 'active' }],
    flags: { 'retail.ai-assistant': false, 'retail.offline-sync': true },
    audit: auditPort, clock: { now: s30Clock }, quotaManager: s30Quotas,
  });
  const s31Catalog = deriveI18nCatalog({
    contracts: pilotContracts, menus: s31Modules.menus,
    notifications: { 'order-paid': '订单已收款' }, prints: { purchaseOrder: retailPrints.purchaseOrder.title },
  });
  const s31I18n = createI18nRuntime({ catalogs: s31Catalog.catalogs, fallback: 'zh-CN' });
  const s31Orchestrator = createContractToolOrchestrator({ aiOps: s31AiOps, contracts: pilotContracts });
  const s31ToolDefs = buildContractToolDefinitions(pilotContracts);
  const s31EvalCases = buildContractEvalCases([orderContract, customerContract]);
  const s31RetailBundle = deriveContractBundle(retailModule.contracts[0], { specs: retailModule.contracts });
  const s31 = {
    modules: s31Modules, retail: { module: retailModule, reports: retailReports, prints: retailPrints, bundle: s31RetailBundle, contracts: retailModule.contracts },
    aiOps: s31AiOps, mcp: s31Mcp, offline: s31Offline, tenantConsole: s31Tenant, compensationQueue: s31CompQueue,
    i18n: { catalog: s31Catalog, runtime: s31I18n },
    orchestrator: s31Orchestrator, toolDefinitions: s31ToolDefs, evalCases: s31EvalCases, runToolEval,
    parseFilter: (text, fields) => parseNaturalLanguageFilter(text, { fields }),
    slots: S31_SLOTS,
    platformAdmin: { id: 'platform-ops', perms: ['platform:admin'] },
    schemaAdmin: { id: userIdOf.admin, perms: ['*'], schema: 'admin' },
    actions: { buildContractEvalCases },
  };

  return {
    app, auth, tokens, objectStore, eventStore, toolkit, observed,
    s29, s30, s31,
    auditEntries, sources, contracts: pilotContracts, seedCustomer: customer, seedOrder: order,
    systemAdmin, bootstrap, tenant: 't1',
    searchBridge: createCrudSearchBridge(customerContract),
    readModelBridge: createCrudReadModelBridge(customerContract),
    actions: Object.fromEntries(pilotContracts.map((c) => [c.name, allActionsOf(c)])),
  };
}

/** 薄 HTTP 适配：Cookie 会话 + 多租户头 + 通用页（多资源菜单），不写业务规则。 */
export async function readStatic(file) {
  const dir = new URL('./public/', import.meta.url);
  return readFile(new URL(file, dir), 'utf8');
}
