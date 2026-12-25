# 公共发现目录构建器

> 状态：prototype / 静态公共发现面原型；不是生产登记服务、认证服务或生产发布系统。

## 目标

把项目声明、服务端登记、仓库核验和公开决策分开建模，并由纯策略计算公开资格。公共输出采用字段 allowlist 和不可变版本目录，避免将内部凭证、权限、源代码路径或核验细节泄漏到公共目录。

## 非目标与当前边界

当前实现：
- 不连接真实 GitHub API；
- 不执行真实 OIDC/JWT 密码学验签；
- 不实现 GitHub App 安装回调或生产登记状态机；
- 不接受项目仓库自报字段作为身份/仓库核验事实；
- 使用显式注入的 fake/test adapters 和 fixtures；
- 不部署、不创建真实外部资源、不替用户授予权限。

测试 fixture 和静态预览不能作为真实用户或项目的公开认证依据。生产化必须另行实现身份验证、授权、登记状态机、版本 fencing、真实许可证证据、审计和恢复。

## 信任模型

1. ProjectDeclaration：项目自报，只表达定位、仓库声明和 opt-in。
2. ProjectRegistration：服务端登记，绑定 repository/owner/installation 和单调 revision。
3. RepositoryVerification：授权 GitHub adapter 产生的核验快照，绑定同一登记 revision，并具有新鲜度。
4. PublicationDecision：由纯策略计算；身份、登记、安装授权、公开状态、用户 opt-in、核验新鲜度和许可证据任一不满足均 fail closed。

公共项目与能力资产分别使用 allowlist。公开 URL 必须来自已核验的 canonical repository identity，不直接信任声明中的任意 URL。

## 完整性边界

- 构建到独立不可变 release 目录；
- manifest 对固定输出文件记录字节数和 SHA-256；
- 拒绝符号链接、路径穿越和非预期文件集；
- `current.json` 原子切换是唯一发布提交点；
- 保留当前与上一版本；
- 当前版本损坏时 fail closed；回滚必须由受控发布流程完成。

共享领域 Schema 的唯一 owner 与迁移边界见 [tooling/shared README](../shared/README.md)。

## 当前实现债务

实现和测试仍主要为第一方 MJS，按 ADR-0073 迁移；部分 Schema 和验证器仍引用 `archive/legacy-platform/` 中的历史 D08/I01 文件。这些文件当前仍有代码消费者，但不是长期规范源。执行 AI 必须先迁移 Schema 到当前 `platform/public/contracts/` 或治理契约 owner，再退役历史路径。

## 本地验证

以下命令是当前原型实现入口，运行前应以仓库当前代码和帮助确认参数：

```bash
node tooling/public-catalog/build.mjs
node tooling/public-catalog/build.mjs --preview-test-adapter
node tooling/public-catalog/build.mjs --check --preview-test-adapter
node --test tooling/public-catalog/tests/*.test.mjs
```

第一条命令在缺少真实登记/核验输入时应 fail closed；`--preview-test-adapter` 仅用于测试和静态预览，不代表生产信任来源。

## 生产化前置条件

- 独立登记服务和持久化状态机；
- OIDC 验签与 GitHub App installation/repository/owner 交叉绑定；
- 登记 revision fencing、撤销和重放保护；
- 真实许可证/第三方依赖审查证据；
- 单写者并发策略、审计、预览、回滚和发布后验证；
- 对权限撤销、仓库转移、并发、部分写入和恢复的独立安全审查。
