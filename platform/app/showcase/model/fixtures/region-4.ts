/**
 * region-4 各档的演示信息架构（内容声明，不含样式与尺寸）。
 * 契约见 ../layout-fixtures.ts 的 LayoutFixture；没有声明的档落回 DEFAULT_FIXTURE。
 *
 * 复用 region-3 的五档默认继承其条目（查表顺序 `族:档` → `档`）；这里只整份覆盖
 * 确有承载区差异的档：region-4 多出 bottom 状态栏 / footer 状态栏，需要贴合该语汇。
 */

import type { LayoutFixture } from '../layout-fixtures.ts';

export const fixtures: Readonly<Record<string, LayoutFixture>> = {
  // region-4 的 VS Code 多一条底部状态栏：分支、问题数、编码与语言一并落在状态栏上。
  'region-4:vs-code': {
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
      { name: 'fixtures/region-4.ts', state: '新增', updated: '今天 09:20' },
    ],
    status: [
      { label: '分支', detail: 'feat/shell-layout-production-grade', icon: 'git-branch' },
      { label: '问题', detail: '0 错误 · 2 警告', icon: 'circle-alert' },
      { label: '编码', detail: 'UTF-8', icon: 'save' },
      { label: '语言', detail: 'TypeScript', icon: 'file-code' },
    ],
  },

  // region-4 的 GitHub 布局多一条底部状态栏：分支、关注数与最近提交落在状态带上。
  'region-4:github': {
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
      { label: '分支', detail: 'main', icon: 'git-branch' },
      { label: 'Star', detail: '128 关注', icon: 'star' },
      { label: '最近提交', detail: '3f91ac2 刚刚', icon: 'refresh-cw' },
    ],
  },
};
