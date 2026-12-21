---
card: S25
title: cool-admin 界面内化为 A10 独立外观套（表现面补齐）
level: card
status: done
date: 2026-12-21
deciders: 用户（选路径 A＋目标 cool-admin，「按内化方式从前到后做到达标，不要老停」）＋治理 AI
supersedes_note: cool-admin 此前只内化权限内核（D09）；本卡补齐表现面（A10 外观套），非搬码而是规格重实现
---

# S25 · cool-admin 界面内化为 A10 独立外观套

## 开工必读（先于第 0 步）
先读根 `AGENTS.md` → `J_governance/J09_control_plane/加载协议.md` → 本卡 → 内化技能（`J04_skills/技能/内化/SKILL.md`＋references/内化标准与方式§一四面§三外观套）→ A10 README。第一回合只输出归口回执四行（归口层/触达技能/边界/验收）；本卡用户连续自主授权（「不要老停」），回执后即按 取证→外观套→demo→验证→登记→门禁→提交 顺序施工，不再逐条停等。

## 用户拍板
用户打开 demo 发现「样式/组件与源相差非常远」——内化至今未解决的是表现面。经提问器明确：目标＝cool-admin（酷炫管理后台，非 scaffold-master），路径＝A（落地 A10 独立外观套），基准＝show.cool-admin.com（admin/123456）。要求像素级忠实、明早打开运行即用。

## 取证（先于施工）
- 浏览器登录 show.cool-admin.com，1440×900@2x 截 login/main-dashboard/user-list 三张像素基准（evidence/baseline）。
- 读源 cool-admin-vue@a2d4ee9 设计文件取精确值：主色#4165d7、侧栏#2c3147/字#e5eaf3/宽255(折叠67)、顶栏46、菜单项50、标签项26、内容margin10/圆角6、Element 圆角5、危险#f56c6c/成功#67c23a/提醒#e6a23c、字体栈、8 主题色。

## 方案（值照源、格式按我们）
1. 主题包 `themes/admin-blue`：44 语义角色 override。**用途命名**（admin-blue＝蓝色管理后台基线），来源 cool-admin 记 description（A10 主题命名约定 R-DS-21）。
2. 壳 `shells/cooladmin`：四区 slider/topbar/process/views；几何入 `tokens/semantic.json` ca 组（单一事实源），geometry.mjs 镜像＋单测守门（照 console sh 范式）；look.css 只消费令牌。
3. button 增 plain 描边变体＋色调感知禁用态（color-mix，删/转禁用呈浅红/浅绿）。
4. demo `example/absorb-cooladmin` 经 /a10/* live 消费外观套，重建完整 SPA（登录/仪表盘/用户列表 CRUD/角色/菜单），权限走 D09（等价 5/5 绿）。
5. A10 顶层 `src/index.mjs` 作 #a10 唯一公开面（命名空间聚合 console/cooladmin 壳）；imports-map 生成器改取最浅层 index 为公开面，嵌套壳 index 降为层内子模块。
6. J10 瘦身：tokens core/semantic＋themes theme.json 机器读取源已投影进设计系统视图，纳入 VIEW_PROJECTED_SOURCE stub（R-CN-18 单页≤4MiB）；§十三词典补 admin-blue。
7. 登记/案例/ADR-0009/选型套兼容轴同步。

## 边界
- 不搬 Vue/Midway 码；外观套为规格重实现。权限内核 D09 不动（等价测试不破）。
- 主题命名遵循用途非来源；壳几何进令牌源不写孤儿令牌。
- 逐模块全像素非本期（设计语言级忠实＋三代表页像素基准）；暗黑 admin-blue 次主题未建。

## 验收
- 设计值 getComputedStyle 逐项对照源值差异=0（表现契约.md）＋同视口实际渲染 evidence/actual。
- A10 五门禁全绿＋cooladmin 壳单测 6/6＋权限等价 5/5。
- 统一门禁 76/76 全绿；J10 单页 3.98MiB＜4MiB。
- commit [card:S25] push CI 绿。