/**
 * region-2 独有的演示信息架构。
 *
 * 与别的族共用的档（`ant-pro`/`atlassian`/`carbon`/`github`/`jira`/`vs-code`）在 shared.ts；
 * 这里只放「一个副区 + 主内容」这一族里独有的四套：`carbon-side`、`mui-drawer`、
 * `vs-code-activity`、`vs-code-explorer`。契约见 ../layout-fixtures.ts 的 LayoutFixture。
 */

import type { LayoutFixture } from '../layout-fixtures.ts';

export const fixtures: Readonly<Record<string, LayoutFixture>> = {
  'carbon-side': {
    product: 'Carbon · 运营控制台',
    account: '运维 · 周敏',
    sections: [
      {
        id: 'assets',
        label: '资产',
        items: [
          { id: 'inventory', label: '资产清单', icon: 'boxes', active: true, children: [
            { id: 'inventory.hosts', label: '主机', icon: 'server' },
            { id: 'inventory.images', label: '镜像', icon: 'package' },
            { id: 'inventory.volumes', label: '磁盘卷', icon: 'hard-drive' },
          ] },
          { id: 'tenants', label: '租户', icon: 'users' },
          { id: 'quotas', label: '配额', icon: 'scale' },
        ],
      },
      {
        id: 'assurance',
        label: '保障',
        items: [
          { id: 'incidents', label: '事件', icon: 'siren' },
          { id: 'changes', label: '变更', icon: 'git-commit' },
          { id: 'reports', label: '容量报表', icon: 'chart-column' },
        ],
      },
    ],
    tabs: [
      { id: 'inventory', title: '资产清单', icon: 'boxes', active: true },
      { id: 'tenants', title: '租户', icon: 'users' },
      { id: 'quotas', title: '配额', icon: 'scale' },
      { id: 'incidents', title: '事件', icon: 'siren' },
    ],
    title: '资产清单',
    rows: [
      { name: 'vm-east-07 计算主机', state: '运行中', updated: '今天 10:55' },
      { name: '镜像 base-node-20', state: '已发布', updated: '今天 08:30' },
      { name: '租户 · 建材事业部', state: '配额 60%', updated: '昨天 22:12' },
      { name: '变更 CHG-204 内核升级', state: '已回滚', updated: '昨天 14:05' },
    ],
    status: [
      { label: '在线资产', detail: '186 台', icon: 'boxes' },
      { label: '事件', detail: '0 起未闭环', icon: 'siren' },
    ],
  },

  // MUI 抽屉型：移动优先的收件箱语汇，导航是未读 / 星标 / 稍后处理，表格是往来消息草稿。,
  'mui-drawer': {
    product: 'MUI · 收件箱',
    account: '客服 · 吴静',
    sections: [
      {
        id: 'messages',
        label: '消息',
        items: [
          { id: 'inbox', label: '收件箱', icon: 'inbox', active: true, children: [
            { id: 'inbox.unread', label: '未读', icon: 'mail' },
            { id: 'inbox.starred', label: '星标', icon: 'star' },
            { id: 'inbox.snoozed', label: '稍后处理', icon: 'clock' },
          ] },
          { id: 'sent', label: '已发送', icon: 'mail-send' },
          { id: 'drafts', label: '草稿', icon: 'file-text' },
          { id: 'archive', label: '归档', icon: 'archive' },
        ],
      },
    ],
    tabs: [
      { id: 'inbox', title: '收件箱', icon: 'inbox', active: true },
      { id: 'sent', title: '已发送', icon: 'mail-send' },
      { id: 'drafts', title: '草稿', icon: 'file-text' },
      { id: 'archive', title: '归档', icon: 'archive' },
    ],
    title: '收件箱',
    rows: [
      { name: '客户「宏远建材」报价确认', state: '未读', updated: '今天 10:58' },
      { name: '供应链 · 铜点调价通知', state: '星标', updated: '今天 09:20' },
      { name: '交付群 · 进度同步', state: '已回复', updated: '昨天 18:41' },
      { name: '草稿 · 售后政策答复', state: '草稿', updated: '昨天 15:17' },
    ],
    status: [
      { label: '未读', detail: '5 封', icon: 'mail' },
      { label: '已同步', detail: '刚刚', icon: 'refresh-cw' },
    ],
  },

  // VS Code 活动栏型：一条图标条对应单一资源视图，二级项是该视图内的大纲 / 时间线 / 远程面板。,
  'vs-code-activity': {
    product: 'VS Code · kaiwu 仓库',
    account: '编辑器 · 王磊',
    sections: [
      {
        id: 'activity',
        label: '活动条',
        items: [
          { id: 'explorer', label: '资源管理器', icon: 'sidebar', active: true, children: [
            { id: 'explorer.outline', label: '大纲', icon: 'list-tree' },
            { id: 'explorer.timeline', label: '时间线', icon: 'history' },
            { id: 'explorer.remote', label: '远程', icon: 'cloud' },
          ] },
          { id: 'search', label: '搜索', icon: 'search' },
          { id: 'scm', label: '源代码管理', icon: 'git-branch' },
          { id: 'run', label: '运行调试', icon: 'play' },
        ],
      },
    ],
    tabs: [
      { id: 'explorer', title: '资源管理器', icon: 'sidebar', active: true },
      { id: 'search', title: '搜索', icon: 'search' },
      { id: 'scm', title: '源代码管理', icon: 'git-branch' },
      { id: 'run', title: '运行调试', icon: 'play' },
    ],
    title: '资源管理器',
    rows: [
      { name: 'platform/frontend/shells', state: '24 个文件', updated: '今天 11:05' },
      { name: 'platform/app/showcase/model', state: '8 个文件', updated: '今天 10:38' },
      { name: 'src/index.ts 活动文档', state: '已保存', updated: '今天 10:12' },
      { name: 'package.json', state: '未更改', updated: '昨天 19:55' },
    ],
    status: [
      { label: 'main 分支', detail: '3 个待提交更改', icon: 'git-branch' },
      { label: 'UTF-8 · TS', detail: 'TypeScript 5.4', icon: 'file-text' },
    ],
  },

  // VS Code 资源管理器型：导航是多级目录树（src / public / tools），另设打开的编辑器与大纲分组。,
  'vs-code-explorer': {
    product: 'VS Code · kaiwu 仓库',
    account: '编辑器 · 王磊',
    sections: [
      {
        id: 'tree',
        label: '工程目录',
        items: [
          { id: 'src', label: 'src', icon: 'folder-tree', active: true, children: [
            { id: 'src.console', label: 'console/', icon: 'folder' },
            { id: 'src.partition', label: 'partition/', icon: 'folder' },
            { id: 'src.topnav', label: 'topnav/', icon: 'folder' },
          ] },
          { id: 'public', label: 'public', icon: 'folder-tree', children: [
            { id: 'public.contracts', label: 'contracts/', icon: 'folder' },
            { id: 'public.assets', label: 'assets/', icon: 'folder' },
          ] },
          { id: 'tools', label: 'tools', icon: 'folder-tree' },
        ],
      },
      {
        id: 'workspace',
        label: '工作区',
        items: [
          { id: 'opened', label: '打开的编辑器', icon: 'file-text' },
          { id: 'outline', label: '大纲', icon: 'list-tree' },
          { id: 'timeline', label: '时间线', icon: 'history' },
        ],
      },
    ],
    tabs: [
      { id: 'src', title: '目录', icon: 'folder-tree', active: true },
      { id: 'opened', title: '打开的编辑器', icon: 'file-text' },
      { id: 'outline', title: '大纲', icon: 'list-tree' },
      { id: 'timeline', title: '时间线', icon: 'history' },
    ],
    title: 'src/partition',
    rows: [
      { name: 'src/partition/assembly.ts', state: '已修改', updated: '今天 10:52' },
      { name: 'src/partition/geometry.ts', state: '已保存', updated: '今天 09:44' },
      { name: 'public/contracts/shell-layout/index.ts', state: '已冻结', updated: '昨天 21:08' },
      { name: 'tools/check-shell-assets.ts', state: '已保存', updated: '昨天 18:37' },
    ],
    status: [
      { label: '工作区', detail: 'kaiwu-run/shell-layout-prod', icon: 'folder' },
      { label: 'main 分支', detail: '干净工作区', icon: 'git-branch' },
    ],
  },
};
