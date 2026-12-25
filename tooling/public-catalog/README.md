# 公共发现目录构建器（静态预览阶段）

> **当前状态：仅静态公共发现面与信任策略原型，不是生产登记服务或生产发布系统。** 尚无可接受真实用户身份、GitHub App/OIDC 授权、登记状态机和生产核验输入的服务端适配器。不得将测试 fixture 或本地预览作为真实项目公开认证。

## 目标与非目标

目标：
- 用机器可验证的契约表达项目声明、服务端登记、仓库核验和公开决策。
- 将公开资格判断集中在纯策略函数 `evaluatePublication`，默认 fail closed。
- 对项目和能力资产分别执行最小字段 allowlist。
- 将多文件发布构建为不可变版本目录，并通过单一 `current.json` 指针原子切换。

非目标：
- 不实现注册 UI、用户身份认证、GitHub App 安装回调、OIDC 验签或生产登记状态机。
- 不连接真实 GitHub API，不接受仓库自报字段作为核验事实。
- 不部署生产、不创建真实外部资源、不替用户授予权限。

## 四类数据与信任边界

1. `kaiwu.project.json`（ProjectDeclaration）：项目自报，只表达项目定位、仓库声明和明确的 `publication.optIn`；不包含 visibility、verifiedPublic、verifiedAt 等核验事实。
2. `ProjectRegistration`：服务端登记记录，绑定 repositoryId、ownerId、GitHub installationId、registrationRevision 和 initialBinding；不能由项目仓库自行伪造。
3. `RepositoryVerification`：服务端授权 GitHub adapter 产生的核验快照，必须绑定同一 registrationRevision、installationId、repositoryId、ownerId，并包含核验时间、过期时间和明确的许可证证据状态/摘要。
4. `PublicationDecision`：由纯函数计算；身份、登记版本、安装授权、公开状态、用户 opt-in、核验新鲜度或许可证证据任一不满足，均不得进入公开目录。

当前没有生产适配器。测试输入只能由 `test-adapter.mjs` 显式注入；CLI 只有在 `--preview-test-adapter` 下才允许读取测试 fixture。

## 公开字段边界

### 项目条目

仅允许：
`projectId / name / summary / platform / repositoryUrl / license / maintenanceStatus / lastVerifiedAt`。

`repositoryUrl` 必须由服务端核验后的 canonicalFullName 生成，不能直接使用项目声明中的任意 URL。

### 能力资产条目

仅允许：
`assetId / name / type / version / status / summary / license.spdx / contractVersion / delivery.mode`。

禁止向公共目录投影内部 source 路径、verification 命令、升级命令、卸载命令、数据影响说明、内部 owner 或内部适配器信息。公开投影采用 allowlist，而不是从内部 manifest 复制后再尝试删除敏感字段。

## 发布完整性

- 每个 build 写入独立 content-addressed release 目录。
- manifest 固定列出 `catalog.json`、`index.html`、`search-index.json`，逐文件校验字节数和 SHA-256。
- 发布前重新校验已存在的同 buildId release，拒绝复用损坏目录。
- 拒绝符号链接、路径穿越和非预期文件集。
- `previous.json` 在当前指针切换前准备完成；`current.json` 的原子 rename 是唯一发布提交点。
- 至少保留当前和上一版本；当前版本读取失败时 fail closed。当前尚无自动回滚命令，回滚需由受控发布操作执行。

## 输入与输出

- Schema：`archive/legacy-platform/contracts/D08_port/schemas/` 下的 project、registration、verification、decision、asset、catalog 等契约。
- 声明与资产预览 fixture：`archive/legacy-platform/delivery/I01_build/tools/fixtures/developer-platform/`。
- 测试专用登记/核验 fixture：`tooling/public-catalog/test-fixtures/`。
- 输出：`dist/catalog.json`、`dist/search-index.json`、`dist/index.html`。

## 命令

```bash
node tooling/public-catalog/build.mjs
# fail closed：缺少显式 registration / verification 输入时拒绝构建

node tooling/public-catalog/build.mjs --preview-test-adapter
# 仅受控测试与静态预览；不代表生产信任来源

node tooling/public-catalog/build.mjs --check --preview-test-adapter
node archive/legacy-platform/delivery/I01_build/tools/validate-schemas.mjs --ci
node --test tooling/public-catalog/tests/*.test.mjs
```

## 后续生产化前置条件

1. 独立登记服务与数据库状态机：rejected/revoked/expired 等终态不可被旧请求复活；每次状态变化使用单调 revision。
2. OIDC 身份验签与 GitHub App installation 交叉绑定：issuer、audience、subject、repository_id、workflow_ref、actor、installationId 必须按信任策略绑定。
3. 仓库核验必须携带 registrationRevision；发布时检查 revision fencing、核验有效期和用户重新授权。
4. 真实许可证扫描、第三方依赖许可证审查和证据摘要生成。
5. 生产发布工作流必须单写者/并发组、审计日志、预览、回滚和发布后验证。
6. 独立安全审查覆盖并发、重放、权限撤销、仓库转移、身份交叉绑定、部分写入和恢复。
