# ADR-0009 · cool-admin 界面内化为 A10 独立外观套（表现面补齐）

- 状态：accepted
- 日期：2026-12-21
- deciders：用户（选路径 A＋目标 cool-admin，「按内化方式从前到后做到达标」）＋治理 AI（取证＋施工）
- next_review_due：2027-03-21
- 关联：ADR-0002/0003（cool-admin 权限内核内化）；ADR-0006（内化落点归位与选型套机制）；本卡 S25 补齐表现面

> **架构范围更新（2026-12-26，ADR-0071）**：cool-admin 外观/交互参考与其来源证据仍可作为 design-system 能力资产和参考项目；A10 物理目录、旧主题/壳路径及 demo 的平台内运行方式不再是新产品架构。新共享设计资产按 capability manifest、公开组件/主题契约和 provenance 组织；普通产品不必接入完整设计系统或复刻 cool-admin。

---

## 背景

cool-admin 此前只内化权限内核（checkPerm＋菜单模型进 D09 sets/cooladmin），Vue 前端未改造。用户打开 demo 发现「样式/组件与源相差非常远」——内化至今未解决的是**表现面**。内化标准§一把「一模一样」拆四面（表现/行为/接口/可用性），§三给出设计的正规机制＝**独立外观套**（DTCG 令牌＋主题 overrides＋壳＋组件，值照源格式按我们，截图 diff 验证）。但 A10 里只有骨架自己的 console 壳＋standard/cockpit 主题，无任何源项目外观套；旧 cool-admin demo 是手写独立 CSS 的极简登录页。

用户经提问器明确：目标＝cool-admin（酷炫管理后台），路径＝A（落地 A10 外观套），基准＝show.cool-admin.com（admin/123456）。

## 取证（先于施工）

- 浏览器登录 show.cool-admin.com，桌面视口 1440×900@2x 截 login/main-dashboard/user-list 三张像素基准（evidence/baseline）。
- 提取精确计算样式＋读源 cool-admin-vue@a2d4ee9 设计文件（theme/config.ts 主色#4165d7＋8 主题色、element-ui/css/index.scss 圆角 base 5px、slider.vue 侧栏#2c3147/字#e5eaf3/菜单项 50px、main/index.vue 侧栏 255/折叠 67、topbar.vue 46px、process.vue 标签项 26px、views.vue 内容 margin 10/圆角 6）。

## 决策

落地 **A10 cool-admin 独立外观套**（路径 A），值照源、格式按我们：

- **主题包 `themes/admin-blue`**：44 个语义角色 override（主色#4165d7、危险#f56c6c、成功#67c23a、提醒#e6a23c、控件圆角 5/面板 6、控件 24/32/40、正文 14/22、Element 字体栈）。**主题 id 按用途命名**（admin-blue＝蓝色管理后台基线），来源 cool-admin 只记 description——遵循 A10 主题命名约定（检查主题 R-DS-21：描述用途而非来源，cockpit 同此惯例）。
- **壳 `shells/cooladmin`**：四区 slider/topbar/process/views；几何入 `tokens/semantic.json` 新增 **ca 组**（镜像源布局尺寸＋侧栏色，单一事实源），`src/geometry.mjs` 为其 mjs 镜像、`tests/shell.test.mjs` 断言一致（照 console sh 组范式）。look.css 只消费 var(--ca-*)/var(--color-*) 令牌。
- **组件**：复用 A10 既有组件消费同一套语义令牌；button 增通用 `data-variant="plain"` 描边变体（行内操作）＋色调感知禁用态（color-mix 半色，cool-admin 删除/转移禁用呈浅红/浅绿）。
- **demo live 消费**：example/absorb-cooladmin 经 server `/a10/*` 静态路由 live 加载令牌→主题→壳→组件 CSS（不复制裸值），重建为完整 SPA（登录/仪表盘/用户列表 CRUD/角色/菜单），权限仍走 D09 内核（等价测试 5/5 绿）。
- **验证**：同视口实际渲染存档 evidence/actual＋设计值 getComputedStyle 逐项对照源值**差异=0**（表现契约.md 对照表）；A10 五门禁（设计系统/令牌格式/主题/对比度/节奏）全绿。

## 考虑过的选项

- **B-现 demo 像素对齐**：在旧手写 CSS 上逐像素调。弃用——不产出可复用设计资产，违背内化「规格重实现成长期资产」与外观套机制。
- **C-先取证补契约再议**：只补像素基准不落地。弃用——用户已明确选 A 落地。
- **主题 id 用 cooladmin**：与 D09 变体同名直观，但违背 A10 主题「用途命名非来源」约定；弃用，改 admin-blue，来源记 description/登记。
- **壳几何写死在 look.css**：省事但孤儿令牌触发检查设计系统 R1b、且非单一事实源；弃用，几何入 ca 组令牌（照 console sh 范式）。

## 后果

- 正面：cool-admin 表现面成为可复用 A10 外观套（主题＋壳＋组件），与权限内核（D09）解耦；任意 demo/客户项目可 data-brand="admin-blue"＋cooladmin 壳装配；设计值与源差异=0 自动证明，非肉眼说像。统一门禁含 cooladmin 壳单测全绿。
- 负面/成本：semantic.json 增 ca 组（additive，不动既有令牌）；button 增 plain/禁用态（通用增强）；demo 重写。治理分量略增，符合 docs-as-code。
- 已知差异（登记非缺陷）：菜单/用户为演示数据（D09 等价），设计语言级忠实非逐模块全像素；登录弧形/仪表盘迷你图为规格重实现占位。
- 遗留：逐模块全像素还原（若用户需要）另批；暗黑模式 admin-blue overridesDark 未建（cool-admin 暗黑为次主题）。

## S26 补记（2026-12-21）：全页面像素补齐

- 背景：S25 仅三页基准，用户实测「各种效果相差非常远」；随后追问「不是有源码为什么靠截图？」——取证改为以**源仓库 Vue 模板＋SCSS＋源站 computedStyle** 为准，截图只作对照。
- 决策：A10 外观套不换路径，继续以「值照源、格式按我们」补齐：主题/壳/组件按源 SCSS 校正（目录圆章图标、展开行不加深、插件卡/文件卡几何、text 按钮主色蓝边、表头居中）；demo 重写为单文件 SPA 覆盖 14 页基准，全部页面带真实增删改查闭环；`space.inset.control/field` 取节奏刻度 16/12（源 15/11，差 1px 登记为非缺陷）。
- 门禁配套：J10 扫描将令牌生成物（tokens/themes.css、令牌对照表.md）列入视图投影源，单页 3.33MiB 守 R-CN-18 <4MiB。
- 后果：正面——14 页基准＋交互冒烟证据齐全，统一门禁 76/76；负面——手写 SPA 约 1700 行需随源升级维护，记入保修期责任（30 天）。已知差异见 `example/absorb-cooladmin/表现契约.md`。
- 状态仍 accepted；next_review_due 2027-03-21。
