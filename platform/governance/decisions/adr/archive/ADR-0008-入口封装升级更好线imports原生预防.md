**适用范围更新（2026-12-26）：** 公开入口封装与模块系统原生限制仍是有效原则；ADR-0071 将其目标从 #层码 imports 映射转为显式 capability public entrypoints。旧层码 alias 只在迁移兼容期保留，新代码不得使用。

---

# ADR-0008 · 入口封装升级更好线：imports 字段原生预防

- 状态：accepted
- 日期：2026-12-21
- deciders：用户（「做到更好」）＋治理 AI（取证＋施工）
- next_review_due：2027-03-21
- 关联：ADR-0007（S23 入口封装检测版，行业线）；本卡 S24 将其升级到更好线

## 背景

S23 的 A（入口封装）是**门禁事后检测**（行业线）：`检查依赖方向.mjs` 扫跨层相对 import，直达别层 src 内部判红。用户问"行业更好是什么做法"，经讲解三条线（合格＝口头约定／行业线＝架构测试事后检测／更好线＝编译器·模块系统事前强制），用户回"做到更好"，要求把封装升级到**违规根本发生不了**。

权威依据：Simon Brown〈Modular Monoliths〉主张按组件封装＋公开面最小＋尽量用编译器强制边界；Spring Modulith 把模块分 API 包（公开）＋internal 子包（私有，别模块访问不到），verify() 查无环＋只经 API 包访问；Node.js package.json exports/imports 对未列出子路径原生拒绝。

## 取证（实验，先于施工，纠正一处误判）

1. **exports 对相对路径无效**：给层加 package.json exports 只开正门后，相对路径 `./pkg/internal.mjs` 直达内部照样成功。→ 纠正"加个 package.json 就能挡住相对跨层"的说法（S23 末轮讲解的疏漏）。
2. **exports 对包名有效但需 node_modules**：bare `@x/pkg/internal.mjs` 原生拒绝（ERR_PACKAGE_PATH_NOT_EXPORTED），但 bare 解析需 node_modules 链接，与"克隆即跑/零构建"冲突。
3. **imports 字段（#别名）最优**：根 package.json `imports` 把 `#pkg` 只映射到 index；嵌套子目录 `#pkg` 正门正常、`#pkg/internal.mjs` 原生拒绝（ERR_PACKAGE_IMPORT_NOT_DEFINED）；**无需 node_modules**，零 npm 零构建，克隆即跑保住。

## 决策

采用 **imports 字段原生预防**（契合全部硬约束的更好线）：
- 新建 `imports-map` 生成器（I01_build/generators/imports-map/）：扫描各层 `src/index.mjs`（含 A10 嵌套 shells/console/src/index.mjs），投影根 `platform/package.json` 的 `imports` 别名映射（`#<层码小写>` → 该层 index 正门，42 个别名）；type module、private true。package.json 是投影，勿手改。
- 71 处跨层相对 src 引用（S23 后已全走 index）改为 `#层码` 别名；同层相对、tests 夹具、J06 lib 豁免保持相对。
- `检查依赖方向.mjs` 升级：读 imports 建别名→层映射；`#别名` 按跨层查方向（不再误判 D/C 外部依赖）；跨层相对 src 引用判红（堵相对路径绕过 imports 的 loophole）；负例自测加"正门可原生解析＋内部子路径原生拒绝（ERR_PACKAGE_IMPORT_NOT_DEFINED）"实证。
- 原生预防（imports 拒绝内部子路径）＋门禁（堵相对跨层＋查方向＋别名映射一致性）＝完整强制。映射新鲜度由统一入口 `build-all --check` 看守；可复现门禁丢 node_modules 重跑，实证零 node_modules 设计。
- 分层标准§四·9＋§五升级表述＋§十三词典加 imports-map；规则清单 R-ARCH-05 升级（翻盘条件＝已实现原生预防）。

## 考虑过的选项

- **X-符号链接版**（每层 package.json exports＋跨层改 bare 包名＋node_modules/@kaiwu 符号链接入库）：原生强制最强，但需层间链接、75+ 引用改 bare、门禁认包名；克隆即跑靠链接入库勉强保住。被 imports 字段版取代——后者零 node_modules 更干净。
- **Y-加载拦截器**（ESM resolve 钩子加载时拒绝跨层内部）：保留相对路径、无 node_modules，但每次跑 node 须带 `--import 拦截器.mjs` 开关，改所有调用方式；本质仍是"我们的代码在拦"，非模块系统原生。弃用。
- **Z-维持门禁行业线**：零构建约束下门禁已是务实最优。但用户明确"做到更好"，且 imports 字段证明原生预防与零构建兼容，故不选维持。
- **引入构建工具链/TS**：违背零依赖纯 .mjs 硬因；弃用。

## 后果

- 正面：跨层翻墙从"门禁事后抓"升级为"Node 解析时原生拒绝"，违规根本跑不起来；公开面最小且机器强制，AI 施工不能越界；零 npm/零 node_modules/零构建，克隆即跑原样保住。统一门禁 75 项全绿；全仓 561 测试通过；依赖方向扫描 340 文件、原生拒绝自测通过。
- 负面/成本：新增 1 生成器包（imports-map）＋根 package.json 投影；71 处跨层引用改别名（功能等价，561 测试兜底）；门禁解析升级。治理分量略增，符合 docs-as-code 纪律。
- 相对路径 loophole 由门禁显式堵（跨层相对 src 判红），与 imports 原生预防互补；豁免（tests 夹具/J06 lib）沿用 S23 显式登记。
- 遗留：C（agent loop 即时门禁）与复核#5（新能力 D08 端口覆盖）仍另批论证；若将来引入构建工具链，可再评估编译器级模块系统（Java 模块/Spring Modulith 同源）。