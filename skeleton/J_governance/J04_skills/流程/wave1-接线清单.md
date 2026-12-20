# Wave1 接线清单（工人提交后逐层接回统一入口）

> 状态：待接线。工人实现尚未提交闭合前，统一入口不声明其层内测试（否则干净检出缺源误红）。
> 接回时机：该层工人已 commit 且其测试在干净检出可跑通。接回＝把对应行加回 `J06_scripts/脚本/检查全部.mjs` 的 steps，并重生成产物。

| 层 | 测试（相对 skeleton/） |
|---|---|
| E01 | E_data/E01_repository/tests/repository.test.mjs |
| E02 | E_data/E02_orm/tests/{consistency,query-parity,relational}.test.mjs |
| E03 | E_data/E03_cache/tests/cache.test.mjs |
| E04 | E_data/E04_persistence/tests/{adapters,contract,contract-suite}.test.mjs |
| E08 | E_data/E08_migration/tests/migration.test.mjs |
| F04 | F_infrastructure/F04_auth/tests/auth-contract.test.mjs |
| F07 | F_infrastructure/F07_kernel_capability/tests/{clock-contract,id-contract,logger-contract,random-crypto}.test.mjs |
| H01 | H_cross_cutting/H01_observability/tests/{logger,metrics,tracing}.test.mjs |
| H02 | H_cross_cutting/H02_config/tests/config.test.mjs |
| H04 | H_cross_cutting/H04_security/tests/security.test.mjs |
| D02 | D_domain/D02_aggregate/aggregate-root.test.mjs |
| D03 | D_domain/D03_entity/entity.test.mjs |
| D04 | D_domain/D04_value_object/{value-object,query-kernel}.test.mjs |
| D06 | D_domain/D06_invariant/{invariant,optimistic-concurrency,state-machine}.test.mjs |
| C01 | C_application/C01_service/service.test.mjs |
| C05 | C_application/C05_composition_root/{composition-root,routing}.test.mjs |
| A03 | A_client/A03_state/tests/{state,store}.test.mjs |
| A06 | A_client/A06_data_access/tests/{memory_data_source,remote_data_source}.test.mjs |
| I03 | I_delivery/I03_test/tests/{b07_wire_contract,parity,swap_store_zero_change,e2e_skeleton}.test.mjs |

## 合并产物正确命令（cwd＝仓库根，勿 cd skeleton）
node skeleton/I_delivery/I01_build/build-all.mjs
node skeleton/J_governance/J10_console/src/build.mjs
（在干净 worktree 根跑，再把改动文件拷回主目录提交；切勿 cd skeleton 后跑，会写出双层 skeleton/skeleton 杂散目录。）