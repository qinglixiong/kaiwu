/**
 * 业务装配套 S28 多资源试点：业务契约 + 系统管理域契约 + 一个 C05 装配根。
 * 业务侧只写契约与守卫；系统管理域（用户/角色/菜单/组织/部门/字典/参数/通知模板/审计日志）
 * 由 B07 契约套件提供、C05 系统域桥接 F04 会话/角色策略并完成空租户种子初始化。
 */
import { readFile } from 'node:fs/promises';
import { defineResourceContract, allActionsOf, systemAdminContractsByName } from '../../skeleton/B_edge/B07_contract/src/index.mjs';
import {
  createCrudApplication, createStoreRegistry, defineRoutes,
  createSessionActorResolver, createAuthPolicy, createSystemAdminBridge,
  createCrudEventStoreSink, createCrudSearchBridge, createCrudReadModelBridge, createCrudToolkit,
} from '../../skeleton/C_application/C05_composition_root/src/index.mjs';
import { createMemoryAuth, buildSessionCookie } from '../../skeleton/F_infrastructure/F04_auth/src/index.mjs';
import { createMemoryObjectStore } from '../../skeleton/F_infrastructure/F05_object_storage/src/index.mjs';
import { createMemoryDataSource } from '../../skeleton/E_data/E04_persistence/src/index.mjs';
import { createMemoryEventStore } from '../../skeleton/E_data/E06_event_store/src/index.mjs';
import { menuSeedFromContract } from '../../skeleton/I_delivery/I02_codegen/src/index.mjs';
import { productContract, productGuards } from './products.mjs';

export const rolePermissions = {
  admin: ['*'],
  sales: [
    'customers:list', 'customers:add', 'customers:update',
    'orders:list', 'orders:add', 'orders:update', 'orders:pay',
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
    { name: 'phone', label: '电话', type: 'string', sensitive: true },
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
  timestamps: true, audit: true, dataScope: scope,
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
  customerContract, orderContract, productContract,
  organizationContract, departmentContract,
  dictionaryContract, menuContract, roleContract, userContract,
  parameterContract, notificationTemplateContract, auditLogContract,
]);

export const pilotGuards = {
  ...productGuards,
  payLimit: ({ input }) => (input.amount > 10000 ? '单笔收款不得超过 10000' : null),
};

function sourceWithFields(fields) {
  const raw = createMemoryDataSource({ versioned: true });
  return { fields, get: (id) => raw.get(id), list: (q) => raw.list(q), save: (e, o) => raw.save(e, o), remove: (id) => raw.remove(id) };
}

function plainSourceWithFields(fields) {
  const raw = createMemoryDataSource();
  return { fields, get: (id) => raw.get(id), list: (q) => raw.list(q), save: (e, o) => raw.save(e, o), remove: (id) => raw.remove(id) };
}

export function headersFor(token, { tenant = 't1', allScope = true } = {}) {
  return { headers: { cookie: buildSessionCookie(token), 'x-tenant': tenant, ...(allScope ? { 'x-all-scope': '1' } : {}) } };
}

export async function createBusinessExample() {
  const fieldsOf = {
    customers: ['id', 'name', 'phone', 'level', 'ownerId', 'deptId', 'tenantId', 'deleted', 'deletedAt', 'version', 'createdAt', 'updatedAt'],
    orders: ['id', 'customerId', 'amount', 'status', 'attachment', 'remark', 'ownerId', 'deptId', 'tenantId', 'version', 'createdAt', 'updatedAt'],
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
  const userRows = await auth.listUsers(adminCookie);
  const userIdOf = Object.fromEntries(userRows.map((u) => [u.account, u.id]));
  await auth.accountControl.setUserRole(adminCookie, userIdOf.sales, 'sales');
  await auth.accountControl.setUserRole(adminCookie, userIdOf.viewer, 'viewer');
  const tokens = {
    admin: (await auth.login('admin', '123456')).token,
    sales: (await auth.login('sales', '123456')).token,
    viewer: (await auth.login('viewer', '123456')).token,
  };

  const objectStore = createMemoryObjectStore({ bucket: 'crud-kit' });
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

  const toolkit = createCrudToolkit({
    app,
    contracts: pilotContracts,
    resolveActor: () => ({ id: userIdOf.admin, perms: ['*'], allScope: true }),
    resolveTenant: () => 't1',
  });

  return {
    app, auth, tokens, objectStore, eventStore, toolkit, observed,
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
