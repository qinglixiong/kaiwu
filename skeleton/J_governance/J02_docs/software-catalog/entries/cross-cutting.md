<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝J_governance/J02_docs/software-catalog/catalog.json；重跑 node skeleton/I_delivery/I01_build/generators/software-catalog/build.mjs -->

# cross-cutting · 运行支撑

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/cross-cutting` |
| Domain | delivery-runtime |
| Owner | `group:platform/cross-cutting` |
| Lifecycle | production |
| 一句话职责 | 可观测、配置、特性开关、安全、弹性、并发、国际化、隐私 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `cross-cutting/observability` | 可观测接口 | `H_cross_cutting/H01_observability/src` |

## 依赖（dependsOn / consumesApis）

不依赖其他系统。

## 被依赖（反向）

[ai-platform](./ai-platform.md)、[ai-platform](./ai-platform.md)

## 归位层（8 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| H01 | H01 可观测性层 | library | production | `H_cross_cutting/H01_observability` |
| H02 | H02 配置层 | library | production | `H_cross_cutting/H02_config` |
| H03 | H03 特性开关层 | library | production | `H_cross_cutting/H03_feature_flag` |
| H04 | H04 安全层 | library | production | `H_cross_cutting/H04_security` |
| H05 | H05 弹性层 | library | production | `H_cross_cutting/H05_resilience` |
| H06 | H06 幂等与并发层 | library | production | `H_cross_cutting/H06_concurrency` |
| H07 | H07 国际化与本地化层 | library | production | `H_cross_cutting/H07_i18n` |
| H08 | H08 隐私与合规层 | library | production | `H_cross_cutting/H08_privacy` |

## 验收信号

- 目录门禁：`node skeleton/J_governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
