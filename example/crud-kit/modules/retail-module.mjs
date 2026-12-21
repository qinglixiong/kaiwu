/**
 * 行业样例模块 · 建材零售进销存（S31）。
 * 仅靠资源契约 + 模块清单声明，即可派生 API/通用页/权限/报表规格/打印/AI 工具/测试清单。
 */
import { defineResourceContract, defineModuleManifest } from '../../../skeleton/B_edge/B07_contract/src/index.mjs';

const ownerFields = [
  { name: 'ownerId', label: '归属人', type: 'string', default: 'u-admin', query: 'eq', list: false, form: false },
  { name: 'deptId', label: '部门', type: 'string', default: 'd-root', query: 'eq', list: false, form: false },
];

export const supplierContract = defineResourceContract({
  name: 'suppliers', title: '供应商',
  fields: [
    { name: 'name', label: '供应商名称', type: 'string', required: true, maxLength: 60, query: 'like', searchable: true },
    { name: 'contact', label: '联系人', type: 'string', maxLength: 30 },
    { name: 'phone', label: '电话', type: 'string', sensitive: true, encrypted: true },
    { name: 'level', label: '评级', type: 'enum', enum: ['a', 'b', 'c'], default: 'b', query: 'eq' },
    ...ownerFields,
  ],
  softDelete: true, timestamps: true, audit: true,
});

export const purchaseOrderContract = defineResourceContract({
  name: 'purchase-orders', title: '采购单',
  fields: [
    { name: 'supplierId', label: '供应商', type: 'string', required: true, query: 'eq' },
    { name: 'orderNo', label: '采购单号', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'amount', label: '采购金额', type: 'number', required: true, min: 0, query: 'range' },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'ordered', 'received', 'cancelled'], default: 'draft', query: 'eq' },
    { name: 'expectedAt', label: '预计到货', type: 'date' },
    ...ownerFields,
  ],
  relations: [{ name: 'supplier', type: 'belongsTo', target: 'suppliers', foreignKey: 'supplierId', label: '供应商' }],
  workflow: {
    stateField: 'status',
    actions: {
      confirm: { title: '下单', from: 'draft', to: 'ordered', permission: 'purchase-orders:update' },
      receive: { title: '收货', from: 'ordered', to: 'received', permission: 'purchase-orders:receive' },
      cancel: { title: '取消', from: ['draft', 'ordered'], to: 'cancelled', permission: 'purchase-orders:update', confirm: true },
    },
  },
  timestamps: true, audit: true,
});

export const goodsReceiptContract = defineResourceContract({
  name: 'goods-receipts', title: '入库单',
  fields: [
    { name: 'purchaseOrderId', label: '采购单', type: 'string', required: true, query: 'eq' },
    { name: 'sku', label: 'SKU', type: 'string', required: true, query: 'eq' },
    { name: 'qty', label: '入库数量', type: 'integer', required: true, min: 1 },
    { name: 'unitCost', label: '采购单价', type: 'number', required: true, min: 0 },
    { name: 'receivedAt', label: '入库时间', type: 'datetime', query: 'range' },
    ...ownerFields,
  ],
  relations: [{ name: 'purchaseOrder', type: 'belongsTo', target: 'purchase-orders', foreignKey: 'purchaseOrderId', label: '采购单' }],
  timestamps: true, audit: true,
});

export const retailModule = defineModuleManifest({
  name: 'retail-purchase',
  title: '建材零售 · 采购入库模块',
  version: '1.0.0',
  resources: [supplierContract, purchaseOrderContract, goodsReceiptContract],
  menus: [
    { id: 'suppliers', title: '供应商管理', icon: 'truck', permission: 'suppliers:list' },
    { id: 'purchase-orders', title: '采购单', icon: 'file-text', permission: 'purchase-orders:list' },
    { id: 'goods-receipts', title: '入库单', icon: 'box', permission: 'goods-receipts:list' },
  ],
  permissions: [
    'suppliers:list', 'suppliers:add', 'suppliers:update',
    'purchase-orders:list', 'purchase-orders:add', 'purchase-orders:update', 'purchase-orders:receive',
    'goods-receipts:list', 'goods-receipts:add', 'goods-receipts:update',
  ],
  subscriptions: ['orders.pay', 'purchase-orders.receive'],
  connectors: ['erp'],
  migrations: [{ id: 'retail-1', title: '初始化供应商/采购/入库资源' }],
  featureFlags: ['retail.ai-assistant', 'retail.offline-sync'],
});

export const retailReports = {
  purchaseByStatus: {
    name: 'purchaseByStatus', title: '采购单状态汇总', resource: 'purchase-orders', groupBy: ['status'],
    metrics: [{ kind: 'count', as: 'count' }, { kind: 'sum', field: 'amount', as: 'total' }],
  },
};

export const retailPrints = {
  purchaseOrder: {
    name: 'purchaseOrder', title: '采购单打印', resource: 'purchase-orders',
    html: '<section class="kw-print"><h1>采购单</h1><p>{{orderNo}}</p><p>{{supplierId}}</p><p>{{amount}}</p></section>',
  },
};
