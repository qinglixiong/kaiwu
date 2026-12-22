/**
 * 一份资源契约 = 商品模块的唯一业务声明（S26 业务装配套示例）。
 * 路由 / API / 权限点 / 校验 / 页面列与表单 / 表声明全部由它派生，不另写手写 CRUD。
 */
import { contract } from '#platform/contracts';
const { defineResourceContract } = contract;

export const productContract = defineResourceContract({
  name: 'products',
  title: '商品',
  fields: [
    { name: 'name', label: '名称', type: 'string', required: true, maxLength: 40, query: 'like', searchable: true, placeholder: '例如：BV2.5 铜线' },
    { name: 'sku', label: '编码', type: 'string', required: true, unique: true, query: 'eq', placeholder: '唯一编码' },
    { name: 'price', label: '售价', type: 'number', required: true, min: 0, placeholder: '0.00' },
    { name: 'active', label: '上架', type: 'boolean', default: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'on'], default: 'draft', query: 'eq' },
    { name: 'meta', label: '扩展', type: 'json', form: false },
    { name: 'ownerId', label: '归属人', type: 'string', query: 'eq', list: false, form: false },
    { name: 'deptId', label: '部门', type: 'string', query: 'eq', form: false },
    { name: 'tenantId', label: '租户', type: 'string', readonly: true, list: false, form: false },
  ],
  guards: ['priceCap'],
  timestamps: true,
  audit: true,
  pageSize: 10,
  maxPageSize: 100,
  dataScope: { ownerField: 'ownerId', deptField: 'deptId' },
});

/** D01 纯函数守卫示例：售价上限（同步、无 IO、不依赖框架）。 */
export const productGuards = {
  priceCap: ({ input, action }) => (action !== 'remove' && input.price !== undefined && input.price > 50000 ? '售价不能超过 50000' : null),
};
