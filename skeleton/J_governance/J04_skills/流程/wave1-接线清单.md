# Wave1 接线清单（工人提交后逐层接回统一入口）

> 状态：**已接线**（2026-12-20）。工人四分支（wave1/e、dc、fh、ai）已合并入 main，E 域以工人版为准整树重置，
> D/C 目录归位 src/tests 后的 import 已统一改写，I03 parity 已适配工人 E 域 API（createSqlDataSource + ensureSchema + 布尔存储归一）。
> 接回＝下列行已加入 `J06_scripts/脚本/检查全部.mjs` 的 steps，产物已重生成。

| 层 | 测试（相对 skeleton/） |
|---|---|
| E01 | E_data/E01_repository/tests/repository.test.mjs |
| E02 | E_data/E02_orm/tests/orm.test.mjs |
| E03 | E_data/E03_cache/tests/cache.test.mjs |
| E04 | E_data/E04_persistence/tests/{data-source-contract,sql-adapters}.test.mjs |
| E08 | E_data/E08_migration/tests/migration.test.mjs |
| F04 | F_infrastructure/F04_auth/tests/auth-contract.test.mjs |
| F07 | F_infrastructure/F07_kernel_capability/tests/{clock-contract,id-contract,logger-contract,random-crypto}.test.mjs |
| H01 | H_cross_cutting/H01_observability/tests/{logger,metrics,tracing}.test.mjs |
| H02 | H_cross_cutting/H02_config/tests/config.test.mjs |
| H04 | H_cross_cutting/H04_security/tests/security.test.mjs |
| D02 | D_domain/D02_aggregate/tests/aggregate-root.test.mjs |
| D03 | D_domain/D03_entity/tests/entity.test.mjs |
| D04 | D_domain/D04_value_object/tests/{value-object,query-kernel}.test.mjs |
| D06 | D_domain/D06_invariant/tests/{invariant,optimistic-concurrency,state-machine}.test.mjs |
| C01 | C_application/C01_service/tests/service.test.mjs |
| C05 | C_application/C05_composition_root/tests/{composition-root,routing}.test.mjs |
| A03 | A_client/A03_state/tests/{state,store}.test.mjs |
| A06 | A_client/A06_data_access/tests/{memory_data_source,remote_data_source}.test.mjs |
| I03 | I_delivery/I03_test/tests/{b07_wire_contract,parity,swap_store_zero_change,e2e_skeleton}.test.mjs |

## 合并产物正确命令（cwd＝仓库根，勿 cd skeleton）
node skeleton/I_delivery/I01_build/build-all.mjs
node skeleton/J_governance/J06_scripts/脚本/生成层卡.mjs
node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs
（在干净 worktree 根跑，再把改动文件拷回主目录提交；切勿 cd skeleton 后跑，会写出双层 skeleton/skeleton 杂散目录。）