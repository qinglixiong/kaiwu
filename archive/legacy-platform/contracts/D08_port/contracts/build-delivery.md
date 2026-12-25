# Build & Delivery 契约（D08 端口 · 构建–发布–运行三段分离、拓扑分段与不可变制品）

状态：新增（S68-BUILD + 复审补丁；平台依赖锁、浏览器运行时资产与裁剪边界口径见规则 R-ARCH-14 / R-ARCH-16）
一句话：**构建**把项目声明与平台依赖锁固化成带内容指纹、按拓扑分段的不可变制品；**发布**只登记「制品指纹 + 环境配置引用」（不含密钥）；**运行**只注入环境配置。同一制品可原样晋升到多个环境，不重打包。

相关契约：
- 拓扑轴 × 载体 provides × 适配器实例：见同目录 [`deployment.md`](./deployment.md)（部署形态与能力口径的唯一事实源；本契约只消费其结果，不重复定义载体能力）。
- 交付包 × 运行位置 × 部署单元/发布方式：见同目录 [`delivery-runtime-matrix.md`](./delivery-runtime-matrix.md)（S71 新增；本契约只管轴 A 构建分段，轴 B 运行位置与轴 C 部署单元/同目录上传/同源/会话由矩阵承接，现有 `target-plan.mjs` 对齐缺口由 S72 收口）。
- 运行时执行模型差异与开发期可移植红线：见同目录 [`runtime-portability.md`](./runtime-portability.md)（S71B 新增；构建投影前先按其中红线组织业务，转不过去的能力在构建期选降级实现/延迟实现；无实现格列平台缺口，不报开发者错）。
- 项目能力选用声明：`project.json.systems` 与 `shell.config.mjs`；项目特性画像：`platform/governance/J04_skills/技能/项目特性/SKILL.md`。

单一事实源：
- 构建实现：`platform/host/C05_composition_root/src/app/build.mjs`（入口 `buildDelivery`）；纯函数契约内核：`platform/host/C05_composition_root/src/app/build-contract.mjs`（由 `#c05` 导出）；浏览器运行时资产单一事实源：`platform/host/C05_composition_root/src/app/runtime-assets.mjs`（宿主 `/framework/*` 路由与构建产物共同消费）。
- 制品/锁工具面：`platform/delivery/I04_artifact/src/index.mjs`（re-export 同一内核，不另造第二套指纹口径）；锁 CLI：`platform/delivery/I04_artifact/src/lockfile.mjs`。
- 平台依赖锁：仓库根 `platform.lock.json`（schema `kaiwu.platform-lock/2`，含每系统源码内容摘要 `contentDigest`），平台依赖版本与运行时代码完整性唯一事实源。
- 发布与回滚台账：`platform/delivery/I07_release/src/release-log.mjs`（schema `kaiwu.release-log/1`）。
- 拓扑分段布局对账源：`platform/delivery/I01_build/src/artifact-layout.mjs`（`TOPOLOGY_SEGMENTS` 与其由 `build-model.test.mjs` 逐拓扑对账，防漂移）。
- 部署特性矩阵：`platform/governance/J02_docs/部署特性矩阵.json`（兼容校验读取）。

---

## 0. 关联

安全投影（权限×认证×数据端×运行形态、数据端 L0–L3、信任模型匹配、R1–R5 平台处理与风险告知）见 [`security-projection.md`](./security-projection.md)；运行自由度/能力向量（C1–C9）与降级实现实现格见 [`runtime-portability.md`](./runtime-portability.md) §0.0/§0-C。构建分段时除运行阶梯/可移植能力外，按目标画像能力向量求解实现格；报告统一为“功能 × 档位实现表 + 运行环境风险告知 + 平台缺口清单”，默认不裁剪任何模块/用例（仅物理无实现/无硬件或用户显式范围才裁）。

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
   - 所有 `deployment.requires` 与 `deployment.adapters[].requires` 必须 `requires ⊆ provides`（逐键 `true` 才算通过；`false` 或 `unknown` 均判不兼容，不猜）；
   - 适配器实例按 `adapter/id/engine` 在矩阵 `adapters` 里解析模板（`engine` 归一化 `node:` 前缀），实例 `requires` 与模板 `requires` 合并后校验；`edge-function` 拓扑另做**边缘禁引擎**校验：模板依赖矩阵 `hostingForms.edge.provides=false` 的能力（`nodeSqlite` / `persistentFs` 等）时抛 `BUILD_INCOMPATIBLE` 并标明「边缘函数禁引擎」（如 `sqlite`、`sqlite_file`、`json_file`、`fs` 及显式 `node:sqlite`）。
   失败 → `BUILD_INCOMPATIBLE`（附逐条错误）；不回退、不自动换载体。
5. **平台依赖锁**：读取根 `platform.lock.json` 并校验 schema（`/2`）/ `sourceDigest` / `systems`（版本、生命周期与各系统 `contentDigest`）与当前软件目录源码一致、项目声明系统均在锁内；平台源码变更未 `--write` 重锁即报错。缺失 → `BUILD_LOCK_MISSING`，不一致 → `BUILD_LOCK_INVALID`。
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
├── sbom.json                     # CycloneDX 1.5 JSON（行业标准物料清单）
├── server.mjs                    # 仅存在服务端/函数段时生成：垫片 import './segments/<主段>/server.mjs'
└── segments/<段 id>/
    ├── manifest.json             # kaiwu.segment-manifest/1（自身不计入 contentHash）
    ├── runtime-assets.json       # kaiwu.runtime-assets/1：/framework/* URL → 段内文件映射（显式运行时资产清单）
    ├── package.json              # 段内包：零第三方依赖 + imports 投影（#层码 / #platform/<sys>）
    ├── shell.config.mjs          # 非 static 段
    ├── server.mjs                # 非 static 段入口（支持 PORT/HOST/KAIWU_PROFILE/KAIWU_DATA_DIR）
    ├── handler.mjs               # 仅 function / edge-function 段
    ├── framework/...             # 仅 static 段：浏览器运行时资产按 URL 镜像（/framework/a01/standard.mjs → framework/a01/standard.mjs 等）
    ├── platform/...              # 仅可达平台代码模块 + 触达层的非代码资产 + 非 static 段的浏览器运行时资产（/framework/* 宿主从 platform/ 读盘）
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
- `runtimeAssets`：`{ manifest: 'runtime-assets.json', count, sha256 }`（显式浏览器运行时资产清单摘要；所有段必有）
- `summary`：`{ files, bytes, modules, layers, carrier, runtimeAssets }`
- `contentHash`：本段除 `manifest.json` 自身外全部文件的目录哈希

`sbom.json`（**CycloneDX 1.5 JSON**，`bomFormat: "CycloneDX"`、`specVersion: "1.5"`、`version: 1`）：
- `metadata.component`：`{ type: "application", bom-ref, name, version, licenses[] }`（平台应用 + 平台许可）
- `components[]`：实际携带系统作为 `type: "library"`（`bom-ref`/`name` 为 `system:kaiwu/<name>`，含 `version`、`licenses[]` 与 `kaiwu:lifecycle` 属性）+ 第三方依赖 library（当前零依赖不虚构）
- `dependencies[]`：根应用 `dependsOn` 全部携带系统与第三方组件，各组件自身 `dependsOn: []`（满足 CycloneDX dependency graph 形状）
- 不含时间戳，保持可复现；`sha256` 写入 `artifact.json` 并进入 `artifactFingerprint`。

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

- 生成/校验：`node platform/delivery/I04_artifact/src/lockfile.mjs --write` / `--check`（全量门禁已登记；修改 catalog 系统版本/生命周期或任一系统运行时代码/资产后必须重跑 `--write`）。
- 结构：
  - `schema: "kaiwu.platform-lock/2"`（行业 lockfile 语义：版本 + integrity）
  - `platform: { name, version, catalogSchema, commit, sourceDigest }`：`commit` 为生成时 git HEAD（来源留痕，不参与一致性比较）；`sourceDigest` 为 catalog schema + 全部系统行（含 `contentDigest`）的 sha256。
  - `systems: [{ name, version, lifecycle, contentDigest }]`（按 name 排序；`contentDigest` 为系统运行时文件树内容哈希：系统目录内相对路径排序 + `rel\0sha256\n` 拼接后 sha256，排除 `tests/docs/data/node_modules/dist/out/absorbed/evidence/coverage/.local`、`*.test.mjs`、`README.md`、`catalog-info.yaml`）。
- 一致性门禁：`validatePlatformLock({ lock, catalog, rootDir, declaredSystems })` 校验 schema、`sourceDigest`、`systems` 版本/生命周期、每个系统 `contentDigest` 与当前源码一致、项目声明系统均在锁内；平台源码变更但未 `--write` 重锁会报 `contentDigest`/`sourceDigest` 不一致；缺失/损坏锁分别抛 `BUILD_LOCK_MISSING`/`BUILD_LOCK_INVALID`，`readPlatformLock` 供构建前 fail-fast。
- 依赖形式：当前为仓库内 workspace 源码 + 锁文件；将来拆为独立版本化发布包时，保持同一锁/清单契约不变。

### 模块级可达性裁剪规则

1. **种子**：
   - 非 `static` 段：`platform/host/C05_composition_root/src/index.mjs`（服务端装配根）+ `shell.config.mjs` + 所有挂载项目可扫描源码；
   - `static` 段：所有挂载项目可扫描源码（排除项目根 `server.mjs`）。
   - 额外层（`project.extraLayers`）可扫描源码也纳入种子。
2. **追踪**：剥离注释与模板字符串后抽取静态 `import ... from`、`export ... from`、`import('literal')`、`require('literal')`；按 `#platform/<sys>` → `platform/<sys>/index.mjs`、`#层码` → catalog 层 `src/index.mjs`、根 `package.json.imports`、相对路径解析；只记录并复制 `platform/` 下真实可达的代码文件。以 `/` 开头的浏览器根 URL（如 `/framework/a01/standard.mjs`）**不进入 Node 闭包解析**，统一由第 3 条显式运行时资产清单携带。
3. **浏览器运行时资产（显式建模，不靠闭包碰运气）**：`runtime-assets.mjs` 声明 `/framework/*` 路由映射（`a01→app-shell/A01_view/src`、`a05→client-runtime/A05_compute/src`、`a08→design-system/A08_rendering/src`、`a10→design-system/A10_design_system`），A10 仅取运行时候选子集（`tokens/generated`、`components/**/*.css`、`shells/**/*.css|*.mjs|*.js`、`icons/svg`、`src`、`registry`、`geometry`，排除 docs/tests/dist 等）。每个段必带 `runtime-assets.json`（`kaiwu.runtime-assets/1`，`routes[]` + `entries[{url,file,source}]`）并在段清单记 `runtimeAssets{manifest,count,sha256}`：
   - 非 `static` 段：资产复制到段内 `platform/...`，宿主 `server-host-router` 通过同一 `runtime-assets.mjs` 的 `resolveFrameworkFile` 按 URL 读盘提供服务；
   - `static` 段：资产按 URL 镜像到段内 `framework/<layer>/...`（`/framework/a01/standard.mjs` 对应 `framework/a01/standard.mjs`），`runtime-assets.json` 给出 URL→段内文件的完整映射，静态托管无需改写规则即可访问；段清单的 `modules/layers` 也按 `framework/<layer>/...` 归属回对应系统/层。
   - 触达层内其他非代码资产（CSS/JSON/SVG 等）仍随层携带；两者合并构成运行时资产全集。
4. **归属校验**：段内每个平台代码模块归入其 `platform/<sys>`（`static` 段的 `framework/<layer>/...` 按路由层映射回对应系统/层）；携带系统必须是 `allowedSystems`（声明系统传递闭包，非 client-only 含 `host` 闭包）的子集，否则 `BUILD_UNDECLARED_SYSTEM`。
5. **Barrel 边界**：系统门面 `platform/<sys>/index.mjs` 与层 `platform/<sys>/<layer>/src/index.mjs` 中既有的 `export *` 重导出（60 条）登记在 `platform/governance/J03_rules/门禁/裁剪边界基线.json`，只减不增；新增整层/整系统 `export *` barrel 由 R-ARCH-16 门禁判红。新代码优先具名导出或按需子路径导入。存量 barrel 造成的闭包放大见技术债 TD-0020。
6. **动态 import 防回退**：平台运行时代码（catalog 中除 `delivery/quality/governance/developer-portal` 之外的系统源码）不得新增非字面量动态 `import(...)`（如 `fileURLToPath` 拼路径），否则裁剪无法追踪漏文件；存量 `server-host-context.mjs` 2 处（加载挂载项目自身 server/page view，项目目录整带）登记在 `platform/governance/J03_rules/门禁/动态导入基线.json`，只减不增。需要按路径/URL 加载的平台资源必须登记 `runtime-assets.mjs`。

---

## 6. 许可证、NOTICES 与 SBOM（D3 / 偿还 TD-0016）

- 平台许可从仓库根 `LICENSE` 识别（当前 `AGPL-3.0-only`）。
- 根 `package.json` 的 `dependencies` / `optionalDependencies` 列入第三方清单（当前为零，不虚构条目）。
- `NOTICES.txt` 写明平台许可、平台版本、携带系统列表、全部系统版本、第三方依赖列表；`sbom.json` 采用 **CycloneDX 1.5 JSON**（`bomFormat/specVersion/version/metadata.component/components/dependencies`，携带系统为带 `bom-ref` 与许可证的 library，第三方依赖不虚构）；两者的 `sha256` 写入 `artifact.json` 并进入 `artifactFingerprint`。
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
- `recordRollback({ site, reason, revertTo, env? })`：`revertTo` 必须是本站点（指定 `env` 时为该环境）已有发布记录的指纹，否则 `RELEASE_LOG_UNKNOWN_REVERT`；未指定 `env` 时取匹配发布记录的环境；写入带 `env`、`fromDigest`（回滚前该环境当前指纹）、`revertToCommit` 的 `rollback` 条目。
- **每环境当前生效指针** `currentRelease(site, env)`：按条目追加顺序归并该 `(site, env)` 的当前生效制品——`recordRelease`（含晋升写入的 release 条目）把指针指向新指纹，`recordRollback` 把指针指向 `revertTo`；返回对应发布记录并附 `currentDigest`、`rolledBackBy`（无回滚为 `null`）；不同环境互不影响。`latestRelease(site, env?)` 可选按环境过滤，仅表示最近一条发布记录，不代表回滚后的生效指针。
- 发布与回滚记录均追加写入，不允许原地删除或改写历史。

### 运行注入口径

- 常驻 Node（`server` 段）：`PORT`、`HOST`、`KAIWU_PROFILE`、`KAIWU_DATA_DIR` 由运行环境注入；默认 `KAIWU_DATA_DIR=<段目录>/data`，`PORT` 默认 `shell.config.mjs` 的 `dev.port`。
- 函数/边缘（`function` / `edge-function` 段）：`handler.mjs` 默认导出 `handler(req, res)`，模块级复用同一个 app 实例，不监听端口；随宿主事件触发执行。
- 静态（`static` 段）：只含静态文件，由静态托管/CDN 直接分发；环境公开配置在构建期/上传前由宿主注入（无服务端密钥）。

---

## 8. 边界、未完成项与复审触发

- 本契约不定义载体能力清单（见 `deployment.md`）与具体云厂商 API（见 I05/I08 适配器）。
- **静态段打包现状与触发条件（TD-0016）**：当前静态段原样拷贝项目文件与浏览器运行时资产，并按 URL 镜像 `/framework/*`（`runtime-assets.json` 映射齐备），但**不做压缩、不生成内容哈希文件名、不做 bundle/分包**。触发升级的条件（满足任一即排期引入压缩 + contenthash 打包）：① 首个面向公网正式部署的静态段；② 单段体积 > 5MB 或首屏关键 JS/CSS 合计 > 1MB；③ I05 静态目标要求 immutable 长缓存；④ 到期复审（TD-0016）。在此之前静态托管按文件原名+映射表分发即可，不影响功能正确性。
- **function / edge-function 现状（TD-0019）**：`handler.mjs` 与边缘禁引擎校验仅通过本地契约/分段测试，尚未在热铁盒 serverless/edge 实测；矩阵中相关 `unknown` 能力保持不猜，上线前必须实测回填。
- I08 流水线自动按环境引用执行晋升、I09 IaC 模板、I05 两段实例 overlay/自定义域名/备份仍为后续工作（TD-0016）。
- **分段 ≠ 部署单元 ≠ 运行位置（S71 审计，S72 对齐）**：本契约只定义轴 A 分段；同目录一次上传（热铁盒静态 + `.node.js`）、两包同机两进程（反代同源）、两包异机、静态前端 + 外部中心库等场景的部署单元/运行位置/同源/会话尚未进入现有 `target-plan` 与 `部署特性矩阵.json`，按 [`delivery-runtime-matrix.md`](./delivery-runtime-matrix.md) 对齐。
- 存量 60 条 `export *` barrel 未改造（TD-0020），R-ARCH-16 门禁禁止新增；清理后同步缩减基线。
- 复审触发：引入独立包仓库/容器镜像发布、热铁盒 serverless/edge 实测、清理全部存量 barrel，或静态段达到上述打包触发条件时。
