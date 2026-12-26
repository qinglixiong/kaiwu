// shell.config.mjs —— 分层仓的唯一装配开关（等价原无头项目 shell.config.ts，零依赖纯 ESM）。
// 轴成员的名字就是目录名；门禁会校验每个选项真实存在：
//   design.shell     → archive/legacy-platform/design-system/A10_design_system/shells/<shell>
//   design.theme     → archive/legacy-platform/design-system/A10_design_system/themes/<theme>
//   apps[入口].mount  → projects/<project>/project.json（可选 sections 只挂分区）
//   dev.port / host   → 统一入口（同进程同源提供页面与 /api）
// 改主题/换数据/换部署/改剖面，只改这里；platform 与项目代码一行不动。
//
// 【旧关口降级标注】本入口仅用于本仓开发期聚合预览与验收台，项目独立运行不需要它；
// 项目按 `frontend/backend/contracts` 三目录自带 `build.mjs`/`server.mjs`/`check.mjs` 自包含运行。
// 存量装配开关保持兼容，不作为项目运行的必经关口；新口径以 R-ADM-01 定义式准入为准。

export default {
  name: '开物',
  // 设计资产轴（A10）：design.shell / design.theme 是项目未在 project.json 指定时的默认壳与默认主题；
  // 任意壳 × 任意主题均可组合（壳只消费语义/主题令牌，不写死颜色/字体/圆角、不按主题名分支），不设壳默认主题、不设兼容矩阵。
  design: {
    shell: 'console', // A10 shells/console：原 headless-shell 五区外壳（默认壳）
    theme: 'standard', // A10 themes/standard：原无头设计基线（默认主题）
  },
  // 数据与认证轴（先本地文件，后续换 sqlite/远端只改这里）
  backends: {
    data: 'file',
    auth: 'local',
  },
  // 部署目标轴
  deploy: {
    target: 'full-server',
  },
  // 开发运行轴：一个产品一个地址，页面与 /api 同进程同源，无需构建
  dev: {
    topology: 'integrated',
    port: 5180,
    host: '0.0.0.0',
  },
  // 交付剖面轴：一个入口挂哪些项目/分区；开发态（dev）自动发现全部项目
  apps: {
    cockpit: {
      title: '驾驶舱',
      mount: [{ project: 'cockpit' }, { project: 'storefront' }],
    },
    lab: {
      title: '内部台',
      mount: [{ project: 'cockpit', sections: ['business'] }],
    },
    demo: {
      title: '示例演示',
      mount: [{ project: 'admin-demo' }, { project: 'admin-scaffold' }, { project: 'cooladmin' }, { project: 'crud-kit' }],
    },
    console: {
      title: '验收台',
      mount: [{ project: 'console' }],
    },
  },
};
