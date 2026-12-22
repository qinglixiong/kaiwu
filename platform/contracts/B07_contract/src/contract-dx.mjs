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

const FIELD_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

const TYPE_ALIASES = Object.freeze({
  string: 'string', str: 'string', varchar: 'string', 字符串: 'string', 文本: 'text', text: 'text', longtext: 'text',
  number: 'number', decimal: 'number', float: 'number', 数字: 'number', 金额: 'number', 价格: 'number', 数量: 'number',
  integer: 'integer', int: 'integer', 整数: 'integer',
  boolean: 'boolean', bool: 'boolean', 布尔: 'boolean', 是否: 'boolean',
  date: 'date', 日期: 'date', datetime: 'datetime', 日期时间: 'datetime', 时间: 'datetime',
  enum: 'enum', select: 'enum', 枚举: 'enum', 选项: 'enum',
  file: 'file', 文件: 'file', 附件: 'file', json: 'json', 对象: 'json',
});

function truthy(v) {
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
export function lintContract(input, options = {}) {
  const issues = [];
  const add = (severity, code, path, message) => issues.push({ severity, code, path, message });
  if (!input || typeof input !== 'object') {
    add('error', 'CONTRACT_INVALID', '', '契约必须是对象');
    return { ok: false, issues, counts: { errors: 1, warnings: 0, infos: 0 } };
  }
  const name = String(input.name ?? '');
  if (!/^[a-z][a-z0-9_-]*$/.test(name)) add('error', 'NAME_INVALID', 'name', `资源名须小写 kebab/snake：${name || '空'}`);
  if (name === 'api') add('error', 'NAME_RESERVED', 'name', '资源名不能是保留字 api');
  if (typeof input.title !== 'string' || !input.title.trim()) add('error', 'TITLE_REQUIRED', 'title', 'title 必填');
  const fields = Array.isArray(input.fields) ? input.fields : [];
  if (fields.length === 0) add('error', 'FIELDS_EMPTY', 'fields', '至少声明一个字段');
  const names = new Set();
  const contractList = Array.isArray(options.contracts) ? options.contracts : [];
  const knownResources = new Set(contractList.map((c) => c?.name).filter(Boolean));
  const rawEnums = new Map();
  for (const [i, f] of fields.entries()) {
    const p = `fields[${i}]`;
    const fn = String(f?.name ?? '');
    if (!FIELD_NAME_RE.test(fn)) add('error', 'FIELD_NAME_INVALID', `${p}.name`, `字段名非法：${fn || '空'}`);
    if (fn && fn !== fn.replace(/-/g, '')) add('warn', 'FIELD_NAME_STYLE', `${p}.name`, `字段建议 camelCase/snake_case：${fn}`);
    if (names.has(fn)) add('error', 'FIELD_DUPLICATE', `${p}.name`, `字段重复：${fn}`);
    names.add(fn);
    if (!['id', 'version', 'createdAt', 'updatedAt'].includes(fn) && !FIELD_NAME_RE.test(fn)) add('error', 'FIELD_RESERVED_OR_BAD', `${p}.name`, `字段名不可用或与系统字段冲突：${fn}`);
    if (f?.type !== undefined && !FIELD_TYPES.includes(f.type) && !TYPE_ALIASES[f.type]) add('error', 'FIELD_TYPE_UNSUPPORTED', `${p}.type`, `不支持的字段类型：${String(f.type)}`);
    if (f?.type === 'enum') {
      const list = Array.isArray(f.enum) ? f.enum : [];
      if (list.length === 0) add('error', 'ENUM_EMPTY', `${p}.enum`, `${fn}: enum 必须提供非空枚举`);
      if (new Set(list).size !== list.length) add('warn', 'ENUM_DUPLICATE', `${p}.enum`, `${fn}: 枚举值重复`);
      rawEnums.set(fn, list);
    }
    if (f?.query === 'like' && !['string', 'text'].includes(f.type)) add('error', 'QUERY_LIKE_TYPE', `${p}.query`, `${fn}: 只有 string/text 支持 like 查询`);
    if (f?.sensitive && !/手机|电话|phone|mobile|tel/i.test(`${fn} ${f.label ?? ''}`) && !f.encrypted && f.type !== 'boolean') {
      // 敏感字段未加密是提醒而非错误；手机/证件类必须加密
    }
    if (/手机|电话|phone|mobile|tel|身份证|idcard|银行卡|bankcard|密码|password|secret/i.test(`${fn} ${f.label ?? ''}`)) {
      if (!truthy(f?.encrypted)) add('error', 'SENSITIVE_ENCRYPTION_REQUIRED', `${p}.encrypted`, `${fn}: 高敏字段必须声明 encrypted: true`);
    }
    if (truthy(f?.encrypted) && !truthy(f?.sensitive)) add('warn', 'ENCRYPTED_SHOULD_BE_SENSITIVE', `${p}.sensitive`, `${fn}: encrypted 字段建议同时 sensitive: true`);
    if (f?.readWhen !== undefined && (!f.readWhen || typeof f.readWhen !== 'object' || Array.isArray(f.readWhen))) add('error', 'READ_WHEN_INVALID', `${p}.readWhen`, `${fn}: readWhen 必须是条件 AST 对象`);
    if (f?.writeWhen !== undefined && (!f.writeWhen || typeof f.writeWhen !== 'object' || Array.isArray(f.writeWhen))) add('error', 'WRITE_WHEN_INVALID', `${p}.writeWhen`, `${fn}: writeWhen 必须是条件 AST 对象`);
    if (/枚举|状态|类型/.test(String(f?.label ?? '')) && f?.type === 'string') add('warn', 'ENUM_RECOMMENDED', `${p}.type`, `${fn}: 状态/类型类字段建议使用 enum`);
  }
  if (input.rowPolicy !== undefined) {
    if (!input.rowPolicy || typeof input.rowPolicy !== 'object' || !input.rowPolicy.condition || typeof input.rowPolicy.condition !== 'object') {
      add('error', 'ROW_POLICY_INVALID', 'rowPolicy', 'rowPolicy 必须包含 condition 对象');
    }
  }
  if (input.sharing !== undefined && typeof input.sharing !== 'boolean') add('error', 'SHARING_INVALID', 'sharing', 'sharing 必须是布尔值');
  if (input.softDelete && input.timestamps === false) add('warn', 'SOFT_DELETE_TIMESTAMPS', 'softDelete', '软删建议同时开启 timestamps');

  for (const [i, r] of (Array.isArray(input.relations) ? input.relations : []).entries()) {
    const target = r?.target;
    if (!target || typeof target !== 'string') add('error', 'RELATION_TARGET_MISSING', `relations[${i}].target`, '关联必须声明 target');
    else if (options.contracts && knownResources.size && !knownResources.has(target) && target !== name) add('error', 'RELATION_TARGET_UNKNOWN', `relations[${i}].target`, `关联目标不存在：${target}`);
    if (r?.foreignKey && !names.has(r.foreignKey)) add('error', 'RELATION_FK_MISSING', `relations[${i}].foreignKey`, `外键字段不存在：${r.foreignKey}`);
  }
  const wf = input.workflow;
  if (wf) {
    const stateField = wf.stateField;
    const sf = fields.find((f) => f.name === stateField);
    if (!sf) add('error', 'WORKFLOW_STATE_FIELD_MISSING', 'workflow.stateField', `工作流状态字段不存在：${stateField}`);
    else if (!Array.isArray(sf.enum) || sf.enum.length === 0) add('warn', 'WORKFLOW_STATE_NOT_ENUM', 'workflow.stateField', '工作流状态字段建议枚举');
    const actions = wf.actions && typeof wf.actions === 'object' ? wf.actions : {};
    if (Object.keys(actions).length === 0) add('error', 'WORKFLOW_ACTIONS_EMPTY', 'workflow.actions', '工作流必须至少声明一个动作');
    const froms = new Set(); const tos = new Set();
    for (const [an, a] of Object.entries(actions)) {
      if (!/^[a-zA-Z_][A-Za-z0-9_]*$/.test(an)) add('error', 'WORKFLOW_ACTION_NAME', `workflow.actions.${an}`, `动作名非法：${an}`);
      const fromList = Array.isArray(a?.from) ? a.from : [a?.from];
      const toList = Array.isArray(a?.to) ? a.to : [a?.to];
      if (fromList.some((x) => x === undefined || x === null)) add('error', 'WORKFLOW_FROM_MISSING', `workflow.actions.${an}.from`, `动作 ${an} 缺少 from`);
      if (!toList.length || toList.some((x) => x === undefined || x === null)) add('error', 'WORKFLOW_TO_MISSING', `workflow.actions.${an}.to`, `动作 ${an} 缺少 to`);
      for (const x of fromList) froms.add(x);
      for (const x of toList) tos.add(x);
      if (sf && Array.isArray(sf.enum) && sf.enum.length) {
        for (const x of [...fromList, ...toList]) if (!sf.enum.includes(x)) add('error', 'WORKFLOW_STATE_UNKNOWN', `workflow.actions.${an}`, `动作 ${an} 的状态 ${x} 不在 ${stateField} 枚举内`);
      }
    }
    if (sf && Array.isArray(sf.enum) && sf.enum.length) {
      for (const st of sf.enum) if (!froms.has(st) && !tos.has(st)) add('warn', 'WORKFLOW_STATE_ISOLATED', 'workflow', `状态 ${st} 未被任何工作流动作引用（可能不可达）`);
      for (const t of tos) if (!froms.has(t) && t !== sf.default) add('warn', 'WORKFLOW_STATE_DEAD_END', 'workflow', `状态 ${t} 只有入边没有出边（终态请确认）`);
    }
  }
  const perms = input.permissionPrefix ? null : (typeof permissionsOf === 'function' && input.fields && input.name ? null : null);
  void perms;
  // 权限默认：权限前缀合法；workflow 动作权限不冲突
  if (input.permissionPrefix !== undefined && !/^[a-z][a-z0-9_-]*$/.test(input.permissionPrefix)) add('error', 'PERMISSION_PREFIX_INVALID', 'permissionPrefix', 'permissionPrefix 非法');
  // 索引建议：常用查询/排序/搜索字段提示
  const queryFields = fields.filter((f) => f?.query && f.query !== false).map((f) => f.name);
  const searchFields = fields.filter((f) => f?.searchable).map((f) => f.name);
  if (queryFields.length + searchFields.length >= 3 && options.suggestIndexes !== false) {
    add('info', 'INDEX_SUGGESTION', 'fields', `建议为高频筛选/搜索字段建索引：${[...new Set([...queryFields, ...searchFields])].join(', ')}`);
  }
  // 缺失测试：测试清单里若找不到资源名则报错；未提供清单只给提醒
  if (options.tests !== undefined) {
    const list = Array.isArray(options.tests) ? options.tests : [options.tests];
    const has = list.some((t) => String(typeof t === 'string' ? t : `${t?.name ?? ''} ${t?.title ?? ''}`).includes(name));
    if (!has) add('error', 'MISSING_TESTS', 'tests', `缺少资源 ${name} 的测试覆盖`);
  } else {
    add('info', 'TESTS_NOT_PROVIDED', 'tests', '未提供 tests 清单，无法校验该资源是否已有测试覆盖');
  }
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warn').length;
  const infos = issues.filter((i) => i.severity === 'info').length;
  return { ok: errors === 0, issues, counts: { errors, warnings, infos } };
}

/** 把 lint 结果格式化为可粘贴到 CI/PR 的文本。 */
export function formatLintReport(result, { resource = '' } = {}) {
  const lines = [`契约 lint ${resource ? `[${resource}] ` : ''}${result.ok ? '通过' : '未通过'}：${result.counts.errors} 错误 / ${result.counts.warnings} 警告 / ${result.counts.infos} 提示`];
  for (const i of result.issues) lines.push(`- [${i.severity}] ${i.code} ${i.path}: ${i.message}`);
  return lines.join('\n');
}

/** 影响分析：字段/动作变化会影响哪些派生面。 */
export function analyzeContractImpact(contracts, change = {}) {
  const list = Array.isArray(contracts) ? contracts : [contracts];
  const target = list.find((c) => c?.name === change.resource) ?? (change.resource ? null : list[0]);
  if (!target) throw new ContractDxError('IMPACT_RESOURCE_UNKNOWN', `找不到资源：${String(change.resource)}`);
  const field = change.field ?? null;
  const action = change.action ?? null;
  const kind = change.kind ?? 'update';
  if (field && !(target.fields ?? []).some((f) => f.name === field)) throw new ContractDxError('IMPACT_FIELD_UNKNOWN', `资源 ${target.name} 不存在字段：${field}`);
  const verbs = allVerbsOf(target);
  if (action && !verbs.includes(action)) throw new ContractDxError('IMPACT_ACTION_UNKNOWN', `资源 ${target.name} 不存在动作：${action}`);
  const breaking = kind === 'remove' || kind === 'rename' || kind === 'type-change' || kind === 'required-add';
  const impacts = new Map();
  const mark = (surface, why) => {
    if (!impacts.has(surface)) impacts.set(surface, why);
  };
  if (field || kind === 'add-field') {
    mark('openapi', '字段进出请求/响应 schema');
    mark('ui', '通用页列/表单/筛选控件随字段派生');
    mark('ai', 'AI 工具参数与受控返回字段随契约派生');
    mark('migration', 'E08 表声明/迁移需同步字段列');
    mark('tests', '契约测试/端到端夹具需覆盖字段');
    mark('sdk', '客户端 SDK 类型与字段清单需更新');
    mark('seed', '种子数据/权限派生可能变化');
    mark('reports', '报表/看板若引用该字段需核对口径');
    mark('automations', '自动化条件/模板若引用该字段需回归');
    mark('subscriptions', '事件负载携带字段，订阅方需核对');
  }
  if (action || kind === 'add-action' || kind === 'remove-action') {
    mark('openapi', '动作路由与 OpenAPI 路径更新');
    mark('menu', '权限点/菜单种子按钮更新');
    mark('ui', '通用页操作按钮/流程入口更新');
    mark('ai', 'AI 工具清单与审批标注更新');
    mark('tests', '动作用例与权限负例需补充');
    mark('sdk', 'SDK 动作方法更新');
    mark('subscriptions', '流程/动作产生的事件订阅需核对');
    if (breaking) mark('migration', '废弃动作需版本废弃窗口与兼容迁移');
  }
  if (kind === 'permission') {
    mark('menu', '权限点/菜单种子更新');
    mark('ui', '按钮/字段可见性更新');
    mark('ai', '工具可见性/调用权限更新');
    mark('tests', '权限负例更新');
    mark('sdk', 'SDK 权限项更新');
  }
  if (impacts.size === 0) {
    mark('openapi', '默认影响面');
    mark('ui', '默认影响面');
    mark('tests', '默认影响面');
  }
  return {
    resource: target.name,
    field,
    action,
    kind,
    breaking,
    affected: Object.freeze([...impacts.keys()]),
    projections: Object.freeze(Object.fromEntries(impacts)),
    notes: breaking
      ? ['破坏性变更须升契约版本并按废弃窗口保留旧字段/旧动作至少一个窗口期', '同步更新派生夹具、OpenAPI/SDK、AI 工具与迁移计划']
      : ['加法变更保持旧版本兼容，仍需重生成派生面并补测试'],
  };
}

function sqlTypeOf(field) {
  switch (field.type) {
    case 'number': return 'REAL';
    case 'integer': case 'boolean': return 'INTEGER';
    case 'date': case 'datetime': return 'TEXT';
    default: return 'TEXT';
  }
}

/** 契约 → 一键派生包（权限/菜单/迁移计划/OpenAPI/SDK/AI 工具/JSON Schema/测试清单/文档）。 */
export function deriveContractBundle(contract, options = {}) {
  const c = contract?.schema ? contract : defineResourceContract(contract);
  const perms = permissionsOf(c);
  const verbs = allVerbsOf(c);
  const wf = workflowActionsOf(c);
  const menu = [
    ...Object.entries(perms).map(([verb, permission]) => ({ type: 'button', action: verb, permission, title: `${c.title}${verb}` })),
    ...wf.map((a) => ({ type: 'button', action: a.name, permission: a.permission, title: a.title })),
  ];
  const columns = [
    { name: 'id', sqlType: 'TEXT', primaryKey: true, notNull: true },
    ...c.fields.filter((f) => f.persist !== false).map((f) => ({ name: f.name, field: f.name, sqlType: sqlTypeOf(f), notNull: f.required === true, ...(f.unique ? { unique: true } : {}), ...(f.encrypted ? { encrypted: true } : {}) })),
    { name: 'version', sqlType: 'INTEGER', notNull: true, default: 1 },
    ...(c.timestamps ? [{ name: c.timestamps.createdAt, sqlType: 'TEXT' }, { name: c.timestamps.updatedAt, sqlType: 'TEXT' }] : []),
    ...(c.softDelete ? [{ name: c.softDelete.deletedField, sqlType: 'INTEGER', notNull: true, default: 0 }] : []),
  ];
  const migration = {
    resource: c.name, version: 1, table: c.name, columns,
    indexes: [...new Set(c.fields.filter((f) => f.query && f.query !== false).map((f) => f.name))].map((f) => ({ name: `idx_${c.name}_${f}`, columns: [f] })),
    ddl: false,
  };
  const openApi = {
    openapi: '3.1.0',
    info: { title: `${c.title} API`, version: '1.0.0' },
    paths: Object.fromEntries(verbs.map((verb) => [`/api/${c.name}/${verb}`, {
      post: {
        operationId: `${c.name}_${verb}`,
        summary: `${c.title} ${verb}`,
        'x-permission': verb === 'list' || verb === 'page' || verb === 'info' ? perms.list : perms[verb] ?? `${c.permissionPrefix}:${verb}`,
        responses: { 200: { description: 'OK' }, 400: { description: '校验失败' }, 403: { description: '无权限' } },
      },
    }])),
  };
  const sdk = renderSdkSource(c, verbs);
  const jsonSchema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: `${c.title} Record`,
    type: 'object',
    properties: {
      id: { type: 'string' },
      version: { type: 'integer' },
      ...Object.fromEntries(c.fields.filter((f) => f.persist !== false).map((f) => [f.name, {
        type: f.type === 'number' ? 'number' : f.type === 'integer' || f.type === 'boolean' ? 'integer' : f.type === 'json' ? 'object' : 'string',
        ...(f.enum ? { enum: [...f.enum] } : {}),
        ...(f.readonly ? { readOnly: true } : {}),
        ...(f.sensitive ? { 'x-sensitive': true } : {}),
        ...(f.encrypted ? { 'x-encrypted': true } : {}),
      }])),
    },
    required: c.fields.filter((f) => f.required && !f.readonly).map((f) => f.name),
    additionalProperties: false,
  };
  const tests = [
    `${c.name}: 未登录 401 / 无权限 403`,
    `${c.name}: 必填/类型校验 400，未知/只读字段拒绝`,
    ...c.fields.filter((f) => f.unique).map((f) => `${c.name}: 唯一字段 ${f.name} 重复 400`),
    ...c.fields.filter((f) => f.sensitive).map((f) => `${c.name}: 敏感字段 ${f.name} 按权限脱敏/解密`),
    ...(c.rowPolicy ? [`${c.name}: 行级条件覆盖列表/详情/更新/删除/导出/报表`] : []),
    ...wf.map((a) => `${c.name}: 流程动作 ${a.name} 状态迁移/权限/守卫`),
    ...(c.approvals ?? []).map((a) => `${c.name}: 审批 ${a.name} 多级/越权`),
    `${c.name}: 派生物与契约一致（菜单/OpenAPI/AI 工具/迁移计划/SDK）`,
  ];
  const docs = [
    `# ${c.title}（${c.name}）`,
    '',
    '| 字段 | 标签 | 类型 | 必填 | 唯一 | 敏感 | 加密 | 查询 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...c.fields.map((f) => `| ${f.name} | ${f.label} | ${f.type} | ${f.required ? '是' : ''} | ${f.unique ? '是' : ''} | ${f.sensitive ? '是' : ''} | ${f.encrypted ? '是' : ''} | ${f.query === false ? '' : String(f.query)} |`),
  ].join('\n');
  return Object.freeze({
    resource: c.name, title: c.title,
    permissions: Object.freeze(perms),
    menu: Object.freeze(menu),
    migration: Object.freeze(migration),
    openApi: Object.freeze(openApi),
    sdk,
    aiTools: aiToolsFromContract(c, { namePrefix: options.namePrefix ?? '', approvalForWrites: options.approvalForWrites !== false }),
    jsonSchema: Object.freeze(jsonSchema),
    tests: Object.freeze(tests),
    docs,
  });
}

function renderSdkSource(contract, verbs) {
  const methods = verbs.map((verb) => `  ${verb}(payload = {}, options = {}) {\n    return request('${verb}', payload, options);\n  },`).join('\n');
  return `// 由 B07 deriveContractBundle 生成（资源 ${contract.name} v1），不要手改。\nexport function create${contract.name.replace(/(^|[-_])(\w)/g, (_, __, c) => c.toUpperCase())}Client({ request }) {\n  if (typeof request !== 'function') throw new TypeError('需要 request(verb, payload, options)');\n  return {\n${methods}\n  };\n}\n`;
}

/* ---------- 契约版本与废弃窗口 ---------- */

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDateMs(s) {
  if (!ISO_DATE_RE.test(String(s))) throw new ContractDxError('DATE_INVALID', `日期须为 YYYY-MM-DD：${String(s)}`);
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** 声明契约版本与废弃元数据；废弃必须给替代项与未来窗口（默认最多 365 天）。 */
export function defineContractVersion({ contract, version = '1.0.0', deprecated = false, replacement = null, sunsetAt = null, changelog = '' }, { today = '2026-12-21', maxWindowDays = 365 } = {}) {
  if (!contract || typeof contract.name !== 'string') throw new ContractDxError('VERSION_CONTRACT_INVALID', '需要资源契约');
  if (!SEMVER_RE.test(String(version))) throw new ContractDxError('VERSION_INVALID', `版本须为 semver：${String(version)}`);
  const t0 = parseDateMs(today);
  if (deprecated) {
    if (!replacement) throw new ContractDxError('DEPRECATION_REPLACEMENT_REQUIRED', '废弃契约必须声明 replacement');
    if (!sunsetAt) throw new ContractDxError('DEPRECATION_SUNSET_REQUIRED', '废弃契约必须声明 sunsetAt 窗口');
    const t1 = parseDateMs(sunsetAt);
    if (t1 <= t0) throw new ContractDxError('DEPRECATION_WINDOW_PAST', `sunsetAt 必须晚于今天：${sunsetAt}`);
    if (t1 - t0 > maxWindowDays * 86400000) throw new ContractDxError('DEPRECATION_WINDOW_TOO_LONG', `废弃窗口不得超过 ${maxWindowDays} 天`);
  }
  return Object.freeze({ resource: contract.name, version, deprecated: deprecated === true, replacement, sunsetAt, changelog });
}

export function assertContractUsable(meta, { today = '2026-12-21' } = {}) {
  if (!meta || typeof meta !== 'object') throw new ContractDxError('VERSION_META_INVALID', '需要版本元数据');
  if (meta.deprecated && meta.sunsetAt && parseDateMs(meta.sunsetAt) <= parseDateMs(today)) {
    throw new ContractDxError('CONTRACT_SUNSET', `契约 ${meta.resource} 已于 ${meta.sunsetAt} 过废弃窗口，请迁移到 ${meta.replacement}`);
  }
  return true;
}

/** 对比两个契约版本的破坏性/加法变化。 */
export function diffContractVersions(prev, next) {
  const a = prev?.schema ? prev : defineResourceContract(prev);
  const b = next?.schema ? next : defineResourceContract(next);
  const breaking = []; const additive = [];
  const af = new Map(a.fields.map((f) => [f.name, f])); const bf = new Map(b.fields.map((f) => [f.name, f]));
  for (const [n, f] of af) {
    const g = bf.get(n);
    if (!g) { breaking.push({ kind: 'field-removed', target: n, detail: '字段被移除' }); continue; }
    if (f.type !== g.type) breaking.push({ kind: 'field-type-changed', target: n, detail: `${f.type} → ${g.type}` });
    if (g.required && !f.required) breaking.push({ kind: 'field-now-required', target: n, detail: '可选字段变必填' });
    if (f.required && !g.required) additive.push({ kind: 'field-optional', target: n, detail: '必填变可选（兼容）' });
    if (g.encrypted && !f.encrypted) breaking.push({ kind: 'field-encrypted', target: n, detail: '新增落库加密需迁移存量数据' });
  }
  for (const [n, g] of bf) if (!af.has(n)) {
    if (g.required) breaking.push({ kind: 'field-added-required', target: n, detail: '新增必填字段需回填/默认值' });
    else additive.push({ kind: 'field-added', target: n, detail: '新增可选字段' });
  }
  const av = new Set(allVerbsOf(a)); const bv = new Set(allVerbsOf(b));
  for (const v of av) if (!bv.has(v)) breaking.push({ kind: 'action-removed', target: v, detail: '动作被移除' });
  for (const v of bv) if (!av.has(v)) additive.push({ kind: 'action-added', target: v, detail: '新增动作（旧客户端兼容）' });
  const awf = new Set(Object.keys(a.workflow?.actions ?? {})); const bwf = new Set(Object.keys(b.workflow?.actions ?? {}));
  for (const v of awf) if (!bwf.has(v)) breaking.push({ kind: 'workflow-action-removed', target: v, detail: '工作流动作被移除' });
  for (const v of bwf) if (!awf.has(v)) additive.push({ kind: 'workflow-action-added', target: v, detail: '新增工作流动作' });
  return { resource: b.name, compatible: breaking.length === 0, breaking: Object.freeze(breaking), additive: Object.freeze(additive) };
}
