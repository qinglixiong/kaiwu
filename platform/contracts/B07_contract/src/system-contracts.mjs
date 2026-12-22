/**
 * B07 资源契约 · 系统管理域契约套件（S28，纯声明）。
 * 用户/角色/菜单/组织/部门/字典/参数/通知模板/审计日志九类系统域资源；
 * 与业务资源共用同一套协议、C01 用例与通用页，不新增层、不藏业务规则。
 */
import { defineResourceContract } from './resource-contract.mjs';

const tenantField = Object.freeze({ name: 'tenantId', label: '租户', type: 'string', readonly: true, list: false, form: false });
const stamp = Object.freeze({ timestamps: true, audit: true });

const userContract = defineResourceContract({
  name: 'users', title: '用户',
  fields: [
    { name: 'account', label: '账号', type: 'string', required: true, unique: true, query: 'eq', maxLength: 64 },
    { name: 'name', label: '姓名', type: 'string', required: true, query: 'like', searchable: true, maxLength: 40 },
    { name: 'role', label: '角色', type: 'string', default: 'viewer', query: 'eq' },
    { name: 'deptId', label: '部门', type: 'string', query: 'eq' },
    { name: 'phone', label: '电话', type: 'string', sensitive: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['active', 'disabled'], default: 'active', query: 'eq' },
    // 仅写不落库：由装配根桥接 F04 账户创建/改密，存储与响应永不出现该字段。
    { name: 'password', label: '密码', type: 'string', list: false, form: true, persist: false, minLength: 6, maxLength: 128, placeholder: '新增必填；编辑留空表示不改' },
    tenantField,
  ],
  ...stamp,
});

const roleContract = defineResourceContract({
  name: 'roles', title: '角色',
  fields: [
    { name: 'code', label: '角色编码', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'name', label: '角色名', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'dataScope', label: '数据范围', type: 'enum', enum: ['ALL', 'DEPT', 'SELF'], default: 'SELF', query: 'eq' },
    { name: 'permissions', label: '权限点', type: 'json', list: false, form: true, default: [], placeholder: '["customers:list","orders:pay"]' },
    { name: 'remark', label: '说明', type: 'text', form: false },
    tenantField,
  ],
  ...stamp,
});

const menuContract = defineResourceContract({
  name: 'menus', title: '菜单',
  fields: [
    { name: 'code', label: '权限码', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'label', label: '名称', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'type', label: '类型', type: 'enum', enum: ['menu', 'button'], default: 'menu', query: 'eq' },
    { name: 'parentId', label: '上级', type: 'string', query: 'eq' },
    { name: 'path', label: '路径', type: 'string' },
    { name: 'permission', label: '权限点', type: 'string' },
    { name: 'sort', label: '排序', type: 'integer', default: 0 },
    tenantField,
  ],
  ...stamp,
});

const organizationContract = defineResourceContract({
  name: 'organizations', title: '组织',
  fields: [
    { name: 'code', label: '组织编码', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'name', label: '组织名称', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'parentId', label: '上级组织', type: 'string', query: 'eq' },
    { name: 'sort', label: '排序', type: 'integer', default: 0 },
    { name: 'remark', label: '说明', type: 'text', form: false },
    tenantField,
  ],
  ...stamp,
});

const departmentContract = defineResourceContract({
  name: 'departments', title: '部门',
  fields: [
    { name: 'code', label: '部门编码', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'name', label: '部门名称', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'orgId', label: '所属组织', type: 'string', query: 'eq' },
    { name: 'parentId', label: '上级部门', type: 'string', query: 'eq' },
    { name: 'sort', label: '排序', type: 'integer', default: 0 },
    { name: 'remark', label: '说明', type: 'text', form: false },
    tenantField,
  ],
  ...stamp,
});

const dictionaryContract = defineResourceContract({
  name: 'dictionaries', title: '字典',
  fields: [
    { name: 'code', label: '编码', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'label', label: '名称', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'value', label: '值', type: 'string', required: true },
    { name: 'sort', label: '排序', type: 'integer', default: 0 },
    { name: 'remark', label: '说明', type: 'text', form: false },
    tenantField,
  ],
  ...stamp,
});

const parameterContract = defineResourceContract({
  name: 'parameters', title: '参数',
  fields: [
    { name: 'code', label: '参数键', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'name', label: '参数名', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'value', label: '参数值', type: 'text', form: true },
    { name: 'scope', label: '作用域', type: 'enum', enum: ['system', 'tenant'], default: 'tenant', query: 'eq' },
    { name: 'remark', label: '说明', type: 'text', form: false },
    tenantField,
  ],
  ...stamp,
});

const notificationTemplateContract = defineResourceContract({
  name: 'notification-templates', title: '通知模板',
  fields: [
    { name: 'code', label: '模板编码', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'name', label: '模板名称', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'channel', label: '通道', type: 'enum', enum: ['system', 'email', 'sms'], default: 'system', query: 'eq' },
    { name: 'subject', label: '标题', type: 'string' },
    { name: 'body', label: '模板内容', type: 'text', form: true },
    { name: 'enabled', label: '启用', type: 'boolean', default: true, query: 'eq' },
    { name: 'remark', label: '说明', type: 'text', form: false },
    tenantField,
  ],
  ...stamp,
});

const auditLogContract = defineResourceContract({
  name: 'audit-logs', title: '审计日志', readOnly: true,
  fields: [
    { name: 'resource', label: '资源', type: 'string', query: 'eq', searchable: true, readonly: true },
    { name: 'action', label: '动作', type: 'string', query: 'eq', readonly: true },
    { name: 'resourceId', label: '记录 ID', type: 'string', readonly: true },
    { name: 'actorId', label: '操作者', type: 'string', query: 'eq', readonly: true },
    { name: 'at', label: '时间', type: 'integer', readonly: true },
    { name: 'before', label: '变更前', type: 'json', list: false, readonly: true },
    { name: 'after', label: '变更后', type: 'json', list: false, readonly: true },
    tenantField,
  ],
  timestamps: false, audit: false,
});

export const systemAdminContracts = Object.freeze([
  userContract, roleContract, menuContract, organizationContract, departmentContract,
  dictionaryContract, parameterContract, notificationTemplateContract, auditLogContract,
]);

export const systemAdminContractsByName = Object.freeze(Object.fromEntries(systemAdminContracts.map((c) => [c.name, c])));
