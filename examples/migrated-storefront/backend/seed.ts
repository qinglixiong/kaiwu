/** 项目自带种子数据，沿用旧 storefront 的商品与订单业务样本。 */
import type { StoreSeed } from './types.d.ts';

export const seed: StoreSeed = {
  products: [
    { id: 'prd-1', name: '分层底座 · 标准版', sku: 'KW-STD', price: 1999, stock: 100, status: '在售', note: '含项目模板与统一装配' },
    { id: 'prd-2', name: '驾驶舱模块包', sku: 'KW-COCKPIT', price: 899, stock: 30, status: '在售', note: '信息中枢 + 系统管理' },
    { id: 'prd-3', name: '设计资产主题包', sku: 'KW-DESIGN', price: 299, stock: 5, status: '在售', note: '绿灰 / 蓝白多套主题' },
    { id: 'prd-4', name: '旧版部署脚本', sku: 'KW-OLD', price: 99, stock: 0, status: '下架', note: '已被统一装配替代' },
  ],
  orders: [
    { id: 'ord-1', orderNo: 'SO20261201001', customer: '黔北建材', amount: 1999, status: '已支付', note: '标准版首单', createdAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-01T09:00:00.000Z' },
    { id: 'ord-2', orderNo: 'SO20261208002', customer: '遵义设计工作室', amount: 1198, status: '待支付', note: '驾驶舱 + 主题包', createdAt: '2026-12-08T10:30:00.000Z', updatedAt: '2026-12-08T10:30:00.000Z' },
    { id: 'ord-3', orderNo: 'SO20261215003', customer: '云上科技', amount: 2898, status: '已支付', note: '标准版 + 主题包', createdAt: '2026-12-15T14:15:00.000Z', updatedAt: '2026-12-15T14:15:00.000Z' },
  ],
};
