# absorb-headless · 无头项目内化落点总览

无头项目（`/Users/mac/Desktop/headless-shell`，MIT，用户自有原创资产）全量内化进本仓的入口。
逐件映射与排除清单见 [迁移账本.json](./迁移账本.json)（16 组 901 件）；登记条目见 `skeleton/J_governance/J02_docs/内化登记.json` 的 `headless-shell`。

## 口径

- 分层仓是唯一主仓；原无头仓只读归档，不再开发。
- 统一 `.mjs` 零依赖栈：**不把 TS/React/Vite/pnpm 带进地基**；该转的转，该合并的合并。
- 重叠设计资产并入 A10 `absorbed/无头设计系统`，与 admin-blue / cooladmin 多套并存（A10 门禁 R12 独立清点）。
- `absorbed/` 是保真存档区：原样保留、不改不译、不进验收台单页、不参与本层规则（依赖方向/设计系统/文档门禁均已识别并豁免）；S31 起全部运行时类别均已有 `.mjs` 等价物并接线，原件只作血统对照/取证（不参与运行）。

## 落点速查

| 无头资产 | 落点 | 方式 |
|---|---|---|
| `foundation/kernel/domain`（63） | `skeleton/D_domain/D07_bounded_context/src`（58）+ 移出 H07/H01/E08（5） | 转译 `.mjs` 已归位 |
| `foundation/kernel/ports`（24） | `D08_port/contracts`（13 份运行时契约 md）+ `D08_port/absorbed/无头接口契约`（原件对照） | 已归位 `.md` 契约；原件存档 |
| `foundation/kernel/compose`（9） | `C_application/C05_composition_root/src/compose` | 转译 `.mjs` 已归位（25 测试过） |
| `foundation/kernel/defaults`（5） | `F_infrastructure/F07_kernel_capability/src`（合并：clock/id/password/random 同义去重，补 logger.mjs） | 去重合并 |
| `foundation/kernel/design`（176） | `A_client/A10_design_system/absorbed/无头设计系统` | 保真存档（多套并存） |
| `foundation/frontends`（168） | 运行时等价：`A08_rendering/src/{dom,react,vue,native,web-component,string}.mjs` + `I02` 生成薄绑定 + `A01/A02` 无头渲染/控制器；原件 `A01_view/absorbed/无头前端` | 已去框架改写并接线；原件存档对照 |
| `foundation/backends`（41） | 运行时等价：`E04_persistence/src`（memory/local/sqlite/postgres/turso/kv/remote/sql）+ `F04_auth`（betterauth/memory）+ `F06_notification`（mail-http ZeptoMail）；原件 `E04_persistence/absorbed/无头后端` | 已转 `.mjs` 并接线；原件存档对照 |
| `foundation/deploys`（25）+ `deploy-server`（1） | 运行时等价：`I_delivery/I05_deploy`（部署清单/kinds/targets）+ `C05` 交付构建 + 根 `启动.mjs build`；原件 `I05_deploy/absorbed` | 已接线；原件存档（排除 `.local` 运行态凭据/部署包） |
| `foundation/tools`（82） | 运行时等价：`J06_scripts/脚本` 门禁脚本 + `I01_build` 生成器；原件 `J06_scripts/absorbed/无头工具`（含视觉快照） | 已改写接线；原件存档对照 |
| `foundation/tests`（19） | `J_governance/J07_fixtures/absorbed/无头测试` | 保真存档 |
| `foundation/文档`（34） | `J_governance/J02_docs/absorbed/无头文档` | 保真存档 |
| `foundation/技能`（4） | `J_governance/J04_skills/absorbed/无头技能` | 保真存档 |
| `projects/cockpit`（205） | `projects/cockpit`（host 标准项目，21 页）；重复存档已删（Git 留痕） | 已按标准重建并运行 |
| `AGENTS/` + 根文件（45+3） | `example/absorb-headless/源码控制面` | 保真存档 |

## 排除（不入库、不丢失）

- `foundation/deploys/**/.local/**`：运行态凭据（credentials.json）与部署 zip/sqlite/log/pid —— 凭据禁止入库，原仓保留。
- `.DS_Store`、`projects/cockpit/.git`（嵌套独立仓历史）、`kaiwu-*`/`output`（可重建产物）。
