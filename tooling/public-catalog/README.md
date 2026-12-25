# 公共发现目录最小构建（阶段 1）

对应架构基线 `architecture/developer-platform-control-center` 分支《Kaiwu 开发者平台与 Control Center 目标架构.md》§3 / §4 / §5.2 / §10 阶段 1。只做静态公共发现面与契约，不建 Control Center、不接真实仓库、不部署生产。

## 输入（权威）与输出（投影）

- 权威契约：`platform/contracts/D08_port/schemas/` 下 `kaiwu-project.schema.json`、`asset.schema.json`、`catalog.schema.json`、`kaiwu-assets-lock.schema.json`、`provenance.schema.json`（已接入 `validate-schemas.mjs --ci`）。
- 权威 fixtures：`platform/delivery/I01_build/tools/fixtures/developer-platform/`（`assets/*.yaml`、`projects/*.json`、`locks/*.json`、`provenance/*.json`）。
- 投影产物：`dist/catalog.json`、`dist/search-index.json`、`dist/index.html`（`dist/` 不入库；`index.html` 为零依赖静态预览，使用 DOM textContent 渲染，无 innerHTML）。

## 命令

```bash
node tooling/public-catalog/build.mjs                 # 构建静态公共目录与预览
node tooling/public-catalog/build.mjs --check         # 校验 allowlist 投影、敏感模式与私有排除
node platform/delivery/I01_build/tools/validate-schemas.mjs --ci  # CI 已调用：9 份 Schema + fixtures + 投影校验
node --test tooling/public-catalog/tests/*.test.mjs   # 6 项契约/投影/确定性测试
```

## 安全规则

- 仅 `publication.visibility=public`、`optIn=true`、`verifiedPublic=true` 且仓库声明为 public 的项目进入索引；私有项目、环境用途与任何凭据引用永不进入公共产物。
- 输出逐文件做 secret scan（`ghp_`、`github_pat_`、`AKIA`、`LTAI`、`RTH_API_KEY=`、私钥头、私有 canary）；资产缺 `license.spdx` / `contractVersion` / `verification` / `exit` 或消费锁与权威许可不一致即拒绝构建。
- 构建失败只影响公共目录状态，不阻断任何产品自身 build/test/deploy。
