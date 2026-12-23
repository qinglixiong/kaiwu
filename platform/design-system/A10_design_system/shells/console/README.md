# shells/console · 五区控制台基线套

> 选型套基线（R-CN-16 指纹保护）。原 headless-shell 五区壳迁移落地版：**按重构后骨架范式书写**——零构建 .mjs 纯函数＋node:test＋appearance/passport 数据＋look.css 消费令牌；原项目 .ts/生成 spec 体系不入库。

## 结构

- `appearance.json` — 长相/区域/状态唯一源（anatomy＝rail/topbar/tabstrip/content/bottom/right-overlay；states＝docked/rail-collapsed/drawer/right-open）。
- `passport.json` — 资产护照（origin/消费方/测试与门禁指向）。
- `look.css` — 区域布局与视觉；颜色/间距/排版只消费 A10 语义角色，几何经壳私有 `--sh-*` 变量镜像，零裸值。
- `src/geometry.mjs` — 壳几何单一事实源（look.css 顶部 `--sh-*` 与 appearance.json.geometry 均镜像本文件；测试断言三方一致）。
- `src/shell.mjs` — 纯函数布局求值：isDrawer/railWidth/gridTemplate/rightOverlayBox/createShellState；不做 DOM、不读全局。
- `src/index.mjs` — 再导出缝。
- `tests/shell.test.mjs` — 区域词表/断点/收放钳制/浮层几何/壳自身几何三方一致。

## 为什么必须守住

- 基线是客户项目"先上线"的默认套：几何/区域词表漂移＝所有客户套回归面爆炸（因1/因3）。
- 左栏收起=0 整条消失（不出图标条）、右栏 overlay 浮层复用同一棵树、断点 768 唯一换结构点——原项目已验证稳定的三条结构决策，反例即回退。
- 几何单一事实源＝壳自身 `src/geometry.mjs`；look.css 私有变量与 appearance.json.geometry 都只镜像它，改几何只改一处（F-005 单一事实源）。

## 门禁

- R-CN-16：`检查选型套.mjs` 基线指纹；改基线须治理评审同批更新登记。
- R-CN-15 同口径：look.css 禁裸 px、只引用令牌（设计系统 R1b/R2 扫 A10 全 css）。
- 层内测试接回统一入口（检查全部.mjs）。

## 行业依据

Material 3 canonical layouts（bar/rail/pane 区域语义）；Ant Design Pro side/top/mix 一键切换；Qt Quick starter layouts 五区/三 pane 谱系。变体套见 S10 执行卡与技能 variant-set-design。