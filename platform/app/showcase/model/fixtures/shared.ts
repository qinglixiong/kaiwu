/**
 * 跨族共用的演示信息架构。
 *
 * 同一套布局在多个族里出现时（`ant-pro` 在 region-2/3/4、`vs-code` 在 region-3/4/5/6 都有），
 * 它们是同一套布局的不同几何，装的内容就该是同一份——一份声明放这里，各族不复制，
 * 某个族确实需要不同语汇时才在该族文件里用 `族:档` 整份覆盖。
 *
 * 契约见 ../layout-fixtures.ts 的 LayoutFixture。
 */

import type { LayoutFixture } from '../layout-fixtures.ts';

export const fixtures: Readonly<Record<string, LayoutFixture>> = {
  'ant-pro': {
    product: '开物经营后台',
    account: '业务 · 李建华',
    sections: [
      {
        id: 'console',
        label: '经营台',
        items: [
          { id: 'dashboard', label: '仪表盘', icon: 'layout-grid', active: true, children: [
            { id: 'dashboard.sales', label: '销售总览', icon: 'chart-column' },
            { id: 'dashboard.todo', label: '待办提醒', icon: 'bell' },
            { id: 'dashboard.channel', label: '渠道动态', icon: 'layers' },
          ] },
          { id: 'leads', label: '销售线索', icon: 'users' },
          { id: 'projects', label: '工程项目', icon: 'briefcase' },
          { id: 'quotes', label: '报价台账', icon: 'tag' },
          { id: 'inventory', label: '库存采购', icon: 'warehouse' },
          { id: 'finance', label: '财务结算', icon: 'wallet' },
        ],
      },
    ],
    tabs: [
      { id: 'dashboard', title: '仪表盘', icon: 'layout-grid', active: true },
      { id: 'leads', title: '销售线索', icon: 'users' },
      { id: 'projects', title: '工程项目', icon: 'briefcase' },
      { id: 'quotes', title: '报价台账', icon: 'tag' },
    ],
    title: '经营仪表盘',
    rows: [
      { name: '报价单 Q-20270102-06', state: '待审批', updated: '今天 10:24' },
      { name: '工程「滨河公馆二期」', state: '进行中', updated: '今天 09:51' },
      { name: 'SKU 轻钢龙骨 50 系', state: '库存偏低', updated: '昨天 21:08' },
      { name: '12 月供应商对账', state: '已结算', updated: '昨天 17:36' },
    ],
    status: [
      { label: '数据快照', detail: '今天 11:00 整点', icon: 'refresh-cw' },
      { label: '生产环境', detail: 'cn-hangzhou', icon: 'layers' },
    ],
  },

  // 团队项目空间：迭代看板 / 问题清单 / 团队文档（Atlassian 产品族信息架构）。,
  'atlassian': {
    product: 'Phoenix 项目空间',
    account: '产品组 · 陈曦',
    sections: [
      {
        id: 'project',
        label: '项目导航',
        items: [
          { id: 'board', label: '迭代看板', icon: 'kanban', active: true, children: [
            { id: 'board.sprints', label: '当前迭代', icon: 'list-todo' },
            { id: 'board.issues', label: '问题清单', icon: 'circle-help' },
            { id: 'board.roadmap', label: '路线图', icon: 'route' },
          ] },
          { id: 'my-tasks', label: '我的任务', icon: 'user-round' },
          { id: 'teams', label: '团队空间', icon: 'users' },
          { id: 'docs', label: '文档知识库', icon: 'book-open' },
          { id: 'reports', label: '团队报表', icon: 'chart-column' },
        ],
      },
    ],
    tabs: [
      { id: 'board', title: '迭代看板', icon: 'kanban', active: true },
      { id: 'my-tasks', title: '我的任务', icon: 'user-round' },
      { id: 'issues', title: '问题清单', icon: 'circle-help' },
      { id: 'teams', title: '团队空间', icon: 'users' },
    ],
    title: '迭代看板 · 2027-01 第二周',
    rows: [
      { name: '史诗「外壳生产级验收」', state: '进行中', updated: '今天 10:12' },
      { name: '任务「抽屉移动端收起」', state: '待评审', updated: '今天 09:40' },
      { name: '缺陷「页签宽度溢出」', state: '待修复', updated: '昨天 18:22' },
      { name: '任务「令牌外观核对」', state: '已完成', updated: '昨天 15:57' },
    ],
    status: [
      { label: '迭代进度', detail: '6 / 14 项完成', icon: 'circle-check' },
      { label: '在线成员', detail: '产品组 6 人', icon: 'users' },
    ],
  },

  // 仓库与代码评审：文件树 / 提交 / 合并请求 / Issue（GitHub Primer 信息架构）。,
  'carbon': {
    product: '开物内控平台',
    account: '审计员 · 赵岚',
    sections: [
      {
        id: 'resources',
        label: '内控中心',
        items: [
          { id: 'inventory', label: '资源台账', icon: 'server', active: true, children: [
            { id: 'inventory.compute', label: '计算实例', icon: 'database' },
            { id: 'inventory.capacity', label: '存储容量', icon: 'gauge' },
            { id: 'inventory.access', label: '账户权限', icon: 'shield-check' },
          ] },
          { id: 'audit', label: '审计日志', icon: 'scroll-text' },
          { id: 'compliance', label: '合规检查', icon: 'shield-check' },
          { id: 'capacity', label: '容量规划', icon: 'archive' },
          { id: 'policy', label: '策略审批', icon: 'sliders' },
        ],
      },
    ],
    tabs: [
      { id: 'inventory', title: '资源台账', icon: 'server', active: true },
      { id: 'audit', title: '审计日志', icon: 'scroll-text' },
      { id: 'compliance', title: '合规检查', icon: 'shield-check' },
      { id: 'capacity', title: '容量规划', icon: 'archive' },
    ],
    title: '资源台账 · 容量视图',
    rows: [
      { name: '应用节点 prod-7c2', state: '运行正常', updated: '今天 10:30' },
      { name: '审计事件 2027-01-02 登录', state: '已归档', updated: '今天 08:12' },
      { name: '合规项 跨区访问留痕', state: '已通过', updated: '昨天 22:03' },
      { name: '存储池华东-1', state: '容量 78% 需扩容', updated: '昨天 18:37' },
    ],
    status: [
      { label: '审计基线', detail: 'v3.2 已生效', icon: 'shield-check' },
      { label: '当日事件', detail: '214 条已校验', icon: 'scroll-text' },
    ],
  },

  // 移动端信息流：底部导航 首页 / 发现 / 消息 / 我的（Material 底栏导航语汇）。,
  'github': {
    product: 'kaiwu/shell-layout',
    account: '开发者 · 周航',
    sections: [
      {
        id: 'repo',
        label: '仓库',
        items: [
          { id: 'code', label: '代码文件', icon: 'code', active: true, children: [
            { id: 'code.tree', label: '文件树', icon: 'folder-tree' },
            { id: 'code.commits', label: '提交记录', icon: 'git-commit' },
            { id: 'code.branches', label: '分支列表', icon: 'git-branch' },
          ] },
          { id: 'pull-requests', label: '合并请求', icon: 'git-pull-request' },
          { id: 'issues', label: '问题列表', icon: 'circle-question-mark' },
          { id: 'releases', label: '发布版本', icon: 'tag' },
          { id: 'insights', label: '仓库动态', icon: 'star' },
        ],
      },
    ],
    tabs: [
      { id: 'code', title: '代码', icon: 'code', active: true },
      { id: 'pull-requests', title: '合并请求', icon: 'git-pull-request' },
      { id: 'issues', title: 'Issues', icon: 'circle-question-mark' },
      { id: 'releases', title: '发布', icon: 'tag' },
    ],
    title: 'main 分支 · 布局契约',
    rows: [
      { name: '提交 3f91ac2', state: '升级布局契约到 v3', updated: '今天 09:58' },
      { name: 'PR #407 生产级外壳布局', state: '待合并', updated: '今天 09:31' },
      { name: 'Issue #398 窄档侧栏收起宽度', state: '待处理', updated: '昨天 20:14' },
      { name: 'Release v0.10.2', state: '已发布', updated: '昨天 16:45' },
    ],
    status: [
      { label: '当前分支', detail: 'main', icon: 'git-branch' },
      { label: '最近提交', detail: '3f91ac2 刚刚', icon: 'refresh-cw' },
    ],
  },

  // 研发冲刺：待办列表 / 冲刺看板 / 缺陷墙（Jira 迭代跟踪信息架构）。,
  'jira': {
    product: '鲲鹏 · 研发迭代',
    account: '经办人 · 林悦',
    sections: [
      {
        id: 'sprint',
        label: '迭代规划',
        items: [
          { id: 'backlog', label: '待办列表', icon: 'list-checks', active: true, children: [
            { id: 'backlog.board', label: '冲刺看板', icon: 'columns-3' },
            { id: 'backlog.bugs', label: '缺陷墙', icon: 'bug' },
            { id: 'backlog.filters', label: '我的筛选器', icon: 'filter' },
          ] },
          { id: 'assigned', label: '我的经办人', icon: 'user-round' },
          { id: 'done', label: '已完成', icon: 'circle-check' },
          { id: 'versions', label: '版本发布', icon: 'tag' },
        ],
      },
    ],
    tabs: [
      { id: 'backlog', title: '待办列表', icon: 'list-checks', active: true },
      { id: 'board', title: '冲刺看板', icon: 'columns-3' },
      { id: 'assigned', title: '我的经办人', icon: 'user-round' },
      { id: 'bugs', title: '缺陷墙', icon: 'bug' },
    ],
    title: '冲刺 14 · 缺陷与任务',
    rows: [
      { name: '故事「三端栅格逐档声明」', state: '进行中', updated: '今天 10:05' },
      { name: '缺陷「状态栏高度不足插入单元」', state: '待修复', updated: '今天 09:26' },
      { name: '任务「演示信息架构补齐」', state: '经办人', updated: '昨天 19:41' },
      { name: '故事「抽屉承载位预算」', state: '已验收', updated: '昨天 17:20' },
    ],
    status: [
      { label: '冲刺进度', detail: '第 3 天 · 剩 12 单', icon: 'calendar' },
      { label: '经办人', detail: '待办 5 项', icon: 'user-round' },
    ],
  },

  // 企业内建工具：资源台账 / 审计日志 / 合规检查 / 容量规划（Carbon 后台语汇）。,
  'vs-code': {
    product: 'shell-layout-prod',
    account: '工作区主目录',
    sections: [
      {
        id: 'explorer',
        label: '资源管理器',
        items: [
          { id: 'files', label: '项目文件', icon: 'folder-tree', active: true, children: [
            { id: 'files.src', label: '源码目录', icon: 'file-code' },
            { id: 'files.components', label: '外壳组件', icon: 'layers' },
            { id: 'files.assets', label: '布局清单', icon: 'package' },
          ] },
          { id: 'search', label: '全局搜索', icon: 'search' },
          { id: 'git', label: '源代码管理', icon: 'git-branch' },
          { id: 'run', label: '运行调试', icon: 'play' },
          { id: 'extensions', label: '扩展面板', icon: 'puzzle' },
        ],
      },
    ],
    tabs: [
      { id: 'contract', title: '布局契约', icon: 'file-code', active: true },
      { id: 'checker', title: '校验脚本', icon: 'terminal' },
      { id: 'fixtures', title: '演示清单', icon: 'package' },
    ],
    title: 'index.ts · 布局算法契约',
    rows: [
      { name: 'src/contracts/shell-layout/index.ts', state: '已修改', updated: '今天 10:18' },
      { name: 'tools/check-shell-assets.ts', state: '已修改', updated: '今天 09:52' },
      { name: 'fixtures/region-3.ts', state: '新增', updated: '今天 09:20' },
    ],
    status: [
      { label: '分支', detail: 'feat/shell-layout-production-grade', icon: 'git-branch' },
      { label: '问题', detail: '0 错误 · 2 警告', icon: 'circle-alert' },
    ],
  },

  // kaiwu 自有档（驾驶舱）：装修建材生意的经营现场——今天要发的货、要报的价、要结的账。
  // 紧凑档只留一条主线（今天的活），标准档把客户与财务一起摊开：密度不同，信息架构也不同。
  'compact': {
    product: '开物 · 驾驶舱',
    account: '老板 · 本人',
    sections: [
      {
        id: 'today',
        label: '今天',
        items: [
          { id: 'today.ship', label: '待发货', icon: 'package', active: true, children: [
            { id: 'today.ship.pick', label: '备货', icon: 'warehouse' },
            { id: 'today.ship.route', label: '排车', icon: 'layers' },
            { id: 'today.ship.done', label: '已送达', icon: 'circle-help' },
          ] },
          { id: 'today.quote', label: '待报价', icon: 'tag' },
          { id: 'today.ar', label: '待收款', icon: 'wallet' },
        ],
      },
    ],
    tabs: [
      { id: 'today.ship', title: '待发货', icon: 'package', active: true },
      { id: 'today.quote', title: '待报价', icon: 'tag' },
      { id: 'today.ar', title: '待收款', icon: 'wallet' },
    ],
    title: '今天的活',
    rows: [
      { name: '李工 · 三居室水电改造', state: '今天送', updated: '08:40 下单' },
      { name: '宏远装饰 · 瓷砖 60 箱', state: '已排车', updated: '08:12 下单' },
      { name: '王师傅 · 乳胶漆 12 桶', state: '待备货', updated: '昨天 19:30' },
      { name: '城东工地 · 木方 200 根', state: '已送达', updated: '昨天 16:05' },
    ],
    status: [
      { label: '今天的活', detail: '4 单待处理', icon: 'circle-help' },
      { label: '已同步', detail: '刚刚', icon: 'refresh-cw' },
    ],
  },
  'standard': {
    product: '开物 · 驾驶舱',
    account: '老板 · 本人',
    sections: [
      {
        id: 'business',
        label: '经营',
        items: [
          { id: 'dashboard', label: '经营概览', icon: 'chart-column', active: true, children: [
            { id: 'dashboard.today', label: '今日', icon: 'circle-help' },
            { id: 'dashboard.month', label: '本月', icon: 'chart-column' },
            { id: 'dashboard.gross', label: '毛利', icon: 'wallet' },
          ] },
          { id: 'orders', label: '订单', icon: 'package' },
          { id: 'quotes', label: '报价台账', icon: 'tag' },
          { id: 'customers', label: '客户', icon: 'users' },
          { id: 'inventory', label: '库存', icon: 'warehouse' },
          { id: 'finance', label: '往来账', icon: 'wallet' },
        ],
      },
      {
        id: 'ops',
        label: '现场',
        items: [
          { id: 'delivery', label: '送货排车', icon: 'layers' },
          { id: 'aftersale', label: '售后', icon: 'circle-help' },
          { id: 'pricebook', label: '单品价格', icon: 'table' },
        ],
      },
    ],
    tabs: [
      { id: 'dashboard', title: '经营概览', icon: 'chart-column', active: true },
      { id: 'orders', title: '订单', icon: 'package' },
      { id: 'quotes', title: '报价台账', icon: 'tag' },
      { id: 'inventory', title: '库存', icon: 'warehouse' },
    ],
    title: '经营概览 · 今日',
    rows: [
      { name: '今日成交 12 单 · 4.8 万', state: '环比 +9%', updated: '今天 11:00' },
      { name: '电线 2.5mm² 铜点 68', state: '拿货价已更新', updated: '今天 09:15' },
      { name: '待收款 3 家 · 2.1 万', state: '超 7 天 1 家', updated: '今天 08:50' },
      { name: '库存偏低 5 个 SKU', state: '需补货', updated: '昨天 21:30' },
    ],
    status: [
      { label: '数据截至', detail: '今天 11:00', icon: 'refresh-cw' },
      { label: '账期提醒', detail: '1 家超期', icon: 'bell' },
    ],
  },
};
