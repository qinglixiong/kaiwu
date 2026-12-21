# cool-admin 外观套壳体（recipe: cooladmin）

源 cool-admin-vue@a2d4ee9bbfd6bfce880382f0bf6f8dd8f3397a2d（MIT，厦门闪酷科技）主布局规格重实现。

## 布局

左全高侧栏（255px，折叠 67px，深蓝 #2c3147）＋右列（顶栏 46px ＋ 标签页 process ＋ 内容 views）。
断点 768px 侧栏转抽屉浮层。四区词表：slider / topbar / process / views。

## 几何单一事实源

`tokens/semantic.json` 的 `ca` 组（源 main/index.vue＋slider.vue＋topbar.vue＋process.vue＋views.vue 镜像）。
`src/geometry.mjs` 为其 mjs 镜像，`tests/shell.test.mjs` 断言两者一致。改几何先改 ca 组再同步 mjs。

## 配套主题

颜色/圆角/排版由主题包 `themes/admin-blue`（Element Plus 蓝色管理后台基线，主色 #4165d7）提供。
装配：`data-brand="admin-blue"` ＋ 本壳 look.css。组件消费同一套语义令牌。

## 文件

- appearance.json — 外观契约（anatomy/states/breakpoint）
- passport.json — 护照（来源/许可/消费者/测试）
- look.css — 外观落地（只消费 var(--ca-*)/var(--color-*) 令牌）
- src/{geometry,shell,index}.mjs — 纯函数布局求值
- tests/shell.test.mjs — 单测（含几何镜像守门）