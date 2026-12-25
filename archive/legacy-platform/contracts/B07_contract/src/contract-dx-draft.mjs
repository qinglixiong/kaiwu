/**
 * B07 契约层 · 契约开发者体验（S31，纯函数）：
 * 表格/字段说明 → 契约草案；契约 lint；影响分析；一键派生；版本与废弃窗口。
 * 只做声明与派生，不写库、不调用模型、不使用 eval/Function。
 */
import {
  defineResourceContract, FIELD_TYPES, allVerbsOf, permissionsOf, workflowActionsOf, rowPolicyOf,
} from './resource-contract.mjs';
import { relationsOf } from './resource-contract-accessors.mjs';
import { aiToolsFromContract } from './resource-ai.mjs';

export class ContractDxError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'ContractDxError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export const FIELD_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export const TYPE_ALIASES = Object.freeze({
  string: 'string', str: 'string', varchar: 'string', 字符串: 'string', 文本: 'text', text: 'text', longtext: 'text',
  number: 'number', decimal: 'number', float: 'number', 数字: 'number', 金额: 'number', 价格: 'number', 数量: 'number',
  integer: 'integer', int: 'integer', 整数: 'integer',
  boolean: 'boolean', bool: 'boolean', 布尔: 'boolean', 是否: 'boolean',
  date: 'date', 日期: 'date', datetime: 'datetime', 日期时间: 'datetime', 时间: 'datetime',
  enum: 'enum', select: 'enum', 枚举: 'enum', 选项: 'enum',
  file: 'file', 文件: 'file', 附件: 'file', json: 'json', 对象: 'json',
});

export function truthy(v) {
  if (v === true) return true;
  if (typeof v !== 'string') return false;
  return /^(1|true|yes|y|是|必填|唯一|需要|√|✓)$/i.test(v.trim());
}

function inferType(rawType, label, enumValues) {
  if (enumValues && enumValues.length) return 'enum';
  const t = String(rawType ?? '').trim().toLowerCase();
  if (t && TYPE_ALIASES[t]) return TYPE_ALIASES[t];
  if (t && FIELD_TYPES.includes(t)) return t;
  if (/金额|价格|单价|总价|数量|余额|费用/.test(label)) return 'number';
  if (/日期时间|创建时间|更新时间|时间$/.test(label)) return 'datetime';
  if (/日期|生日/.test(label)) return 'date';
  if (/是否|启用|禁用/.test(label)) return 'boolean';
  if (/附件|文件|图片|照片/.test(label)) return 'file';
  if (/备注|说明|描述|内容|详情/.test(label)) return 'text';
  return 'string';
}

function splitEnum(text) {
  if (!text) return [];
  return String(text).split(/[\/,，、|]/).map((s) => s.trim()).filter(Boolean);
}

function parseMarkdownTable(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('|'));
  if (lines.length < 2) throw new ContractDxError('DRAFT_TABLE_EMPTY', '未找到 Markdown 表格（至少表头+分隔行+一行字段）');
  const split = (line) => line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const header = split(lines[0]);
  const rows = lines.slice(1).filter((l) => !/^\|?\s*:?-{3,}/.test(l)).map(split);
  return { header, rows };
}

const HEADER_ALIASES = Object.freeze({
  name: ['name', 'field', '字段', '字段名', 'key', '编码'],
  label: ['label', 'title', '标题', '名称', '中文名', '显示名'],
  type: ['type', '类型', '数据类型'],
  required: ['required', '必填', '必填?'],
  unique: ['unique', '唯一', '唯一?'],
  sensitive: ['sensitive', '敏感', '敏感字段'],
  encrypted: ['encrypted', '加密', '落库加密'],
  query: ['query', '查询', '可查询', '筛选'],
  enumValues: ['enum', 'enumvalues', '枚举', '选项', '枚举值'],
  default: ['default', '默认', '默认值'],
  readonly: ['readonly', '只读'],
  searchable: ['searchable', '可搜索', '搜索'],
  sortable: ['sortable', '可排序', '排序'],
  description: ['description', 'desc', '说明', '备注', '描述'],
});

function indexHeader(header) {
  const map = {};
  for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
    const idx = header.findIndex((h) => aliases.includes(String(h).trim().toLowerCase()));
    if (idx >= 0) map[key] = idx;
  }
  return map;
}

/**
 * 字段说明/Markdown 表格 → 资源契约草案（可再经 defineResourceContract 归一化）。
 * @param {string|Array<object>} input Markdown 表格文本，或对象数组
 * @param {{name?: string, title?: string, permissionPrefix?: string, dataScope?: object, [key: string]: any}} [options]
 */
export function contractDraftFromTable(input, options = {}) {
  const drafts = [];
  if (typeof input === 'string') {
    const { header, rows } = parseMarkdownTable(input);
    const idx = indexHeader(header);
    if (idx.name === undefined) throw new ContractDxError('DRAFT_HEADER_MISSING_NAME', '表格缺少字段名列表头（name/字段）');
    for (const [rowIndex, row] of rows.entries()) {
      const name = (row[idx.name] ?? '').replace(/`/g, '').trim();
      if (!name) continue;
      const label = (idx.label !== undefined ? row[idx.label] : '') || name;
      const enumValues = idx.enumValues !== undefined ? splitEnum(row[idx.enumValues]) : [];
      const type = inferType(idx.type !== undefined ? row[idx.type] : '', label, enumValues);
      const raw = {
        name, label, type,
        ...(truthy(idx.required !== undefined ? row[idx.required] : '') ? { required: true } : {}),
        ...(truthy(idx.unique !== undefined ? row[idx.unique] : '') ? { unique: true } : {}),
        ...(truthy(idx.sensitive !== undefined ? row[idx.sensitive] : '') ? { sensitive: true } : {}),
        ...(truthy(idx.encrypted !== undefined ? row[idx.encrypted] : '') ? { sensitive: true, encrypted: true } : {}),
        ...(truthy(idx.readonly !== undefined ? row[idx.readonly] : '') ? { readonly: true } : {}),
        ...(truthy(idx.searchable !== undefined ? row[idx.searchable] : '') ? { searchable: true } : {}),
        ...(idx.sortable !== undefined && row[idx.sortable] !== '' ? { sortable: truthy(row[idx.sortable]) } : {}),
        ...(enumValues.length ? { enum: enumValues } : {}),
        ...(idx.default !== undefined && row[idx.default] !== '' ? { default: row[idx.default] } : {}),
      };
      if (idx.query !== undefined && row[idx.query] !== '') {
        const q = row[idx.query].trim();
        raw.query = /^(false|no|否|不|0|×)$/i.test(q) ? false : /like|模糊/i.test(q) ? 'like' : /range|范围/i.test(q) ? 'range' : 'eq';
      } else if (/status|状态|type|类型/.test(name)) {
        raw.query = 'eq';
      }
      drafts.push(raw);
    }
  } else if (Array.isArray(input)) {
    for (const row of input) {
      if (!row || typeof row !== 'object') throw new ContractDxError('DRAFT_ROW_INVALID', '字段描述必须是对象');
      const name = String(row.name ?? row.field ?? '').trim();
      if (!name) continue;
      const label = String(row.label ?? row.title ?? name);
      const enumValues = Array.isArray(row.enum) ? row.enum.map(String) : splitEnum(row.enum ?? row.enumValues);
      const type = inferType(row.type, label, enumValues);
      drafts.push({
        name, label, type,
        ...(truthy(row.required) ? { required: true } : {}),
        ...(truthy(row.unique) ? { unique: true } : {}),
        ...(truthy(row.sensitive) ? { sensitive: true } : {}),
        ...(truthy(row.encrypted) ? { sensitive: true, encrypted: true } : {}),
        ...(truthy(row.readonly) ? { readonly: true } : {}),
        ...(truthy(row.searchable) ? { searchable: true } : {}),
        ...(row.sortable !== undefined ? { sortable: truthy(row.sortable) } : {}),
        ...(enumValues.length ? { enum: enumValues } : {}),
        ...(row.default !== undefined ? { default: row.default } : {}),
        ...(row.query !== undefined ? { query: row.query } : {}),
      });
    }
  } else {
    throw new ContractDxError('DRAFT_INPUT_INVALID', 'contractDraftFromTable 需要 Markdown 表格文本或字段对象数组');
  }
  if (drafts.length === 0) throw new ContractDxError('DRAFT_EMPTY', '未解析出任何字段');
  const name = options.name ?? 'draft-resource';
  return {
    name,
    title: options.title ?? name,
    ...(options.permissionPrefix ? { permissionPrefix: options.permissionPrefix } : {}),
    fields: drafts,
    ...(options.audit !== undefined ? { audit: options.audit } : { audit: true }),
    ...(options.timestamps !== undefined ? { timestamps: options.timestamps } : { timestamps: true }),
    ...(options.softDelete !== undefined ? { softDelete: options.softDelete } : {}),
    ...(options.dataScope ? { dataScope: options.dataScope } : {}),
    ...(options.sharing ? { sharing: true } : {}),
    ...(options.rowPolicy ? { rowPolicy: options.rowPolicy } : {}),
    ...(options.relations ? { relations: options.relations } : {}),
    ...(options.workflow ? { workflow: options.workflow } : {}),
    ...(options.useCases ? { useCases: options.useCases } : {}),
    ...(options.automations ? { automations: options.automations } : {}),
    ...(options.approvals ? { approvals: options.approvals } : {}),
  };
}

/** 生成可直接写进契约文件的 JS 源码（字段/说明/类型/标志）。 */
export function renderContractSource(draft, { exportName = 'contract' } = {}) {
  const body = {
    name: draft.name,
    title: draft.title,
    ...(draft.permissionPrefix ? { permissionPrefix: draft.permissionPrefix } : {}),
    audit: draft.audit !== false,
    timestamps: draft.timestamps === undefined ? true : draft.timestamps,
    ...(draft.softDelete ? { softDelete: draft.softDelete } : {}),
    ...(draft.dataScope ? { dataScope: draft.dataScope } : {}),
    ...(draft.sharing ? { sharing: true } : {}),
    ...(draft.rowPolicy ? { rowPolicy: draft.rowPolicy } : {}),
    ...(draft.relations ? { relations: draft.relations } : {}),
    ...(draft.workflow ? { workflow: draft.workflow } : {}),
    ...(draft.useCases ? { useCases: draft.useCases } : {}),
    ...(draft.automations ? { automations: draft.automations } : {}),
    ...(draft.approvals ? { approvals: draft.approvals } : {}),
    fields: draft.fields,
  };
  return `import { defineResourceContract } from '#b07';\n\nexport const ${exportName} = defineResourceContract(${JSON.stringify(body, null, 2)});\n`;
}

/** 字段级 lint + 契约整体 lint；返回 { ok, issues, counts }，issues 带 severity/code/path/message。 */
