// 驾驶舱 · 项目服务端（/api 与表单动作都经 C05 宿主分发；数据走 ctx.db 本地文件持久化）
// 权限：D09 策略（ctx.require('write', 分区)）；账号/角色/审计由宿主全局认证服务提供。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compositionRoot } from '#platform/host';
const { ActionError, validationError, notFoundError } = compositionRoot;

const trim = (v) => String(v ?? '').trim();
const dataRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shared/data');
const readData = (name) => JSON.parse(fs.readFileSync(path.join(dataRoot, name), 'utf8'));
const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

const seed = {
  projects: [
    { id: 'p-cockpit', name: '驾驶舱', code: 'COCKPIT', owner: '产品组', status: '进行中', progress: 65, summary: '分层底座的主控台：项目、台账、交付物与系统管理。', repo: 'projects/cockpit' },
    { id: 'p-storefront', name: '商城前台', code: 'STOREFRONT', owner: '前台组', status: '进行中', progress: 40, summary: '商品目录与订单列表，验证多项目同壳切换。', repo: 'projects/storefront' },
    { id: 'p-admin', name: 'Scaffold 管理后台', code: 'SCAFFOLD', owner: '后台组', status: '进行中', progress: 70, summary: 'scaffold-master 全量内化演示：CRUD、日志、代码生成与可视化。', repo: 'projects/admin-scaffold' },
  ],
  categories: [
    { id: 'c-rnd', name: '研发', tone: 'info', order: 10 },
    { id: 'c-design', name: '设计', tone: 'neutral', order: 20 },
    { id: 'c-ops', name: '运营', tone: 'warning', order: 30 },
    { id: 'c-buy', name: '采购', tone: 'success', order: 40 },
  ],
  ledger: [
    { id: 'l-1', date: '2026-12-01', projectId: 'p-cockpit', categoryId: 'c-rnd', direction: '收入', amount: 12000, title: '底座首期内核交付', note: '合同一期' },
    { id: 'l-2', date: '2026-12-03', projectId: 'p-cockpit', categoryId: 'c-design', direction: '支出', amount: 3200, title: '设计令牌整理', note: '按页结算' },
    { id: 'l-3', date: '2026-12-08', projectId: 'p-storefront', categoryId: 'c-ops', direction: '收入', amount: 5600, title: '商城试用环境开通', note: '' },
    { id: 'l-4', date: '2026-12-10', projectId: 'p-storefront', categoryId: 'c-rnd', direction: '支出', amount: 1500, title: '商城接口适配', note: '数据源适配器' },
    { id: 'l-5', date: '2026-12-15', projectId: 'p-admin', categoryId: 'c-buy', direction: '支出', amount: 890, title: '脚手架授权采购', note: '' },
  ],
  artifacts: [
    { id: 'a-1', name: '统一装配运行时', projectId: 'p-cockpit', version: 'v0.1.0', kind: '交付包', status: '已发布', path: 'output/cockpit', note: 'node server.mjs 一条命令运行' },
    { id: 'a-2', name: '设计资产快照', projectId: 'p-cockpit', version: 'v0.1.0', kind: '设计', status: '已完成', path: 'platform/design-system/A10_design_system', note: '令牌/主题/图标/外观套' },
    { id: 'a-3', name: '商城前台页面', projectId: 'p-storefront', version: 'v0.1.0', kind: '页面', status: '草稿', path: 'projects/storefront', note: '商品目录 + 订单列表' },
    { id: 'a-4', name: '后台能力清单', projectId: 'p-admin', version: 'v0.1.0', kind: '项目', status: '已完成', path: 'projects/admin-scaffold', note: '标准项目结构（独立界面）' },
  ],
  services: [
    { id: 's-file', name: '本地文件存储（E04）', kind: '数据', status: '正常', note: 'projects/*/data 原子写 JSON，不进 Git' },
    { id: 's-auth', name: '认证与会话（F04 原语）', kind: '认证', status: '正常', note: 'scrypt 口令哈希 + HttpOnly 会话 Cookie' },
    { id: 's-policy', name: '权限策略内核（D09）', kind: '权限', status: '正常', note: '角色 → 分区动作策略，带通配与默认拒绝' },
    { id: 's-host', name: '应用宿主（C05）', kind: '运行时', status: '正常', note: '项目发现 + 剖面挂载 + SSR 页面 + /api' },
    { id: 's-design', name: '设计令牌与外观（A10）', kind: '呈现', status: '正常', note: '主题 cockpit，可改 shell.config.mjs 一行切换' },
  ],
  'design-assets': readData('design-assets.json'),
  help: readData('help-topics.json'),
  settings: [
    { id: 'site', siteName: '开物 · 驾驶舱', brand: 'cockpit', locale: 'zh-CN', announcement: '欢迎使用开物统一装配控制台', maintenance: false },
  ],
};


export default {
  seed,
  actions: {
    'projects.list': {
      require: ['view', 'business'],
      run({ ctx }) {
      ctx.require('view', 'business');
      return { rows: ctx.db.list('projects') };
    } },
    'ledger.list': {
      require: ['view', 'business'],
      run({ ctx }) {
      ctx.require('view', 'business');
      return { rows: ctx.db.list('ledger') };
    } },
    'audit.list': {
      require: ['view', 'manage'],
      run({ ctx }) {
      ctx.require('view', 'manage');
      return { rows: ctx.auth.listAudit() };
    } },
    'projects.save': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const db = ctx.db;
      const name = trim(input.name);
      if (!name) throw validationError('项目名称必填');
      const id = trim(input.id);
      const progress = clamp(num(input.progress, 0), 0, 100);
      const existing = id ? db.get('projects', id) : null;
      const code = trim(input.code) || `PRJ-${Date.now().toString(36).toUpperCase()}`;
      const row = db.save('projects', {
        ...(existing ?? {}),
        id,
        name,
        code,
        owner: trim(input.owner),
        status: trim(input.status) || '规划中',
        progress,
        summary: trim(input.summary),
        repo: trim(input.repo),
      });
      ctx.audit('projects.save', `${row.name}（${row.id}）`);
      return { message: `项目「${row.name}」已保存` };
    } },
    'projects.archive': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const id = trim(input.id);
      const row = ctx.db.get('projects', id);
      if (!row) throw notFoundError('项目不存在');
      ctx.db.save('projects', { ...row, id, archived: true });
      ctx.audit('projects.archive', `${row.name}（${id}）`);
      return { message: `项目「${row.name}」已归档` };
    } },
    'projects.restore': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const id = trim(input.id);
      const row = ctx.db.get('projects', id);
      if (!row) throw notFoundError('项目不存在');
      ctx.db.save('projects', { ...row, id, archived: false });
      ctx.audit('projects.restore', `${row.name}（${id}）`);
      return { message: `已解除归档：${row.name}` };
    } },
    'projects.remove': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const id = trim(input.id);
      const row = ctx.db.get('projects', id);
      if (!row) throw notFoundError('项目不存在');
      ctx.db.remove('projects', id);
      ctx.audit('projects.remove', `${row.name}（${id}）`);
      return { message: `项目「${row.name}」已删除` };
    } },
    'ledger.save': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const title = trim(input.title);
      if (!title) throw validationError('摘要必填');
      const amount = num(input.amount, NaN);
      if (!Number.isFinite(amount) || amount <= 0) throw validationError('金额需为大于 0 的数字');
      const direction = input.direction === '支出' ? '支出' : '收入';
      const projectId = trim(input.projectId);
      if (!projectId || !ctx.db.get('projects', projectId)) throw validationError('请选择有效项目');
      const categoryId = trim(input.categoryId);
      const date = trim(input.date) || new Date().toISOString().slice(0, 10);
      const row = ctx.db.save('ledger', {
        id: trim(input.id),
        date,
        projectId,
        categoryId,
        direction,
        amount: Math.round(amount * 100) / 100,
        title,
        note: trim(input.note),
      });
      ctx.audit('ledger.save', `${direction} ${amount} ${title}`);
      return { message: `流水「${row.title}」已保存` };
    } },
    'ledger.remove': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const row = ctx.db.get('ledger', trim(input.id));
      if (!row) throw notFoundError('流水不存在');
      ctx.db.remove('ledger', trim(input.id));
      ctx.audit('ledger.remove', row.title);
      return { message: `流水「${row.title}」已删除` };
    } },
    'categories.save': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const name = trim(input.name);
      if (!name) throw validationError('类别名称必填');
      const old = ctx.db.get('categories', trim(input.id));
      const row = ctx.db.save('categories', {
        id: trim(input.id),
        name,
        description: trim(input.description) || old?.description || '',
        rule: trim(input.rule) || old?.rule || '',
        tone: trim(input.tone) || 'neutral',
        order: num(input.order, 100),
      });
      ctx.audit('categories.save', row.name);
      return { message: `类别「${row.name}」已保存` };
    } },
    'categories.remove': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const id = trim(input.id);
      if (ctx.db.list('ledger').some((l) => l.categoryId === id)) throw new ActionError('CONFLICT', '该类别仍被流水引用，不能删除');
      const row = ctx.db.get('categories', id);
      if (!row) throw notFoundError('类别不存在');
      ctx.db.remove('categories', id);
      ctx.audit('categories.remove', row.name);
      return { message: `类别「${row.name}」已删除` };
    } },
    'artifacts.save': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const name = trim(input.name);
      if (!name) throw validationError('交付物名称必填');
      const projectId = trim(input.projectId);
      if (!projectId || !ctx.db.get('projects', projectId)) throw validationError('请选择有效项目');
      const row = ctx.db.save('artifacts', {
        id: trim(input.id),
        name,
        projectId,
        version: trim(input.version) || 'v0.1.0',
        kind: trim(input.kind) || '交付包',
        status: trim(input.status) || '草稿',
        path: trim(input.path),
        note: trim(input.note),
      });
      ctx.audit('artifacts.save', `${row.name} ${row.version}`);
      return { message: `交付物「${row.name}」已保存` };
    } },
    'artifacts.remove': {
      require: ['write', 'business'],
      run({ ctx, input }) {
      ctx.require('write', 'business');
      const row = ctx.db.get('artifacts', trim(input.id));
      if (!row) throw notFoundError('交付物不存在');
      ctx.db.remove('artifacts', trim(input.id));
      ctx.audit('artifacts.remove', row.name);
      return { message: `交付物「${row.name}」已删除` };
    } },
    'accounts.create': {
      require: ['write', 'manage'],
      run({ ctx, input }) {
      ctx.require('write', 'manage');
      const user = ctx.auth.createUser({ username: input.username, name: input.name, role: input.role || 'viewer', password: input.password });
      ctx.audit('accounts.create', `${user.username}（${user.role}）`);
      return { message: `账号「${user.username}」已创建` };
    } },
    'accounts.toggle': {
      require: ['write', 'manage'],
      run({ ctx, input }) {
      ctx.require('write', 'manage');
      const user = ctx.auth.toggleUser(trim(input.id));
      ctx.audit('accounts.toggle', `${user.username} → ${user.active ? '启用' : '停用'}`);
      return { message: `账号「${user.username}」已${user.active ? '启用' : '停用'}` };
    } },
    'accounts.role': {
      require: ['write', 'manage'],
      run({ ctx, input }) {
      ctx.require('write', 'manage');
      const user = ctx.auth.setUserRole(trim(input.id), trim(input.role));
      ctx.audit('accounts.role', `${user.username} → ${user.role}`);
      return { message: `账号「${user.username}」角色已更新` };
    } },
    'accounts.password': {
      self: true,
      run({ ctx, input }) {
      ctx.auth.changeOwnPassword(ctx.session, input.current, input.next);
      ctx.audit('accounts.password', '修改本人密码');
      return { message: '本人密码已修改' };
    } },
    'accounts.reset': {
      require: ['write', 'manage'],
      run({ ctx, input }) {
      ctx.require('write', 'manage');
      ctx.auth.resetOtherPassword(ctx.session, trim(input.userId), input.next);
      ctx.audit('accounts.reset', '重置其他账号密码');
      return { message: '账号密码已重置' };
    } },
    'roles.save': {
      require: ['write', 'manage'],
      run({ ctx, input }) {
      ctx.require('write', 'manage');
      const role = ctx.auth.saveRole({ id: input.id, name: input.name, description: input.description, permissions: input.permissions });
      ctx.audit('roles.save', role.id);
      return { message: `角色「${role.name}」已保存` };
    } },
    'roles.remove': {
      require: ['write', 'manage'],
      run({ ctx, input }) {
      ctx.require('write', 'manage');
      ctx.auth.deleteRole(trim(input.id));
      ctx.audit('roles.remove', trim(input.id));
      return { message: '角色已删除' };
    } },
    'settings.save': {
      require: ['write', 'manage'],
      run({ ctx, input }) {
      ctx.require('write', 'manage');
      ctx.db.save('settings', {
        id: 'site',
        siteName: trim(input.siteName) || '开物 · 驾驶舱',
        brand: trim(input.brand) || 'cockpit',
        locale: trim(input.locale) || 'zh-CN',
        announcement: trim(input.announcement),
        maintenance: input.maintenance === '1',
      });
      ctx.audit('settings.save', '更新系统设置');
      return { message: '系统设置已保存' };
    } },
  },
};
