/**
 * 信息中枢（登记中枢 004/005）的视图声明（纯 .ts，零 JSX、零框架）。
 *
 * 这里只回答"显示什么"：流水台账与类别表的列/顺序/取值/格式、卡片与详情、登记表单字段。
 * "怎么画"在 frontends/web/react/renderers/view.tsx，页面在 modules/business/registry/。
 * 类别说明是 AI 协作的契约——列与文案都围绕"检索先读类别表"来组织。
 */

import type { FormSpec, ListSpec } from '@kernel/domain/view-spec.ts'
import type { CredentialView } from '../../domain/credential.ts'
import type { LedgerCategoryView, LedgerEntry, LedgerRule, LedgerStatus, Project } from '../../domain/types.ts'
import { dateTimeShort } from '@kernel/domain/format.ts'

/** 流水行 = 条目 + 类别名（服务层按类别 ID 关联得出，展示层不冗余存储） */
export type LedgerRow = LedgerEntry & { categoryName: string }

/** 状态业务文案：缺省 = 无状态（纯留痕，显示占位符） */
export function statusText(status?: LedgerStatus): string {
  if (!status) return '—'
  return status === 'open' ? '待办' : status === 'doing' ? '处理中' : '完成'
}

/** 清理规则的业务文案：视图与页面共用同一份词汇 */
export function ruleText(rule?: LedgerRule): string {
  if (!rule || rule.value <= 0) return '永久保留'
  return rule.kind === 'count' ? `只留最近 ${rule.value} 条` : `只留最近 ${rule.value} 天`
}

export const ledgerList: ListSpec<LedgerRow> = {
  columns: [
    { key: 'at', title: '时间', sortable: true, colWidth: { preset: 'datetime' }, semantic: 'datetime', format: 'dateTime', value: (r) => r.at, sortValue: (r) => r.at },
    { key: 'category', title: '类别', sortable: true, colWidth: { preset: 'name-sm' }, value: (r) => r.categoryName },
    { key: 'subject', title: '主体', sortable: true, colWidth: { preset: 'text-sm' }, muted: true, value: (r) => (r.subject === 'global' ? '—' : r.subject) },
    { key: 'summary', title: '摘要', sortable: true, colWidth: { preset: 'elastic', min: 240 }, value: (r) => r.summary },
    { key: 'status', title: '状态', sortable: true, colWidth: { preset: 'tag-sm' }, align: 'center', semantic: 'enum', tone: (r) => (r.status === 'done' ? 'success' : r.status === 'doing' ? 'brand' : r.status ? 'warn' : 'neutral'), value: (r) => statusText(r.status) },
    { key: 'by', title: '登记者', sortable: true, colWidth: { preset: 'name-sm' }, muted: true, value: (r) => r.by },
  ],
  search: [(r) => r.summary, (r) => r.content, (r) => r.subject, (r) => r.categoryName, (r) => r.by, (r) => statusText(r.status)],
  pageSize: 20,
  minWidth: 880,
  viewOptions: true,
  searchPlaceholder: '搜索流水（摘要 / 内容）',
  emptyText: '暂无流水——先在类别表登记类别（说明必填），再登记流水',
  exportCsv: { filename: 'ledger.csv' },
  facets: [
    { key: 'status', title: '状态', value: (r) => statusText(r.status) },
    { key: 'category', title: '类别', value: (r) => r.categoryName },
  ],
  views: [
    { id: 'all', label: '全部' },
    { id: 'active', label: '未完成', filters: { status: ['open', 'doing'] } },
    { id: 'done', label: '已完成', filters: { status: ['done'] } },
  ],
  card: {
    title: (r) => r.summary,
    subtitle: (r) => `${dateTimeShort(r.at)} · ${r.categoryName}`,
    fields: [
      { label: '登记者', value: (r) => r.by },
      { label: '内容', value: (r) => r.content || '（无正文）' },
    ],
  },
  detail: {
    title: (r) => r.summary,
    subtitle: (r) => `${dateTimeShort(r.at)} · ${r.categoryName} · ${r.by}`,
    fields: [
      { label: '主体', value: (r) => (r.subject === 'global' ? '—（无主体）' : r.subject) },
      { label: '状态', value: (r) => statusText(r.status) },
      { label: '内容', value: (r) => r.content || '（无正文）' },
    ],
  },
}

export const categoriesList: ListSpec<LedgerCategoryView> = {
  columns: [
    { key: 'name', title: '类别', colWidth: { preset: 'name-sm', fit: true }, value: (c) => c.name },
    { key: 'description', title: '说明（存什么、内容怎么写）', colWidth: { preset: 'elastic', min: 260 }, muted: true, value: (c) => c.description },
    { key: 'count', title: '累计', colWidth: { preset: 'amount' }, semantic: 'number', format: 'number', value: (c) => String(c.count), sortValue: (c) => c.count },
    { key: 'rule', title: '清理规则', colWidth: { preset: 'text-md' }, value: (c) => ruleText(c.rule) },
    { key: 'lastAt', title: '最近登记', colWidth: { preset: 'datetime' }, semantic: 'datetime', format: 'dateTime', value: (c) => c.lastAt, sortValue: (c) => c.lastAt },
  ],
  search: [(c) => c.name, (c) => c.description],
  pageSize: 20,
  minWidth: 960,
  viewOptions: true,
  searchPlaceholder: '搜索类别 / 说明',
  emptyText: '暂无类别——类别说明是 AI 协作的入口，写清这类信息存什么、内容按什么约定写',
  exportCsv: { filename: 'ledger-categories.csv' },
  card: {
    title: (c) => c.name,
    subtitle: (c) => ruleText(c.rule),
    fields: [
      { label: '说明', value: (c) => c.description },
      { label: '累计登记', value: (c) => `${c.count} 条` },
    ],
  },
  detail: {
    title: (c) => c.name,
    subtitle: (c) => ruleText(c.rule),
    fields: [
      { label: '说明', value: (c) => c.description },
      { label: '累计登记', value: (c) => `${c.count} 条（清理不回退）` },
      { label: '最近登记', value: (c) => dateTimeShort(c.lastAt) },
    ],
  },
}

/** 登记类别：说明必填 = 协作契约（服务层再校验一次，重名拒绝） */
export const addCategoryForm = {
  title: '登记信息类别',
  description: '类别说明是 AI 协作的契约：写清这类信息存什么、summary / content 按什么约定写，AI 检索与写入前都先读它。',
  submitText: '登记类别',
  fields: [
    { name: 'name', label: '类别名', placeholder: '如：决策 / 部署 / 凭据事件' },
    { name: 'description', label: '类别说明', kind: 'multiline', full: true, placeholder: '存什么信息？summary 一句话写什么？content 放什么、写多细？' },
  ],
} satisfies FormSpec

/** 登记流水：类别从下拉选择（界面天然遵守"类别先行"），subject / content 可留空 */
export const appendLedgerForm = {
  title: '登记一条信息流水',
  description: '流水按登记时间追加、只增不改；类别必须已登记，未知类别会被程序护栏拒绝。',
  submitText: '登记流水',
  fields: [
    { name: 'subject', label: '主体', placeholder: '项目 id / 会话标识，留空 = 全局' },
    { name: 'summary', label: '摘要（一句话）', full: true },
    { name: 'content', label: '内容', kind: 'multiline', full: true, placeholder: '细节、出处、JSON 均可；可留空' },
  ],
} satisfies FormSpec

/** 项目表（驾驶舱第一层）：只列项目身份与仓库地址，纯登记表 */
export const projectsList: ListSpec<Project> = {
  columns: [
    { key: 'name', title: '项目', colWidth: { preset: 'name-md', fit: true }, value: (p) => p.name },
    { key: 'id', title: '标识', colWidth: { preset: 'text-sm' }, semantic: 'code', muted: true, value: (p) => p.id },
    { key: 'summary', title: '简介', colWidth: { preset: 'elastic', min: 200 }, muted: true, value: (p) => p.summary || '—' },
    { key: 'repo', title: '仓库地址', colWidth: { preset: 'text-lg' }, semantic: 'code', muted: true, value: (p) => p.repo || '—' },
  ],
  search: [(p) => p.name, (p) => p.id, (p) => p.summary, (p) => p.repo],
  pageSize: 20,
  minWidth: 960,
  viewOptions: true,
  searchPlaceholder: '搜索项目名 / 标识 / 简介 / 仓库地址',
  emptyText: '暂无项目——先登记项目，再按项目登记方方面面的信息',
  exportCsv: { filename: 'projects.csv' },
  card: {
    title: (p) => p.name,
    subtitle: (p) => p.id,
    fields: [
      { label: '简介', value: (p) => p.summary || '（无）' },
      { label: '仓库地址', value: (p) => p.repo || '—' },
    ],
  },
  detail: {
    title: (p) => p.name,
    subtitle: (p) => p.id,
    fields: [
      { label: '简介', value: (p) => p.summary || '（无）' },
      { label: '仓库地址', value: (p) => p.repo || '—' },
    ],
  },
}

/** 登记项目：名称唯一，id 可留空（驾驶舱发） */
export const createProjectForm = {
  title: '登记项目',
  description: '只登记项目身份和仓库地址：标识、名称、简介、仓库地址。技术栈、启动方式等由仓库里的文档维护，不在这里重复。',
  submitText: '登记项目',
  fields: [
    { name: 'name', label: '项目名称', placeholder: '如：驾驶舱 / 地基' },
    { name: 'id', label: '项目标识（可选，已登记则更新档案）', placeholder: '小写字母/数字/横线，最长 40 位' },
    { name: 'summary', label: '一句话简介', full: true },
    { name: 'repo', label: '仓库地址 *', full: true, placeholder: 'git@github.com:… 或 https://…' },
  ],
} satisfies FormSpec

/** 凭据清单（后台管理·凭据模块）：默认脱敏列出；明文需口令逐条取用并留审计 */
export const credentialsList: ListSpec<CredentialView> = {
  columns: [
    { key: 'name', title: '名称', colWidth: { preset: 'name-md', fit: true }, value: (c) => c.name },
    { key: 'kind', title: '类型', colWidth: { preset: 'name-sm' }, muted: true, value: (c) => c.kind || '—' },
    { key: 'level', title: '级别', colWidth: { preset: 'tag-sm' }, align: 'center', value: (c) => c.level },
    { key: 'state', title: '明文', colWidth: { preset: 'tag-md' }, value: (c) => (c.hint ?? '').startsWith('未存明文') ? '未存明文' : '已存明文' },
    { key: 'fingerprint', title: '指纹', colWidth: { preset: 'elastic', min: 160 }, semantic: 'code', muted: true, value: (c) => c.fingerprint || '—' },
  ],
  search: [(c) => c.name, (c) => c.kind, (c) => c.hint ?? ''],
  pageSize: 20,
  minWidth: 860,
  searchPlaceholder: '搜索凭据名 / 类型 / 说明',
  emptyText: '暂无凭据登记',
  exportCsv: { filename: 'credentials.csv' },
  card: {
    title: (c) => c.name,
    subtitle: (c) => `${c.kind || '—'} · ${c.level}`,
    fields: [{ label: '说明', value: (c) => c.hint || '—' }],
  },
}
