<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# contracts · 契约与协议

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/contracts` |
| Domain | core |
| Owner | `group:platform/contracts` |
| Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 资源契约、模块契约、系统契约、端口声明与错误码词表 |

## 适用场景（whenToUse）

- 定义资源契约、模块契约、系统契约或端口声明
- 需要统一错误码词表与动作错误契约

## 不适用场景（whenNotToUse）

- 运行期业务编排逻辑
- 替代领域层的端口实现

## 示例（examples）

- `projects/crud-kit`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：契约声明与协议工具定版 |

## 系统门面命名空间

入口 `platform/contracts/index.mjs`，按层命名空间导出（不做扁平合并，避免同名导出碰撞）：

| 命名空间 | 来源模块 |
|---|---|
| `contract` | `platform/contracts/B07_contract/src/index.mjs` |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `contracts/resource` | 资源契约协议 | `contracts/B07_contract/contracts` |
| `contracts/ports` | 端口声明 | `contracts/D08_port/contracts` |

## 依赖（dependsOn / consumesApis）

不依赖其他系统。

## 被依赖（反向）

[app-shell](./app-shell.md)、[client-runtime](./client-runtime.md)、[resource-engine](./resource-engine.md)、[integration](./integration.md)、[host](./host.md)、[delivery](./delivery.md)、[cross-cutting](./cross-cutting.md)、[governance](./governance.md)、[ai-platform](./ai-platform.md)

## 归位层（2 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| B07 | B07 协议与契约层 | library | production | `contracts/B07_contract` |
| D08 | D08 端口层 | library | production | `contracts/D08_port` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
