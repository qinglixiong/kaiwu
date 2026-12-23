# Build & Delivery 契约（D08 端口 · 构建–发布–运行三段分离、拓扑分段与不可变制品）

状态：新增（S68-BUILD；平台依赖锁与裁剪边界口径见规则 R-ARCH-14 / R-ARCH-16）
一句话：**构建**把项目声明与平台依赖锁固化成带内容指纹、按拓扑分段的不可变制品；**发布**只登记「制品指纹 + 环境配置引用」（不含密钥）；**运行**只注入环境配置。同一制品可原样晋升到多个环境，不重打包。

相关契约：
- 拓扑轴 × 载体 provides × 适配器实例：见同目录 [`deployment.md`](./deployment.md)（部署形态与能力口径的唯一事实源；本契约只消费其结果，不重复定义载体能力）。
- 项目能力选用声明：`project.json.systems` 与 `shell.config.mjs`；项目特性画像：`platform/governance/J04_skills/技能/项目特性/SKILL.md`。

单一事实源：
- 构建实现：`platform/host/C05_composition_root/src/app/build.mjs`（入口 `buildDelivery`）；纯函数契约内核：`platform/host/C05_composition_root/src/app/build-contract.mjs`（由 `#c05` 导出）。
- 制品/锁工具面：`platform/delivery/I04_artifact/src/index.mjs`（re-export 同一内核，不另造第二套指纹口径）；锁 CLI：`platform/delivery/I04_artifact/src/lockfile.mjs`。
- 平台依赖锁：仓库根 `platform.lock.json`（schema `kaiwu.platform-lock/1`），平台依赖版本唯一事实源。
- 发布与回滚台账：`platform/delivery/I07_release/src/release-log.mjs`（schema `kaiwu.release-log/1`）。
- 拓扑分段布局对账源：`platform/delivery/I01_build/src/artifact-layout.mjs`（`TOPOLOGY_SEGMENTS` 与其由 `build-model.test.mjs` 逐拓扑对账，防漂移）。
- 部署特性矩阵：`platform/governance/J02_docs/部署特性矩阵.json`（兼容校验读取）。

---

## 1. 三段模型（Build – Release – Run）

| 阶段 | 输入 | 输出 | 不变量 |
|---|---|---|---|
| **Build** | 项目特性画像（PT-01/02/11）+ `project.json`（systems、deployment）+ `shell.config.mjs` + `platform.lock.json` + 仓库源码 | 不可变制品目录 `output/<剖面>/`：`artifact.json`、`NOTICES.txt`、`sbom.json`、`segments/<段>/`、可选根 `server.mjs` 垫片 | 决定在构建前：拓扑/分段、载体兼容性、系统闭包全部先算清并 fail-fast；同输入同指纹；无时间戳、无绝对路径、键排序；不含任何环境密钥 |
| **Release** | 制品指纹（`artifactFingerprint`）+ 提交 + 分段摘要 + 目标环境配置引用 `envRef` | 发布台账追加记录（`recordRelease` / `promoteRelease`） | 只追加、不可改写历史；只存指纹与引用，不存密钥/内联配置；晋升不重打包，指纹不变 |
| **Run** | 已发布制品 + 运行环境注入的配置/密钥（`PORT`、`HOST`、`KAIWU_PROFILE`、`KAIWU_DATA_DIR`、宿主 Secret 注入等） | 运行中的进程/函数 | 部署机不安装依赖（零第三方运行时依赖）；环境配置由宿主在运行时注入，不进入制品与台账 |

**环境是工程/发布期概念，不是架构拍板项。** 购买哪家服务器、域名解析、生产/预发有几套环境，属部署阶段决定；架构只保证「同一制品可换环境配置运行」。

---

## 2. 构建前决定与兼容性 fail-fast（D2）

构建开始前按下列顺序确定，任一失败即抛 `BuildError` 且不创建/不保留输出目录：

1. **剖面**：`entry` 必须在 `shell.config.mjs` 的 `apps` 中声明（排除 `dev`）；挂载项目非空。
2. **拓扑**：`topology` 参数 → `deployment.topology` → `config.deploy.topology` → `config.dev.topology` → 默认 `full-integrated`；支持别名 `integrated` / `separated`。未知值 → `BUILD_TOPOLOGY_UNKNOWN`。
3. **载体**：`deployment.carrier` → `config.deploy.carrier` → 按拓扑默认映射（`client-only→static`、`function→serverless`、`edge-function→edge`、`full-integrated|full-separated→vm`）。未知值 → `BUILD_CARRIER_UNKNOWN`。
4. **兼容性校验**：读取部署特性矩阵，校验：
   - 拓扑需要的 `processModel`（`none` / `request-scoped` / `always-on`）与载体 `provides.processModel` 完全相等；
   - 纯客户端拓扑要求 `provides.browser === true`；
   - 所有 `deployment.requires` 与 `deployment.adapters[].requires` 必须 `requires ⊆ provides`（逐键 `true` 才算通过；`false` 或 `unknown` 均判不兼容，不猜）。
   失败 → `BUILD_INCOMPATIBLE`（附逐条错误）；不回退、不自动换载体。
5. **平台依赖锁**：读取根 `platform.lock.json` 并校验 schema / `sourceDigest` / `systems` 与软件目录一致、项目声明系统均在锁内；缺失 → `BUILD_LOCK_MISSING`，不一致 → `BUILD_LOCK_INVALID`。
6. **允许系统闭包**：`declaredSystems` = 剖面挂载项目 `project.json.systems` 并集（排序）；`allowedSystems` = `systemClosure(catalog, declaredSystems)`；非 `client-only` 拓扑把 `host` 作为装配根加入种子再求闭包（`client-only` 不加 `host`，避免纯端侧夹带服务端装配根）。

---

## 3. 拓扑分段（D3）

五种拓扑与分段布局（与 `delivery/I01_build/src/artifact-layout.mjs` 同构）：

| 拓扑 | 分段（id: kind） | 根 `server.mjs` 垫片 | 说明 |
|---|---|---|---|
| `client-only` | `web: static` | 无 | 只产出静态资源分段；不打包项目根 `server.mjs` 与平台服务端入口 |
| `full-integrated` | `server: server` | 有 | 同进程同端口提供页面与 `/api`，常驻 Node |
| `full-separated` | `web: static` + `api: server` | 有（指向 `api`） | 前端静态段与后端常驻段独立 |
| `function` | `web: static` + `api: function` | 有（指向 `api`） | 函数段额外生成 `handler.mjs`（模块级单例 app + `request` 事件转发，无本地监听） |
| `edge-function` | `web: static` + `api: edge-function` | 有（指向 `api`） | 同 function，入口 kind 为 `edge-function` |

### 制品目录布局

```
output/<entry>/
├── artifact.json                 # kaiwu.artifact-manifest/1（制品根清单，含 artifactFingerprint）
├── NOTICES.txt                   # 平台许可 + 携带系统 + 第三方依赖声明
├── sbom.json                     # kaiwu.sbom/1
├── server.mjs                    # 仅存在服务端/函数段时生成：垫片 import './segments/<主段>/server.mjs'
└── segments/<段 id>/
    ├── manifest.json             # kaiwu.segment-manifest/1（自身不计入 contentHash）
    ├── package.json              # 段内包：零第三方依赖 + imports 投影（#层码 / #platform/<sys>）
    ├── shell.config.mjs          # 非 static 段
    ├── server.mjs                # 非 static 段入口（支持 PORT/HOST/KAIWU_PROFILE/KAIWU_DATA_DIR）
    ├── handler.mjs               # 仅 function / edge-function 段
    ├── platform/...              # 仅可达平台代码模块 + 触达层的非代码资产
    └── projects/<项目 id>/...    # 挂载项目源码（排除 tests/、项目 data/、out/build/generated 等；static 段额外排除项目根 server.mjs）
```

### 清单 schema（版本化）

`artifact.json`（`kaiwu.artifact-manifest/1`）：
- `schema`、`profile`、`topology`、`entry`（根入口名，无服务端段为 `null`）
- `platformLock`：`{ schema, digest, platform, systems }`（构建时锁的完整快照 + 锁摘要）
- `declaredSystems[]`：`{ name, version }`（项目声明并集，版本来自锁）
- `systems[]`：`{ name, version, lifecycle }`（实际携带系统并集，版本/生命周期来自锁）
- `segments[]`：`{ id, kind, manifest, contentHash }`
- `licenses[]`（平台与第三方许可条目）、`notices{file,sha256}`、`sbom{file,sha256}`
- `summary`：`{ segments, systems, files, bytes }`（根下除 `artifact.json` 自身外的文件统计）
- `artifactFingerprint`：64 位 sha256

`segments/<id>/manifest.json`（`kaiwu.segment-manifest/1`）：
- `schema`、`segment{id,kind}`、`topology`、`profile`
- `platformLock`（同上快照 + digest）
- `declaredSystems[]`、`systems[]`（同制品口径，本段实际携带）
- `modules[]`：`{ path, sha256, system, layer }`（每段内所有可扫描代码文件；`system` 为 `platform/<系统>`、`project:<项目>` 或 `generated`）
- `layers[]`：`{ path, sha256, files, modules }`（触达层清单与层内容哈希，可重算）
- `licenses[]`
- `summary`：`{ files, bytes, modules, layers, carrier }`
- `contentHash`：本段除 `manifest.json` 自身外全部文件的目录哈希

`sbom.json`（`kaiwu.sbom/1`）：`platform{name,version,license}`、`components[]`（application + 实际携带系统作为 library + 第三方依赖）、`dependencies[]`。

---

## 4. 可复现与内容指纹（D5）

- 规范化字符串：`stableStringify` 递归按键名排序、2 空格缩进、末尾换行；禁止写入时间戳、构建机绝对路径、随机数、主机名。
- 段内容哈希：列出段目录全部文件（相对路径用 `/`），按 `rel` 排序，取 `rel + "\0" + sha256(file) + "\n"` 拼接后的 sha256；忽略段内 `manifest.json` 自身。
- 层哈希：层目录内文件同上口径（相对层目录）。
- 制品指纹：`artifactFingerprint = sha256( Σ "段id\0段kind\0段contentHash\n" + "notices\0" + sha256(NOTICES.txt) + "\n" + "sbom\0" + sha256(sbom.json) + "\n" )`。
- 可复现验收：同输入连续两次构建，`artifact.json` / 各段 `manifest.json` 字节一致、`artifactFingerprint` 相同；制品拷到仓库外任意目录，执行 `node server.mjs` 即可独立启动（零第三方依赖，仅 Node 内置模块）。

---

## 5. 平台依赖锁与模块级裁剪（D4）

### 平台依赖锁 `platform.lock.json`

- 生成/校验：`node platform/delivery/I04_artifact/src/lockfile.mjs --write` / `--check`（全量门禁已登记；修改 catalog 系统版本/生命周期后必须重跑 `--write`）。
- 结构：
  - `schema: "kaiwu.platform-lock/1"`
  - `platform: { name, version, catalogSchema, commit, sourceDigest }`：`commit` 为生成时 git HEAD（来源留痕，不参与一致性比较）；`sourceDigest` 为 catalog schema + 全部系统 `{name,version,lifecycle}` 行的 sha256。
  - `systems: [{ name, version, lifecycle }]`（按 name 排序，与 catalog 系统行完全一致）。
- 一致性门禁：`validatePlatformLock` 校验 schema、`sourceDigest`、`systems` 与 catalog 完全一致、项目声明系统均在锁内；`readPlatformLock` 供构建前 fail-fast。
- 依赖形式：当前为仓库内 workspace 源码 + 锁文件；将来拆为独立版本化发布包时，保持同一锁/清单契约不变。

### 模块级可达性裁剪规则

1. **种子**：
   - 非 `static` 段：`platform/host/C05_composition_root/src/index.mjs`（服务端装配根）+ `shell.config.mjs` + 所有挂载项目可扫描源码；
   - `static` 段：所有挂载项目可扫描源码（排除项目根 `server.mjs`）。
   - 额外层（`project.extraLayers`）可扫描源码也纳入种子。
2. **追踪**：剥离注释后抽取静态 `import ... from`、`export ... from`、`import('literal')`、`require('literal')`；按 `#platform/<sys>` → `platform/<sys>/index.mjs`、`#层码` → catalog 层 `src/index.mjs`、根 `package.json.imports`、相对路径解析；只记录并复制 `platform/` 下真实可达的代码文件。
3. **资产**：被触达层（`platform/<sys>/<layer>/`）内非代码资产（CSS/JSON/SVG 等运行时动态读取文件）随层携带；代码文件只带可达模块。
4. **归属校验**：段内每个平台代码模块归入其 `platform/<sys>`；携带系统必须是 `allowedSystems`（声明系统传递闭包，非 client-only 含 `host` 闭包）的子集，否则 `BUILD_UNDECLARED_SYSTEM`。
5. **Barrel 边界**：系统门面 `platform/<sys>/index.mjs` 与层 `platform/<sys>/<layer>/src/index.mjs` 中既有的 `export *` 重导出（60 条）登记在 `platform/governance/J03_rules/门禁/裁剪边界基线.json`，只减不增；新增整层/整系统 `export *` barrel 由 R-ARCH-16 门禁判红。新代码优先具名导出或按需子路径导入。存量 barrel 造成的闭包放大见技术债 TD-0020。

---

## 6. 许可证、NOTICES 与 SBOM（D3 / 偿还 TD-0016）

- 平台许可从仓库根 `LICENSE` 识别（当前 `AGPL-3.0-only`）。
- 根 `package.json` 的 `dependencies` / `optionalDependencies` 列入第三方清单（当前为零，不虚构条目）。
- `NOTICES.txt` 写明平台许可、平台版本、携带系统列表、全部系统版本、第三方依赖列表；`sbom.json` 列出应用、实际携带系统 library 与第三方组件；两者的 `sha256` 写入 `artifact.json` 并进入 `artifactFingerprint`。
- `files` / `bytes` 为根下除 `artifact.json` 自身外文件统计；`licenses` 同时写入段清单与制品清单。

---

## 7. 发布台账、环境引用与晋升/回滚（D1）

发布台账 `kaiwu.release-log/1`（JSON `{schema, entries}`，追加式）：

### 发布记录 `recordRelease`

必填：`site`、`env`、`commit`、`digest`（制品指纹）；可选：`artifactFingerprint`（缺省等于 `digest`）、`segments`（各段摘要或段 id 列表，深拷贝存入）、`verify`（`unverified` 默认 / `verified`）、`envRef`。

`envRef` 只允许**环境配置引用**：
- `null`（无环境配置引用时）；
- 非空字符串，如 `"env/staging.config.json"`；
- 对象 `{ configRef: "<引用路径/键>", environment?: "<环境名>" }`；只允许 `configRef`、`environment` 两个字段。

**密钥与内联配置禁止入库**（`RELEASE_SECRET_FORBIDDEN` / `RELEASE_ENV_INLINE`）：
- 任意层级字段名命中 `secret|password|passwd|token|credential|api_key|private_key|access_key`（不区分大小写、允许 `-`/`_`）即拒绝；
- `envRef` 对象出现 `configRef`/`environment` 之外的字段（如 `values`、`DATABASE_URL` 等内联值）即拒绝。
- 真正的密钥/环境值由运行环境在 Run 段注入（宿主环境变量/Secret 管理器），不进制品、不进发布台账、不进 Git。

### 晋升 `promoteRelease`

输入：`{ site, digest, fromEnv, toEnv, envRef, verify? }`。
- 源环境必须存在同站点、同 `fromEnv`、同制品指纹（`artifactFingerprint ?? digest`）的发布记录，否则 `RELEASE_NOT_FOUND`；
- 源/目标环境不能相同（`PROMOTE_SAME_ENV`）；晋升必须提供目标环境 `envRef`（`PROMOTE_ENV_REF`），并按上节拒绝密钥/内联字段；
- 新记录复用源记录的 `commit`、`digest`、`artifactFingerprint`、`segments`（原样、不重打包、不改指纹），只换 `env`、`envRef`，并记录 `promotedFrom{env, recordedAt}`；
- 同一制品可从 `staging → prod`、`prod → canary` 等多环境连续晋升，指纹始终一致。

### 验证与回滚

- `verifyRelease(site, digest)`：把匹配发布记录标为 `verified`（用于发布后冒烟结果回写）。
- `recordRollback({ site, reason, revertTo })`：`revertTo` 必须是本站点已有发布记录的指纹，否则 `RELEASE_LOG_UNKNOWN_REVERT`；写入 `rollback` 条目并带 `revertToCommit`。
- 发布与回滚记录均追加写入，不允许原地删除历史；`latestRelease(site)` 返回最后一条发布记录。

### 运行注入口径

- 常驻 Node（`server` 段）：`PORT`、`HOST`、`KAIWU_PROFILE`、`KAIWU_DATA_DIR` 由运行环境注入；默认 `KAIWU_DATA_DIR=<段目录>/data`，`PORT` 默认 `shell.config.mjs` 的 `dev.port`。
- 函数/边缘（`function` / `edge-function` 段）：`handler.mjs` 默认导出 `handler(req, res)`，模块级复用同一个 app 实例，不监听端口；随宿主事件触发执行。
- 静态（`static` 段）：只含静态文件，由静态托管/CDN 直接分发；环境公开配置在构建期/上传前由宿主注入（无服务端密钥）。

---

## 8. 边界、未完成项与复审触发

- 本契约不定义载体能力清单（见 `deployment.md`）与具体云厂商 API（见 I05/I08 适配器）。
- 静态段当前原样拷贝项目与可达平台资产，未做压缩/内容哈希文件名打包；function/edge 入口仅通过本地契约测试，未在热铁盒实测（TD-0019 保持 `unknown`）。
- I08 流水线自动按环境引用执行晋升、I09 IaC 模板、I05 两段实例 overlay/自定义域名/备份仍为后续工作（TD-0016）。
- 存量 60 条 `export *` barrel 未改造（TD-0020），R-ARCH-16 门禁禁止新增；清理后同步缩减基线。
- 复审触发：引入独立包仓库/容器镜像发布、热铁盒 serverless/edge 实测、或清理全部存量 barrel 时。
