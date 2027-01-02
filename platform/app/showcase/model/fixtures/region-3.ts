/**
 * region-3 独有的演示信息架构（跨族共用的档在 shared.ts）。
 * 契约见 ../layout-fixtures.ts 的 LayoutFixture。
 */

import type { LayoutFixture } from '../layout-fixtures.ts';

export const fixtures: Readonly<Record<string, LayoutFixture>> = {
  'mui-bottom-nav': {
    product: '建材优选',
    account: '访客 · 手机端',
    sections: [
      {
        id: 'bottomnav',
        label: '底部导航',
        items: [
          { id: 'home', label: '首页推荐', icon: 'home', active: true, children: [
            { id: 'home.feed', label: '推荐流', icon: 'layers' },
            { id: 'home.category', label: '分类浏览', icon: 'compass' },
            { id: 'home.nearby', label: '附近商户', icon: 'map-pin' },
          ] },
          { id: 'messages', label: '消息中心', icon: 'message-circle' },
          { id: 'favorites', label: '我的收藏', icon: 'bookmark' },
          { id: 'profile', label: '个人中心', icon: 'user-round' },
        ],
      },
    ],
    tabs: [
      { id: 'home', title: '首页', icon: 'home', active: true },
      { id: 'discover', title: '发现', icon: 'compass' },
      { id: 'messages', title: '消息', icon: 'message-circle' },
      { id: 'profile', title: '我的', icon: 'user-round' },
    ],
    title: '首页推荐',
    rows: [
      { name: '批量采购 · 电线电缆专场', state: '今日限时', updated: '2 分钟前' },
      { name: '商家「恒泰五金」上新 32 款', state: '收藏 1.2k', updated: '18 分钟前' },
      { name: '装修案例 · 轻奢三居室主材清单', state: '赞 860', updated: '1 小时前' },
      { name: '报价助手 · 钢筋行情走势', state: '已订阅', updated: '今天 07:50' },
    ],
    status: [
      { label: '网络状态', detail: 'Wi-Fi 已连接', icon: 'wifi' },
      { label: '未读消息', detail: '3 条新提醒', icon: 'bell' },
    ],
  },

  // 编辑器工作区：文件树 / 搜索 / 源代码管理 / 运行调试（VS Code 信息架构）。,
};
