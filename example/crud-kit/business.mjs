/**
 * 业务装配套 S27 多资源试点：8 份契约 + 一个 C05 装配根。
 * 客户/订单/商品/字典/菜单/角色/用户/审计日志 —— 业务侧只写契约与守卫，
 * API、登录会话、多租户、关联、流程、软删除恢复、附件引用、批量/CSV 导入导出、
 * 事件/搜索/读模型、AI 工具与观测全部由骨架层提供。
 */
import { readFile } from 'node:fs/promises';
import { defineResourceContract, allActionsOf } from '../../skeleton/B_edge/B07_contract/src/index.mjs';
import {
  createCrudApplication, createStoreRegistry, defineRoutes,
  createSessionActorResolver, createAuthPolicy,
  createCrudEventStoreSink, createCrudSearchBridge, createCrudReadModelBridge, createCrudToolkit,
} from '../../skeleton/C_application/C05_composition_root/src/index.mjs';
import { createMemoryAuth, buildSessionCookie } from '../../skeleton/F_infrastructure/F04_auth/src/index.mjs';
import { createMemoryObjectStore } from '../../skeleton/F_infrastructure/F05_object_storage/src/index.mjs';
import { createMemoryDataSource } from '../../skeleton/E_data/E04_persistence/src/index.mjs';
import { createMemoryEventStore } from '../../skeleton/E_data/E06_event_store/src/index.mjs';
import { menuSeedFromContract } from '../../skeleton/I_delivery/I02_codegen/src/index.mjs';
import { productContract, productGuards } from './products.mjs';

const tenantField = { name: 'tenantId', label: '租户', type: 'string', readonly: true, list: false, form: false };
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
    ...ownerFields, tenantField,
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
    { name: 'attachment', label: '附件', type: 'file', form: false },
    { name: 'remark', label: '备注', type: 'string', query: 'like', searchable: true },
    ...ownerFields, tenantField,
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

export const dictionaryContract = defineResourceContract({
  name: 'dictionaries', title: '字典',
  fields: [
    { name: 'code', label: '编码', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'label', label: '名称', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'value', label: '值', type: 'string', required: true },
    { name: 'sort', label: '排序', type: 'integer', default: 0 },
    tenantField,
  ],
  timestamps: true, audit: true,
});

export const menuContract = defineResourceContract({
  name: 'menus', title: '菜单',
  fields: [
    { name: 'code', label: '权限码', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'label', label: '名称', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'type', label: '类型', type: 'enum', enum: ['menu', 'button'], default: 'menu', query: 'eq' },
    { name: 'parentId', label: '上级', type: 'string', query: 'eq' },
    { name: 'path', label: '路径', type: 'string' },
    { name: 'permission', label: '权限点', type: 'string' },
    tenantField,
  ],
  timestamps: true, audit: true,
});

export const roleContract = defineResourceContract({
  name: 'roles', title: '角色',
  fields: [
    { name: 'code', label: '角色编码', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'name', label: '角色名', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'dataScope', label: '数据范围', type: 'enum', enum: ['ALL', 'DEPT', 'SELF'], default: 'SELF', query: 'eq' },
    { name: 'remark', label: '说明', type: 'text', form: false },
    tenantField,
  ],
  timestamps: true, audit: true,
});

export const userContract = defineResourceContract({
  name: 'users', title: '用户',
  fields: [
    { name: 'account', label: '账号', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'name', label: '姓名', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'role', label: '角色', type: 'enum', enum: ['admin', 'sales', 'viewer'], default: 'viewer', query: 'eq' },
    { name: 'phone', label: '电话', type: 'string', sensitive: true },
    tenantField,
  ],
  timestamps: true, audit: true,
});

export const auditLogContract = defineResourceContract({
  name: 'audit-logs', title: '审计日志',
  fields: [
    { name: 'resource', label: '资源', type: 'string', query: 'eq', searchable: true },
    { name: 'action', label: '动作', type: 'string', query: 'eq' },
    { name: 'resourceId', label: '记录 ID', type: 'string' },
    { name: 'actorId', label: '操作者', type: 'string', query: 'eq' },
    { name: 'at', label: '时间', type: 'integer' },
    { name: 'before', label: '变更前', type: 'json', list: false },
    { name: 'after', label: '变更后', type: 'json', list: false },
    tenantField,
  ],
  timestamps: false, audit: false,
});

export const pilotContracts = Object.freeze([
  customerContract, orderContract, productContract,
  dictionaryContract, menuContract, roleContract, userContract, auditLogContract,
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
    dictionaries: ['id', 'code', 'label', 'value', 'sort', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    menus: ['id', 'code', 'label', 'type', 'parentId', 'path', 'permission', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    roles: ['id', 'code', 'name', 'dataScope', 'remark', 'tenantId', 'version', 'createdAt', 'updatedAt'],
    users: ['id', 'account', 'name', 'role', 'phone', 'tenantId', 'version', 'createdAt', 'updatedAt'],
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

  const auth = createMemoryAuth({
    rolePermissions: {
      admin: ['*'],
      sales: ['customers:list', 'customers:add', 'customers:update', 'orders:list', 'orders:add', 'orders:update', 'orders:pay', 'products:list'],
      viewer: ['customers:list', 'orders:list', 'products:list', 'dictionaries:list', 'menus:list'],
    },
    passwordIterations: 50,
  });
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
      userLoader: (id, req) => ({ id, allScope: req.headers?.['x-all-scope'] === '1' }),
    }),
    resolveTenant: (req) => req.headers?.['x-tenant'],
    observe: (info) => observed.push(info),
  });

  const adminHeaders = headersFor(tokens.admin);
  const seed = async (action, body) => {
    const res = await app.handle({ action, ...adminHeaders, body });
    if (res.status !== 200) throw new Error(`试点种子写入失败 ${action}: ${JSON.stringify(res.body)}`);
    return res.body;
  };
  const customer = await seed('api/customers/add', { name: '遵义铝业', phone: '0851-1234567', level: 'vip', ownerId: 'u-admin', deptId: 'd-root' });
  const order = await seed('api/orders/add', { customerId: customer.id, amount: 8800, attachment: 'contracts/demo.pdf', remark: '首批铜线', ownerId: 'u-admin', deptId: 'd-root' });
  await seed('api/products/add', { name: 'BV2.5 铜线', sku: 'CU-BV25', price: 128.5, active: true, status: 'on' });
  await seed('api/dictionaries/add', { code: 'customer_level', label: '客户等级', value: 'vip', sort: 1 });
  let menuRootId = null;
  for (const item of menuSeedFromContract(customerContract)) {
    const created = await seed('api/menus/add', {
      code: item.code, label: item.label, type: item.type, parentId: item.parent ? menuRootId : null,
      path: item.path, permission: item.permission,
    });
    if (!item.parent) menuRootId = created.id;
  }
  await seed('api/roles/add', { code: 'sales', name: '销售', dataScope: 'DEPT', remark: '看本部门订单' });
  await seed('api/users/add', { account: 'sales', name: '销售', role: 'sales', phone: '13900000000' });

  const toolkit = createCrudToolkit({
    app,
    contracts: pilotContracts,
    resolveActor: () => ({ id: userIdOf.admin, perms: ['*'], allScope: true }),
    resolveTenant: () => 't1',
  });

  return {
    app, auth, tokens, objectStore, eventStore, toolkit, observed,
    auditEntries, sources, contracts: pilotContracts, seedCustomer: customer, seedOrder: order,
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
