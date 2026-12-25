/**
 * 扩展管理域（core.ts 同级模块）：字典、参数、监控日志、代码生成与工作台。
 * 由 core.ts 注入 mutable 状态与审计/ID/时间 helper，保持职责边界与单文件粒度上限。
 */
import { filterByScope } from './data-scope.ts';
import * as domainService from './domain-service.ts';
const { tableRow, columnRow, renderFiles, preview: codegenPreview, filterOperLogs, filterLoginLogs, operStats, loginStats, loginHeatmap, operTimeline, validate, required, guardDictTypeUnique, guardConfigKeyUnique } = domainService;
import { paginate, operLogsCsv, loginLogsCsv } from './log-view.ts';
import { GEN_DB_TABLES, GEN_DB_COLUMNS } from './seed.ts';
import type { CoreExtensionsContext, AuditUser, SessionUser, DictTypeInput, DictDataInput, ConfigInput, ConfigUpdateInput, GenTableUpdateInput } from './types.d.ts';

export function createCoreExtensions(ctx: CoreExtensionsContext) {
  const {
    users, roles, depts, menus, roleMenu, dictTypes, dictData, configs, operLogs, loginLogs,
    genTables, genColumns, audited, nextId, nowStr, deptName, roleNames, scopeOf,
    roleIdsOf, roleCodesOf, visibleMenus, alertThreshold,
  } = ctx;

  return {
    /* ── 字典 CRUD ── */
    dictTypes: () => dictTypes.map((d) => ({ ...d })),
    dictData: (type?: string | null) => dictData.filter((d) => !type || d.type === type).map((d) => ({ ...d })),
    createDictType(user: AuditUser, p: DictTypeInput) {
      return audited(user, '字典管理', '新增', 'POST', '/api/system/dict/types', () => {
        const errs = validate(p, { name: [required('请输入字典名称')], type: [required('请输入字典类型')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const g = guardDictTypeUnique(dictTypes, p.type.trim());
        if (g) throw new Error(g);
        const id = nextId('dictType');
        dictTypes.push({ id, name: p.name.trim(), type: p.type.trim(), status: p.status ?? 1 });
        return { id };
      });
    },
    removeDictType(user: AuditUser, id: unknown) {
      return audited(user, '字典管理', '删除', 'DELETE', `/api/system/dict/types/${id}`, () => {
        const t = dictTypes.find((x) => x.id === Number(id));
        if (!t) throw new Error('字典类型不存在');
        dictTypes.splice(dictTypes.indexOf(t), 1);
        for (let i = dictData.length - 1; i >= 0; i--) { const item = dictData[i]; if (item && item.type === t.type) dictData.splice(i, 1); }
        return { ok: true };
      });
    },
    createDictData(user: AuditUser, p: DictDataInput) {
      return audited(user, '字典管理', '新增', 'POST', '/api/system/dict/data', () => {
        const errs = validate(p, { type: [required('请选择字典类型')], label: [required('请输入数据标签')], value: [required('请输入数据键值')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const id = nextId('dictData');
        dictData.push({ id, type: p.type, label: p.label.trim(), value: String(p.value), sort: p.sort ?? dictData.length + 1, status: p.status ?? 1, tone: p.tone || 'neutral', isDefault: p.isDefault ?? 0 });
        return { id };
      });
    },
    removeDictData(user: AuditUser, id: unknown) {
      return audited(user, '字典管理', '删除', 'DELETE', `/api/system/dict/data/${id}`, () => {
        const d = dictData.find((x) => x.id === Number(id));
        if (!d) throw new Error('字典数据不存在');
        dictData.splice(dictData.indexOf(d), 1);
        return { ok: true };
      });
    },

    /* ── 参数 CRUD ── */
    configs: () => configs.map((c) => ({ ...c })),
    createConfig(user: AuditUser, p: ConfigInput) {
      return audited(user, '参数配置', '新增', 'POST', '/api/system/configs', () => {
        const errs = validate(p, { name: [required('请输入参数名称')], key: [required('请输入参数键名')], value: [required('请输入参数键值')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const g = guardConfigKeyUnique(configs, p.key.trim());
        if (g) throw new Error(g);
        const id = nextId('config');
        configs.push({ id, name: p.name.trim(), key: p.key.trim(), value: String(p.value), type: p.type || 'N', builtin: 0 });
        return { id };
      });
    },
    updateConfig(user: AuditUser, id: unknown, p: ConfigUpdateInput) {
      return audited(user, '参数配置', '编辑', 'PUT', `/api/system/configs/${id}`, () => {
        const c = configs.find((x) => x.id === Number(id));
        if (!c) throw new Error('参数不存在');
        Object.assign(c, { name: p.name ?? c.name, value: p.value != null ? String(p.value) : c.value, type: p.type ?? c.type });
        return { id: c.id };
      });
    },
    removeConfig(user: AuditUser, id: unknown) {
      return audited(user, '参数配置', '删除', 'DELETE', `/api/system/configs/${id}`, () => {
        const c = configs.find((x) => x.id === Number(id));
        if (!c) throw new Error('参数不存在');
        if (c.builtin === 1) throw new Error('内置参数不允许删除');
        configs.splice(configs.indexOf(c), 1);
        return { ok: true };
      });
    },

    /* ── 监控日志 ── */
    operLogs: (query?: Record<string, unknown>) => paginate(filterOperLogs(operLogs, query), query),
    loginLogs: (query?: Record<string, unknown>) => paginate(filterLoginLogs(loginLogs, query), query),
    operStats: (range?: unknown) => operStats(operLogs, { range, now: nowStr() }),
    loginStats: (range?: unknown) => loginStats(loginLogs, { range, now: nowStr() }),
    loginHeatmap: (days?: unknown) => loginHeatmap(loginLogs, { days, now: nowStr(), threshold: alertThreshold() }),
    operTimeline: (date?: unknown) => operTimeline(operLogs, { date, now: nowStr() }),
    exportOperLogs: (query?: Record<string, unknown>) => operLogsCsv(filterOperLogs(operLogs, query)),
    exportLoginLogs: (query?: Record<string, unknown>) => loginLogsCsv(filterLoginLogs(loginLogs, query)),
    deleteOperLog(user: AuditUser, id: unknown) {
      return audited(user, '操作日志', '删除', 'DELETE', `/api/monitor/oper-logs/${id}`, () => {
        const i = operLogs.findIndex((x) => x.id === Number(id));
        if (i < 0) throw new Error('操作日志不存在');
        operLogs.splice(i, 1); return { ok: true };
      });
    },
    clearOperLogs(user: AuditUser) { return audited(user, '操作日志', '删除', 'DELETE', '/api/monitor/oper-logs', () => { operLogs.length = 0; return { ok: true }; }); },
    deleteLoginLog(user: AuditUser, id: unknown) {
      return audited(user, '登录日志', '删除', 'DELETE', `/api/monitor/login-logs/${id}`, () => {
        const i = loginLogs.findIndex((x) => x.id === Number(id));
        if (i < 0) throw new Error('登录日志不存在');
        loginLogs.splice(i, 1); return { ok: true };
      });
    },
    clearLoginLogs(user: AuditUser) { return audited(user, '登录日志', '删除', 'DELETE', '/api/monitor/login-logs', () => { loginLogs.length = 0; return { ok: true }; }); },

    /* ── 代码生成器 ── */
    genTables(keyword?: unknown) {
      const kw = String(keyword || '').toLowerCase();
      return genTables.filter((t) => !kw || t.tableName.toLowerCase().includes(kw) || String(t.tableComment).toLowerCase().includes(kw));
    },
    genImportable(keyword?: unknown) {
      const kw = String(keyword || '').toLowerCase();
      const imported = new Set(genTables.map((t) => t.tableName));
      return GEN_DB_TABLES.filter((t) => !imported.has(t.tableName) && (!kw || t.tableName.toLowerCase().includes(kw) || t.tableComment.toLowerCase().includes(kw)))
        .map((t) => ({ ...t, imported: false }));
    },
    genImport(user: AuditUser, tableNames: unknown) {
      return audited(user, '代码生成', '导入', 'POST', '/api/tool/gen/import', () => {
        if (!Array.isArray(tableNames) || !tableNames.length) throw new Error('请选择要导入的数据库表');
        const ids = [];
        for (const name of tableNames) {
          const existing = genTables.find((t) => t.tableName === name);
          if (existing) { ids.push(existing.id); continue; }
          const dbTable = GEN_DB_TABLES.find((t) => t.tableName === name);
          if (!dbTable) throw new Error(`数据库表不存在：${name}`);
          const row = tableRow(dbTable);
          const id = nextId('genTable');
          genTables.push({ id, ...row, synced: 1 });
          (GEN_DB_COLUMNS[name] || []).forEach((c) => genColumns.push({ id: nextId('genColumn'), ...columnRow(id, c) }));
          ids.push(id);
        }
        return { imported: ids.length, ids };
      });
    },
    genColumns: (tableId?: unknown) => genColumns.filter((c) => c.tableId === Number(tableId)),
    genPreview(tableId?: unknown) {
      const t = genTables.find((x) => x.id === Number(tableId));
      if (!t) throw new Error('代码生成表不存在');
      return codegenPreview(t, genColumns.filter((c) => c.tableId === t.id));
    },
    genUpdateTable(user: AuditUser, id: unknown, p: GenTableUpdateInput) {
      return audited(user, '代码生成', '编辑', 'PUT', `/api/tool/gen/tables/${id}`, () => {
        const t = genTables.find((x) => x.id === Number(id));
        if (!t) throw new Error('代码生成表不存在');
        if (p.tableComment != null) t.tableComment = p.tableComment;
        if (p.synced != null) t.synced = p.synced ? 1 : 0;
        return { id: t.id };
      });
    },
    genFiles(tableId?: unknown) {
      const t = genTables.find((x) => x.id === Number(tableId));
      if (!t) throw new Error('代码生成表不存在');
      return renderFiles(t, genColumns.filter((c) => c.tableId === t.id));
    },

    /* ── 工作台 ── */
    dashboard(user: SessionUser) {
      const scope = scopeOf(user);
      const os = operStats(operLogs, { range: '24h', now: nowStr() });
      const ls = loginStats(loginLogs, { range: '24h', now: nowStr() });
      return {
        nickname: user.nickname, roleName: roleNames(user.id), deptName: deptName(user.deptId),
        dataScope: scope.allScope ? 'ALL' : (scope.deptIds.length ? `部门[${scope.deptIds.join(',')}]＋本人` : '仅本人'),
        visibleUserCount: filterByScope(users, scope).length, totalUsers: users.length,
        menuCount: visibleMenus({ roleIds: roleIdsOf(user.id), menus, roleMenus: roleMenu, roleCodes: roleCodesOf(user.id) }).length,
        oper24h: os.total, operFailed: os.failed, login24h: ls.total, loginFailed: ls.failed,
        roleCount: roles.length, deptCount: depts.length,
      };
    },
  };
}
