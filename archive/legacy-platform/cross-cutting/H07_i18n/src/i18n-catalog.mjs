/**
 * H07 国际化 · 多语言目录与键派生（S31，纯函数）。
 * 从契约/菜单/通知/打印模板派生唯一键集合，输出中文/英文默认目录，并支持语言回退与目录差异检测。
 */
import { createI18n } from './i18n.mjs';
import { allVerbsOf, workflowActionsOf } from '#b07';

function keyCells(contract) {
  const out = [];
  out.push({ key: `resource.${contract.name}.title`, zh: contract.title ?? contract.name, en: contract.name });
  for (const f of contract.fields ?? []) {
    out.push({ key: `field.${contract.name}.${f.name}`, zh: f.label ?? f.name, en: f.name });
    for (const v of f.enum ?? []) out.push({ key: `enum.${contract.name}.${f.name}.${v}`, zh: v, en: v });
  }
  for (const verb of allVerbsOf(contract)) out.push({ key: `action.${contract.name}.${verb}`, zh: verb, en: verb });
  for (const a of workflowActionsOf(contract)) out.push({ key: `action.${contract.name}.${a.name}`, zh: a.title ?? a.name, en: a.name });
  return out;
}

/**
 * 从资源契约/菜单/通知/打印模板派生目录。
 * @param {{contracts?: object[], menus?: object[], notifications?: Record<string,string>, prints?: Record<string,string>, messages?: Record<string, Record<string,string>>, fallback?: string}} input
 */
export function deriveI18nCatalog(input = {}) {
  const { contracts = [], menus = [], notifications = {}, prints = {}, messages = {}, fallback = 'zh-CN' } = input;
  const cells = new Map();
  const put = (key, zh, en) => { if (!cells.has(key)) cells.set(key, { zh: zh ?? key, en: en ?? key }); };
  for (const c of contracts) for (const cell of keyCells(c)) put(cell.key, cell.zh, cell.en);
  for (const m of menus) put(`menu.${m.id}`, m.title ?? m.id, m.titleEn ?? m.id);
  for (const [k, v] of Object.entries(notifications)) put(`notify.${k}`, v, k);
  for (const [k, v] of Object.entries(prints)) put(`print.${k}`, v, k);
  put('common.loading', '加载中', 'Loading');
  put('common.empty', '暂无数据', 'No data');
  put('common.confirm', '确认', 'Confirm');
  put('common.cancel', '取消', 'Cancel');
  put('common.retry', '重试', 'Retry');
  put('common.offline', '当前离线，变更将在恢复网络后同步', 'Offline — changes will sync when online');
  put('ai.approvalRequired', '该 AI 写操作需要人工审批后执行', 'This AI write action requires approval');
  put('ai.dryRun', '预览（不会写入）', 'Preview (no changes will be written)');
  put('offline.conflict', '该记录已被其他人修改，请选择保留服务端、使用本地或合并', 'This record changed elsewhere; keep server, use local, or merge');
  const catalogs = { 'zh-CN': {}, en: {} };
  for (const [k, v] of cells) { catalogs['zh-CN'][k] = v.zh; catalogs.en[k] = v.en; }
  for (const [loc, map] of Object.entries(messages)) {
    catalogs[loc] = catalogs[loc] ?? {};
    for (const [k, v] of Object.entries(map)) catalogs[loc][k] = v;
  }
  const keys = [...cells.keys()].sort();
  return Object.freeze({ fallback, supportedLocales: Object.freeze(Object.keys(catalogs)), keys: Object.freeze(keys), catalogs: Object.freeze(catalogs) });
}

/** 归一化请求语言：精确 → 语言前缀 → fallback。 */
export function resolveLocale(requested, supported, fallback = 'zh-CN') {
  const list = Array.isArray(supported) ? supported : Object.keys(supported ?? {});
  const raw = String(requested ?? '').trim();
  if (list.includes(raw)) return raw;
  const lang = raw.split(/[-_]/)[0].toLowerCase();
  const prefix = list.find((l) => String(l).split(/[-_]/)[0].toLowerCase() === lang);
  if (prefix) return prefix;
  if (Array.isArray(supported)) return list.includes(fallback) ? fallback : (list[0] ?? fallback);
  return supported[fallback] ? fallback : (list[0] ?? fallback);
}

/** 校验各语言目录键集合差异（返回缺键/多键，用于门禁）。 */
export function diffCatalogs(catalogs, { base = 'zh-CN' } = {}) {
  const baseKeys = new Set(Object.keys(catalogs[base] ?? {}));
  const report = {};
  for (const [loc, map] of Object.entries(catalogs)) {
    const keys = new Set(Object.keys(map));
    const missing = [...baseKeys].filter((k) => !keys.has(k)).sort();
    const extra = [...keys].filter((k) => !baseKeys.has(k)).sort();
    report[loc] = { missing, extra, ok: missing.length === 0 && extra.length === 0 };
  }
  return report;
}

/** 构建多语言运行时（复用 H07 createI18n 的 CLDR 回退/复数/插值）。 */
export function createI18nRuntime({ catalogs, fallback = 'zh-CN', locale = null, onMissing = null } = {}) {
  const i18n = createI18n({ catalogs, fallback, onMissing });
  let current = locale ?? fallback;
  function setLocale(next) { current = resolveLocale(next, Object.keys(catalogs), fallback); return current; }
  return Object.freeze({
    get locale() { return current; }, setLocale,
    t: (key, opts = {}) => i18n.t(key, { ...opts, locale: opts.locale ?? current }),
    formatNumber: (v, opt) => i18n.formatNumber(v, current, opt),
    formatDate: (v, opt) => i18n.formatDate(v, current, opt),
    supportedLocales: Object.freeze(Object.keys(catalogs)), fallback,
  });
}
