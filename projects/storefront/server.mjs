// 商城前台 · 项目服务端（商品与订单，本地文件持久化；权限走 D09 分区策略）
import { compositionRoot } from '#platform/host';
const { validationError, notFoundError } = compositionRoot;
const trim = (v) => String(v ?? '').trim();
const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const seed = {
  products: [
    { id: 'prd-1', name: '分层底座 · 标准版', sku: 'KW-STD', price: 1999, stock: 100, status: '在售', note: '含项目模板与统一装配' },
    { id: 'prd-2', name: '驾驶舱模块包', sku: 'KW-COCKPIT', price: 899, stock: 30, status: '在售', note: '信息中枢 + 系统管理' },
    { id: 'prd-3', name: '设计资产主题包', sku: 'KW-DESIGN', price: 299, stock: 5, status: '在售', note: '绿灰 / 蓝白多套主题' },
    { id: 'prd-4', name: '旧版部署脚本', sku: 'KW-OLD', price: 99, stock: 0, status: '下架', note: '已被统一装配替代' },
  ],
  orders: [
    { id: 'ord-1', orderNo: 'SO20261201001', customer: '黔北建材', amount: 1999, status: '已支付', note: '标准版首单' },
    { id: 'ord-2', orderNo: 'SO20261208002', customer: '遵义设计工作室', amount: 1198, status: '待支付', note: '驾驶舱 + 主题包' },
    { id: 'ord-3', orderNo: 'SO20261215003', customer: '云上科技', amount: 2898, status: '已支付', note: '标准版 + 主题包' },
  ],
};


export default {
  seed,
  actions: {
    'products.list': {
      require: ['view', 'business'],
      run({ ctx }) {
      ctx.require('view', 'business');
      return { rows: ctx.db.list('products') };
    } },
    'orders.list': {
      require: ['view', 'business'],
      run({ ctx }) {
      ctx.require('view', 'business');
      return { rows: ctx.db.list('orders') };
    } },
    'products.save': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const name = trim(input.name);
      if (!name) throw validationError('商品名称必填');
      const price = num(input.price, NaN);
      if (!Number.isFinite(price) || price < 0) throw validationError('价格需为不小于 0 的数字');
      const stock = Math.max(0, Math.floor(num(input.stock, 0)));
      const row = ctx.db.save('products', {
        id: trim(input.id),
        name,
        sku: trim(input.sku) || `SKU-${Date.now().toString(36).toUpperCase()}`,
        price: Math.round(price * 100) / 100,
        stock,
        status: input.status === '下架' ? '下架' : '在售',
        note: trim(input.note),
      });
      ctx.audit('products.save', `${row.name}（${row.sku}）`);
      return { message: `商品「${row.name}」已保存` };
    } },
    'products.remove': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const row = ctx.db.get('products', trim(input.id));
      if (!row) throw notFoundError('商品不存在');
      ctx.db.remove('products', trim(input.id));
      ctx.audit('products.remove', row.name);
      return { message: `商品「${row.name}」已删除` };
    } },
    'orders.save': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const customer = trim(input.customer);
      if (!customer) throw validationError('客户名称必填');
      const amount = num(input.amount, NaN);
      if (!Number.isFinite(amount) || amount < 0) throw validationError('金额需为不小于 0 的数字');
      const status = ['待支付', '已支付', '已取消'].includes(input.status) ? input.status : '待支付';
      const existing = trim(input.id) ? ctx.db.get('orders', trim(input.id)) : null;
      const row = ctx.db.save('orders', {
        ...(existing ?? {}),
        id: trim(input.id),
        orderNo: trim(input.orderNo) || `SO${Date.now().toString(36).toUpperCase()}`,
        customer,
        amount: Math.round(amount * 100) / 100,
        status,
        note: trim(input.note),
      });
      ctx.audit('orders.save', `${row.orderNo} ${row.customer} ${row.status}`);
      return { message: `订单「${row.orderNo}」已保存` };
    } },
    'orders.updateStatus': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const row = ctx.db.get('orders', trim(input.id));
      if (!row) throw notFoundError('订单不存在');
      const status = ['待支付', '已支付', '已取消'].includes(input.status) ? input.status : null;
      if (!status) throw validationError('无效的订单状态');
      ctx.db.save('orders', { ...row, status });
      ctx.audit('orders.updateStatus', `${row.orderNo} → ${status}`);
      return { message: `订单「${row.orderNo}」状态已改为${status}` };
    } },
    'orders.remove': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const row = ctx.db.get('orders', trim(input.id));
      if (!row) throw notFoundError('订单不存在');
      ctx.db.remove('orders', trim(input.id));
      ctx.audit('orders.remove', row.orderNo);
      return { message: `订单「${row.orderNo}」已删除` };
    } },
  },
};
