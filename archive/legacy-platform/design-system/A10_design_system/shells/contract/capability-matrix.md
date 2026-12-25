<!-- 自动生成：shell-matrix 生成器产出，勿手改；重源＝shells/<name>/capabilities.json + contract/shell-contract.json；重跑 node platform/delivery/I01_build/generators/shell-matrix/build.mjs -->

# 壳能力矩阵（Shell Capability Matrix）

> 本文件由 shell-matrix 生成器从契约与各壳能力声明投影，**勿手改**；改壳能力先改 `shells/<name>/capabilities.json`，再跑 `node platform/delivery/I01_build/generators/shell-matrix/build.mjs`。

## 平台底线（Baseline）

### 底线槽位

| 槽位 | 标签 | 说明 |
|---|---|---|
| `brand` | 品牌 | 产品/品牌标识与名称 |
| `project-switcher` | 项目切换 | 项目切换入口与当前项目标识 |
| `primary-nav` | 主导航 | 模块与页面导航树 |
| `topbar` | 顶栏 | 全局操作区（主题、折叠、工具入口） |
| `page-header` | 页头 | 页面标题、面包屑、页面级动作区 |
| `main` | 主内容 | 当前页面的主内容容器（必填槽位） |
| `user-menu` | 用户菜单 | 账号入口：列表菜单，含头像/身份信息、「设置」入口与退出登录 |
| `overlay` | 浮层 | 弹窗、提示、抽屉与设置模态框等顶层浮层容器 |

### 底线能力

| 能力 |
|---|
| `theme-toggle` |
| `motion-reduce` |
| `settings-center` |

### 壳职责（Duties）

| id | 标签 | 要求 |
|---|---|---|
| `content` | 主内容承载 | main 槽位承载页面正文、标题/描述/页头动作与操作反馈；内容区可滚动，错误与空状态在内容区内可达 |
| `navigation` | 主导航 | 渲染宿主给出的同一棵权限过滤后导航树；当前页 aria-current=page；深链刷新保持；窄屏仍有一种完整导航形态 |
| `global-entries` | 全局入口 | 品牌标识、项目切换、用户菜单/登录退出三处全局入口均可到达（允许合并或降级形态，不得缺失） |
| `overlay-feedback` | 浮层反馈 | overlay 槽位承载页面注入的弹窗/抽屉/提示，关闭后焦点返回触发元素 |
| `theme` | 主题与动效 | 项目声明的主题与深浅色生效，只消费语义令牌；prefers-reduced-motion 下动效时长归零 |
| `responsive` | 响应式 | 宽屏与 390px 窄屏都能完成导航、正文与全局入口；替代形态不遮挡主内容、不隐藏导航 |
| `a11y` | 可访问性 | 地标（banner/navigation/main/region）、跳转主内容链接、键盘可达、焦点可见、aria-current、目标尺寸满足 WCAG 2.2 AA |
| `security-boundary` | 安全边界 | 壳只消费宿主传入的 currentProject/modules/session 投影，不查询业务数据、不绕过权限过滤 |
| `single-render` | 工程底线 | 单一 SSR 渲染路径，不复制框架/路由；壳资源体量在 budgets 预算内 |
| `settings-center` | 设置中心 | 用户菜单是列表菜单且含「设置」入口；点击打开宿主级共享设置模态框（遮罩 + 焦点进入/归还 + Esc 关闭），左侧为设置分类列表（role=tablist/tab，可扩展），右侧为当前分类面板（role=tabpanel），首批分类为外观（外壳/主题套/深浅色）与账号（账号信息/修改密码入口）；壳只消费宿主传入的 settings 投影，不自行查询账号数据 |

## 槽位供给矩阵

| 槽位 | 分类 | 底线? | console | cooladmin | retiehe |
|---|---|---|---|---|---|
| `project-switcher` | global | 是 | provided | degraded → topbar | provided |
| `brand` | global | 是 | degraded → project-switcher | provided | provided |
| `primary-nav` | navigation | 是 | provided | provided | provided |
| `topbar` | navigation | 是 | provided | provided | provided |
| `tabs` | navigation | — | provided | provided | unsupported |
| `page-header` | content | 是 | provided | degraded → main | degraded → main |
| `main` | content | 是 | provided | provided | provided |
| `detail-panel` | content | — | provided | unsupported | unsupported |
| `notifications` | global | — | unsupported | unsupported | unsupported |
| `user-menu` | global | 是 | provided | provided | provided |
| `footer` | content | — | provided | unsupported | unsupported |
| `overlay` | global | 是 | provided | provided | provided |

## 壳级能力矩阵

| 能力 | 底线? | console | cooladmin | retiehe |
|---|---|---|---|---|
| `rail-collapse` | — | provided | provided | unsupported |
| `drawer` | — | provided | provided | unsupported |
| `tabs` | — | provided | provided | unsupported |
| `project-switcher` | — | provided | degraded → topbar | provided |
| `right-overlay` | — | provided | unsupported | unsupported |
| `bottom-status` | — | provided | unsupported | unsupported |
| `theme-toggle` | 是 | provided | provided | provided |
| `dock-bar` | — | unsupported | unsupported | unsupported |
| `flush-layout` | — | unsupported | unsupported | unsupported |
| `keyboard-shortcuts` | — | provided | provided | unsupported |
| `motion-reduce` | 是 | provided | provided | provided |
| `settings-center` | 是 | provided | provided | provided |

## 各壳摘要

### `console`

- 适配器：`native`
- 契约版本：`1.2.0`
- 可选增强缺口：
  - 槽位 `brand`：degraded → project-switcher
  - 槽位 `notifications`：unsupported
  - 能力 `dock-bar`：unsupported
  - 能力 `flush-layout`：unsupported

### `cooladmin`

- 适配器：`native`
- 契约版本：`1.2.0`
- 可选增强缺口：
  - 槽位 `project-switcher`：degraded → topbar
  - 槽位 `page-header`：degraded → main
  - 槽位 `detail-panel`：unsupported
  - 槽位 `notifications`：unsupported
  - 槽位 `footer`：unsupported
  - 能力 `project-switcher`：degraded → topbar
  - 能力 `right-overlay`：unsupported
  - 能力 `bottom-status`：unsupported
  - 能力 `dock-bar`：unsupported
  - 能力 `flush-layout`：unsupported

### `retiehe`

- 适配器：`native`
- 契约版本：`1.2.0`
- 可选增强缺口：
  - 槽位 `tabs`：unsupported
  - 槽位 `page-header`：degraded → main
  - 槽位 `detail-panel`：unsupported
  - 槽位 `notifications`：unsupported
  - 槽位 `footer`：unsupported
  - 能力 `rail-collapse`：unsupported
  - 能力 `drawer`：unsupported
  - 能力 `tabs`：unsupported
  - 能力 `right-overlay`：unsupported
  - 能力 `bottom-status`：unsupported
  - 能力 `dock-bar`：unsupported
  - 能力 `flush-layout`：unsupported
  - 能力 `keyboard-shortcuts`：unsupported
