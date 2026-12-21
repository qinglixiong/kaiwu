// 驾驶舱 · 项目服务端（/api 与表单动作都经 C05 宿主分发；数据走 ctx.db 本地文件持久化）
// 权限：D09 策略（ctx.require('write', 分区)）；账号/角色/审计由宿主全局认证服务提供。

const trim = (v) => String(v ?? '').trim();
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
    { id: 'a-2', name: '设计资产快照', projectId: 'p-cockpit', version: 'v0.1.0', kind: '设计', status: '已完成', path: 'skeleton/A_client/A10_design_system', note: '令牌/主题/图标/外观套' },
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
  help: [
    {
      id: 'h-arch-overview', scope: 'architecture', atomId: 'topic-overview', title: '01 总览与落点', order: 1,
      body: '开物把仓库分成三块：skeleton/ 是按层归位的资产地基，projects/ 是交付项目（含产品、演示、验收台，全部按标准项目结构声明），example/ 只保留不可运行的内化证据与映射文档。\n\n资产永远只长在地基里；产品、演示、验收台都长在 projects/ 里；靠根目录 shell.config.mjs 和 启动.mjs 装配在一起、统一入口访问。',
    },
    {
      id: 'h-arch-layering', scope: 'architecture', atomId: 'topic-layering', title: '02 分层与依赖方向', order: 2,
      body: 'skeleton 分 A–J 十个域、83 个层；跨层引用只准走 #a01/#a08 这类 imports 正门，相对路径直达别层 src 会被门禁判红。\n\n依赖单向：projects → skeleton；skeleton 不认识具体项目名（C05 只按目录发现）；项目之间互不引用。',
    },
    {
      id: 'h-arch-composition', scope: 'architecture', atomId: 'topic-composition', title: '03 统一装配与剖面', order: 3,
      body: '开发态 Node 启动时自动扫描 projects/*/project.json，合规目录即项目；页面与 /api 同进程同源，一个地址访问。\n\n交付态由 shell.config.mjs 的 apps 剖面精确挂载项目与分区（如 lab 只挂 business 分区），build 后落 output/<剖面>/。',
    },
    {
      id: 'h-dev-add-project', scope: 'development', atomId: 'topic-new-project', title: '01 新增项目', order: 1,
      body: '在 projects/ 下新建 <id>/ 目录，写入 project.json（id 必须等于目录名）、modules/{business,manage}/<模块>/module.json、pages/<页>/{page.json,view.mjs} 与 server.mjs。\n\n不用登记任何表：重启开发入口即自动发现；要进交付剖面再把它挂进 shell.config.mjs 的 apps.mount。',
    },
    {
      id: 'h-dev-add-page', scope: 'development', atomId: 'topic-new-page', title: '02 新增页面', order: 2,
      body: '在模块的 pages/ 下建目录，放 page.json（title/order/可选 hidden）与 view.mjs（默认导出函数，返回 A01 VNode）。\n\n视图可调用 ctx.db（项目数据仓）、ctx.can/require（D09 权限）与 ctx.auth；表单提交到当前页面 URL，带 _csrf 与 _action。',
    },
    {
      id: 'h-dev-conventions', scope: 'development', atomId: 'topic-conventions', title: '03 依赖与命名约定', order: 3,
      body: '项目内：分区之间不互引；shared/ 不引分区；只通过 #a01/#a02/#a08/#a10/#e04/#d09 等公开面使用地基。\n\n命名：项目 id 用小写英文；模块/页面 id 等于目录名；样式只消费 A10 语义令牌，不写裸色。',
    },
    {
      id: 'h-ops-start', scope: 'operations', atomId: 'topic-start', title: '01 启动与端口', order: 1,
      body: '开发：根目录执行 node 启动.mjs（默认 5173，监听 0.0.0.0 供手机局域网访问）。列项目：node 启动.mjs list；指定剖面：node 启动.mjs cockpit、lab、demo、console；交付构建：node 启动.mjs build cockpit。\n\n全部项目统一同域名访问：驾驶舱与商城前台走应用壳；独立界面项目 admin-demo、admin-scaffold、cooladmin、console 分别挂载在 /admin-demo/、/admin-scaffold/、/cooladmin/、/console/。',
    },
    {
      id: 'h-ops-data', scope: 'operations', atomId: 'topic-data', title: '02 数据与备份', order: 2,
      body: '每个项目的数据在 projects/<项目>/data/*.json，账号与审计在 .local/app-data/auth/。写入走临时文件 + 原子改名，不进 Git。\n\n备份：停服务后拷走这两个目录即可；恢复：放回原位重启。',
    },
    {
      id: 'h-ops-trouble', scope: 'operations', atomId: 'topic-trouble', title: '03 排障', order: 3,
      body: '页面 403：当前角色没有该分区权限 → 用 admin 在 后台管理 › 系统 › 角色与权限 调整。\n\n项目没出现：检查 projects/<id>/project.json 是否存在且 id 等于目录名，运行 node 启动.mjs list 看跳过原因。',
    },
  ],
  settings: [
    { id: 'site', siteName: '开物 · 驾驶舱', brand: 'cockpit', locale: 'zh-CN', announcement: '欢迎使用开物统一装配控制台', maintenance: false },
  ],
};

function audit(ctx, action, detail) {
  ctx.auth.audit({ actor: ctx.user.username, action: `cockpit.${action}`, detail });
}

export default {
  seed,
  actions: {
    'projects.list'({ ctx }) {
      ctx.require('view', 'business');
      return { rows: ctx.db.list('projects') };
    },
    'ledger.list'({ ctx }) {
      ctx.require('view', 'business');
      return { rows: ctx.db.list('ledger') };
    },
    'audit.list'({ ctx }) {
      ctx.require('view', 'manage');
      return { rows: ctx.auth.listAudit() };
    },
    'projects.save'({ ctx, input }) {
      ctx.require('write', 'business');
      const db = ctx.db;
      const name = trim(input.name);
      if (!name) throw new Error('项目名称必填');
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
      audit(ctx, 'projects.save', `${row.name}（${row.id}）`);
      return { message: `项目「${row.name}」已保存` };
    },
    'projects.archive'({ ctx, input }) {
      ctx.require('write', 'business');
      const id = trim(input.id);
      const row = ctx.db.get('projects', id);
      if (!row) throw new Error('项目不存在');
      ctx.db.save('projects', { ...row, id, archived: true });
      audit(ctx, 'projects.archive', `${row.name}（${id}）`);
      return { message: `项目「${row.name}」已归档` };
    },
    'projects.restore'({ ctx, input }) {
      ctx.require('write', 'business');
      const id = trim(input.id);
      const row = ctx.db.get('projects', id);
      if (!row) throw new Error('项目不存在');
      ctx.db.save('projects', { ...row, id, archived: false });
      audit(ctx, 'projects.restore', `${row.name}（${id}）`);
      return { message: `已解除归档：${row.name}` };
    },
    'projects.remove'({ ctx, input }) {
      ctx.require('write', 'business');
      const id = trim(input.id);
      const row = ctx.db.get('projects', id);
      if (!row) throw new Error('项目不存在');
      ctx.db.remove('projects', id);
      audit(ctx, 'projects.remove', `${row.name}（${id}）`);
      return { message: `项目「${row.name}」已删除` };
    },
    'ledger.save'({ ctx, input }) {
      ctx.require('write', 'business');
      const title = trim(input.title);
      if (!title) throw new Error('摘要必填');
      const amount = num(input.amount, NaN);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('金额需为大于 0 的数字');
      const direction = input.direction === '支出' ? '支出' : '收入';
      const projectId = trim(input.projectId);
      if (!projectId || !ctx.db.get('projects', projectId)) throw new Error('请选择有效项目');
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
      audit(ctx, 'ledger.save', `${direction} ${amount} ${title}`);
      return { message: `流水「${row.title}」已保存` };
    },
    'ledger.remove'({ ctx, input }) {
      ctx.require('write', 'business');
      const row = ctx.db.get('ledger', trim(input.id));
      if (!row) throw new Error('流水不存在');
      ctx.db.remove('ledger', trim(input.id));
      audit(ctx, 'ledger.remove', row.title);
      return { message: `流水「${row.title}」已删除` };
    },
    'categories.save'({ ctx, input }) {
      ctx.require('write', 'business');
      const name = trim(input.name);
      if (!name) throw new Error('类别名称必填');
      const old = ctx.db.get('categories', trim(input.id));
      const row = ctx.db.save('categories', {
        id: trim(input.id),
        name,
        description: trim(input.description) || old?.description || '',
        rule: trim(input.rule) || old?.rule || '',
        tone: trim(input.tone) || 'neutral',
        order: num(input.order, 100),
      });
      audit(ctx, 'categories.save', row.name);
      return { message: `类别「${row.name}」已保存` };
    },
    'categories.remove'({ ctx, input }) {
      ctx.require('write', 'business');
      const id = trim(input.id);
      if (ctx.db.list('ledger').some((l) => l.categoryId === id)) throw new Error('该类别仍被流水引用，不能删除');
      const row = ctx.db.get('categories', id);
      if (!row) throw new Error('类别不存在');
      ctx.db.remove('categories', id);
      audit(ctx, 'categories.remove', row.name);
      return { message: `类别「${row.name}」已删除` };
    },
    'artifacts.save'({ ctx, input }) {
      ctx.require('write', 'business');
      const name = trim(input.name);
      if (!name) throw new Error('交付物名称必填');
      const projectId = trim(input.projectId);
      if (!projectId || !ctx.db.get('projects', projectId)) throw new Error('请选择有效项目');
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
      audit(ctx, 'artifacts.save', `${row.name} ${row.version}`);
      return { message: `交付物「${row.name}」已保存` };
    },
    'artifacts.remove'({ ctx, input }) {
      ctx.require('write', 'business');
      const row = ctx.db.get('artifacts', trim(input.id));
      if (!row) throw new Error('交付物不存在');
      ctx.db.remove('artifacts', trim(input.id));
      audit(ctx, 'artifacts.remove', row.name);
      return { message: `交付物「${row.name}」已删除` };
    },
    'accounts.create'({ ctx, input }) {
      ctx.require('write', 'manage');
      const user = ctx.auth.createUser({ username: input.username, name: input.name, role: input.role || 'viewer', password: input.password });
      audit(ctx, 'accounts.create', `${user.username}（${user.role}）`);
      return { message: `账号「${user.username}」已创建` };
    },
    'accounts.toggle'({ ctx, input }) {
      ctx.require('write', 'manage');
      const user = ctx.auth.toggleUser(trim(input.id));
      audit(ctx, 'accounts.toggle', `${user.username} → ${user.active ? '启用' : '停用'}`);
      return { message: `账号「${user.username}」已${user.active ? '启用' : '停用'}` };
    },
    'accounts.role'({ ctx, input }) {
      ctx.require('write', 'manage');
      const user = ctx.auth.setUserRole(trim(input.id), trim(input.role));
      audit(ctx, 'accounts.role', `${user.username} → ${user.role}`);
      return { message: `账号「${user.username}」角色已更新` };
    },
    'accounts.password'({ ctx, input }) {
      ctx.auth.changeOwnPassword(ctx.session, input.current, input.next);
      audit(ctx, 'accounts.password', '修改本人密码');
      return { message: '本人密码已修改' };
    },
    'accounts.reset'({ ctx, input }) {
      ctx.require('write', 'manage');
      ctx.auth.resetOtherPassword(ctx.session, trim(input.userId), input.next);
      audit(ctx, 'accounts.reset', '重置其他账号密码');
      return { message: '账号密码已重置' };
    },
    'roles.save'({ ctx, input }) {
      ctx.require('write', 'manage');
      const role = ctx.auth.saveRole({ id: input.id, name: input.name, description: input.description, permissions: input.permissions });
      audit(ctx, 'roles.save', role.id);
      return { message: `角色「${role.name}」已保存` };
    },
    'roles.remove'({ ctx, input }) {
      ctx.require('write', 'manage');
      ctx.auth.deleteRole(trim(input.id));
      audit(ctx, 'roles.remove', trim(input.id));
      return { message: '角色已删除' };
    },
    'settings.save'({ ctx, input }) {
      ctx.require('write', 'manage');
      ctx.db.save('settings', {
        id: 'site',
        siteName: trim(input.siteName) || '开物 · 驾驶舱',
        brand: trim(input.brand) || 'cockpit',
        locale: trim(input.locale) || 'zh-CN',
        announcement: trim(input.announcement),
        maintenance: input.maintenance === '1',
      });
      audit(ctx, 'settings.save', '更新系统设置');
      return { message: '系统设置已保存' };
    },
  },
};