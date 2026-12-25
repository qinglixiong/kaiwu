#!/usr/bin/env node
// 统一检查入口：一条命令跑完全部门禁
// 用法：node quality/J06_scripts/脚本/检查全部.mjs [--status] [--quiet] [--fix] [--fast]
//   --status  额外把逐项结果写成派生项目 out/status.json，供验收台显示层状态
//   --quiet   只打印失败项与总结（提交钩子用：正常提交不刷屏）
//   --fix     先按登记重跑全部生成器（派生物 + 验收台产物），再检查：改完源不用手动重建
//   --fast    只跑秒级结构/文档/密钥/流水线子集（pre-commit 用）；全量每批手动一次＋CI 干净检出兜底
//   --affected      手动快检：结构全量＋只跑受影响层的测试（受影响映射.mjs 算反向依赖闭包）
//   --affected-tests 在现有集合上附加受影响测试（pre-commit 快子集用）；共享源改动=global 全跑
//   --async    非阻塞投递：立即返回（不跑检查），把本次请求入队（同工作树指纹防抖合并）
//   --drain    消费队列中最近一条未完成请求，执行实际检查并写结果文件（可由钩子/调度器触发）
//   --status-report 秒级读最近一次异步结果与预算告警，不执行任何检查
//   并行：各门禁互不写共享文件（--fix 的重建在检查前串行完成），故无依赖者并发跑（池 6，KAIWU_POOL 可调），
//   结果按登记序汇总；单项失败不影响其余项跑完，一次给全结论。
//   流式：进度逐项实时打到 stderr（▶ 开始 / ✓✗ 结束带耗时），慢项每 10s 一行心跳（KAIWU_HEARTBEAT_MS 可调），
//   把"看着像卡死"变成"可判断在跑还是卡住"；stdout 仍只在结尾按登记序汇总，--quiet / KAIWU_PROGRESS=0 全静默，
//   钩子与管道契约不变。
//   防挂死（行业不变量）：每个子进程硬超时 KAIWU_STEP_TIMEOUT_MS（默认见 门禁元数据.json budgets.hardTimeoutMs）→ SIGTERM → SIGKILL，
//   超时记为明确失败而非静默挂起；--status 写完 status.json 后同步重建派生产物，消除「跑两遍全量」往返。
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { derivedOut, derivedSite } from './lib/derived-project.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const writeStatus = process.argv.includes('--status');
const quiet = process.argv.includes('--quiet');
const timingMode = process.argv.includes('--timing');
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const fixFirst = process.argv.includes('--fix');
const fastMode = process.argv.includes('--fast');
const BUILD_DIR = 'delivery/I01_build';

/* 运行预算与并发参数（必须早于 rebuild/受影响映射使用，避免 TDZ）
   默认常量与 governance/J03_rules/门禁元数据.json budgets 一致（2026-12-24 P95×1.2 重标定：22s / 165s / 25s / 195s） */
const POOL = Math.max(1, Number(process.env.KAIWU_POOL || 6));
const STEP_TIMEOUT = Math.max(1000, Number(process.env.KAIWU_STEP_TIMEOUT_MS || 165000));
const SOFT_STEP_MS = Math.max(1000, Number(process.env.KAIWU_SOFT_STEP_MS || 22000));
const SOFT_TOTAL_MS = Math.max(1000, Number(process.env.KAIWU_SOFT_TOTAL_MS || (fastMode ? 25000 : 195000)));
const BROKER_RE = /CODEBUDDY_BROKER_(DENY|PROTOCOL_ERROR)|Broker records exceeded/g;
const REPO_ROOT = path.resolve(root, '..');
const startedAt = Date.now();

/* --staged（pre-commit 秒级安全门）：只查本次暂存文件的明文密钥与 JS 语法，不重建产物、不扫全仓文档。
   完全依赖 AI 开发时，提交点只守「泄漏即不可逆、语法坏即跑不了」；行为正确性交给测试与 CI 全量硬闸。 */
if (process.argv.includes('--staged')) {
  const t0 = Date.now();
  const r = spawnSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) { console.error('✗ 读取暂存区文件失败：' + (r.stderr || '')); process.exit(1); }
  const files = (r.stdout || '').split('\0').filter(Boolean);
  const errors = [];
  const sec = spawnSync(process.execPath, [path.join(root, 'governance/J03_rules/门禁/检查密钥.mjs'), '--staged'], { cwd: root, encoding: 'utf8', timeout: STEP_TIMEOUT });
  if (sec.status !== 0) errors.push((sec.stderr || sec.stdout || '').trim());
  const codeFiles = files.filter((f) => /\.(mjs|js|cjs)$/.test(f) && fs.existsSync(path.join(REPO_ROOT, f)));
  const syntaxOut = await Promise.all(codeFiles.map((f) => new Promise((resolve) => {
    const c = spawn(process.execPath, ['--check', path.join(REPO_ROOT, f)], { cwd: REPO_ROOT });
    let err = '';
    c.stderr.on('data', (d) => { err += d; });
    c.on('error', (e) => resolve(`${f}: ${e.message}`));
    c.on('close', (code) => resolve(code === 0 ? null : `${f} 语法错误：\n${err.trim().split('\n').slice(0, 4).join('\n')}`));
  })));
  for (const e of syntaxOut) if (e) errors.push(e);
  const ms = Date.now() - t0;
  if (errors.length) {
    console.error(`✗ 提交前安全检查未通过（${(ms / 1000).toFixed(2)}s）：\n` + errors.join('\n'));
    process.exit(1);
  }
  console.log(`✓ 提交前秒级安全门通过（暂存 ${files.length} 文件：密钥通过、语法检查 ${codeFiles.length} 个脚本，用时 ${(ms / 1000).toFixed(2)}s）`);
  process.exit(0);
}

/* 每项门禁声明它约束哪些层：'*' 表示全局约束（任一失败，全台转红） */
const steps = [
  ['层卡生成物比对', ['quality/J06_scripts/脚本/生成层卡.mjs', '--check'], '*'],
  ['层内标准数据与生成物', ['governance/J03_rules/门禁/检查层内标准.mjs'], '*'],
  ['目录结构', ['governance/J03_rules/门禁/检查目录结构.mjs'], '*'],
  ['项目层与统一装配', ['governance/J03_rules/门禁/检查项目.mjs'], '*'],
  ['层表口径一致', ['governance/J03_rules/门禁/检查层表口径.mjs'], '*'],
  ['依赖方向与内核纯性', ['governance/J03_rules/门禁/检查依赖方向.mjs'], '*'],
  ['归位判定唯一源', ['governance/J03_rules/门禁/检查归位判定.mjs'], '*'],
  ['文档链接与白名单', ['governance/J03_rules/门禁/检查文档.mjs'], '*'],
  ['活文档落地（地图·骨架·契约·生成物）', ['governance/J03_rules/门禁/检查活文档.mjs'], '*'],
  ['软件目录（15 系统·83 层归位）', ['governance/J03_rules/门禁/检查软件目录.mjs'], '*'],
  ['系统自描述与项目装配', ['governance/J03_rules/门禁/检查系统装配.mjs'], '*'],
  ['真实依赖图（系统间实况=声明）', ['governance/J03_rules/门禁/检查依赖图.mjs'], '*'],
  ['黄金路径配方（recipes）', ['governance/J03_rules/门禁/检查配方.mjs'], '*'],
  ['系统依赖双向对账（R-ARCH-15）', ['governance/J03_rules/门禁/检查系统依赖对账.mjs'], '*'],
  ['单一承载登记', ['governance/J03_rules/门禁/检查承载点.mjs'], '*'],
  ['业务装配套安全默认', ['governance/J03_rules/门禁/检查业务装配套.mjs'], '*'],
  ['项目自有质量门（全部项目）', ['tools/check-projects.mjs'], '*'],
  ['能力资产目录与项目副本一致', ['tools/check-gate.mjs'], '*'],
  ['工具链与模板自测', ['tools/self-test.mjs'], 'J06'],
  /* --json：本项产出结构化层结构，收尾按摘要打印，--status 复用同一次结果（不再二次 spawnSync 重跑） */
  ['层内结构（逐层）', ['governance/J03_rules/门禁/检查层结构.mjs', '--json'], '*'],
  ['设计系统层内结构', ['governance/J03_rules/门禁/检查设计系统.mjs', '--strict'], 'A10'],
  ['组件清单单一源', ['governance/J03_rules/门禁/检查组件清单.mjs'], 'A10'],
  ['组件消费与展台一致性', ['governance/J03_rules/门禁/检查组件消费与展台.mjs'], 'A10'],
  ['表格标准内化与清洁室边界', ['governance/J03_rules/门禁/检查表格内化.mjs'], 'A10'],
  ['令牌 DTCG 合规', ['governance/J03_rules/门禁/检查令牌格式.mjs', '--strict'], 'A10'],
  ['主题包契约与对比度', ['governance/J03_rules/门禁/检查主题.mjs', '--strict'], 'A10'],
  ['视图层结构与语义', ['governance/J03_rules/门禁/检查视图.mjs', '--strict'], 'A01'],
  ['交互层内结构', ['governance/J03_rules/门禁/检查交互.mjs', '--strict'], 'A02'],
  ['无头组件内化与多宿主绑定', ['governance/J03_rules/门禁/检查组件内化.mjs', '--strict'], 'A08'],
  ['派生产物一致（I01 生成器包）', ['delivery/I01_build/build-all.mjs', '--check'], 'I01'],
  ['无头薄绑定生成物一致（I02）', ['resource-engine/I02_codegen/generators/headless-bindings/build.mjs', '--check'], 'I02'],
  ['交互行为测试', ['--test', 'design-system/A02_interaction/tests/behaviors.test.mjs', 'design-system/A02_interaction/tests/coverage.test.mjs', 'design-system/A02_interaction/tests/industry.test.mjs'], 'A02'],
  ['无头组件行为与宿主等价测试', ['--test', 'design-system/A02_interaction/tests/headless-controllers.test.mjs', 'app-shell/A01_view/tests/headless-render.test.mjs', 'design-system/A08_rendering/tests/hosts.test.mjs', 'design-system/A08_rendering/tests/render-parity.test.mjs'], 'A08'],
  ['对比度（WCAG AA）', ['quality/J06_scripts/脚本/检查对比度.mjs'], 'A10'],
  ['图标结构', ['governance/J03_rules/门禁/检查图标.mjs'], 'A10'],
  ['验收台产物一致', ['governance/J03_rules/门禁/检查验收台.mjs', '--strict'], 'J10'],
  ['派生站点发布链路闭环', ['governance/J03_rules/门禁/检查发布链路.mjs'], 'J10'],
  ['派生站点发布预检负例', ['--test', 'developer-portal/J10_console/tests/release-preflight.test.mjs'], 'J10'],
  ['构建脚本登记', ['governance/J03_rules/门禁/检查构建脚本.mjs'], 'I01'],
  ['规则与门禁可追溯', ['governance/J03_rules/门禁/检查规则追溯.mjs'], 'J03'],
  ['度量标准与门禁设计口径（R-GOV-27）', ['governance/J03_rules/门禁/检查度量口径.mjs'], 'J03'],
  ['语义边界（意图词·分区·豁免台账）', ['governance/J03_rules/门禁/检查语义边界.mjs'], '*'],
  ['语义边界负例自测', ['governance/J03_rules/门禁/检查语义边界.mjs', '--self-test'], '*'],
  ['可移植红线静态门禁（R-PORT-01）', ['governance/J03_rules/门禁/检查可移植红线.mjs'], '*'],
  ['可移植红线门禁自测', ['governance/J03_rules/门禁/检查可移植红线.mjs', '--self-test'], '*'],
  ['换挡 diff 归零门禁（R-PORT-04）', ['governance/J03_rules/门禁/检查换挡diff.mjs'], '*'],
  ['换挡 diff 归零门禁自测', ['governance/J03_rules/门禁/检查换挡diff.mjs', '--self-test'], '*'],
  ['运行时可移植三形态契约测试（R-PORT-02）', ['--test', 'contracts/D08_port/tests/runtime-portability-contract.test.mjs', 'delivery/I01_build/tools/tests/development-contract.test.mjs', 'delivery/I01_build/tools/tests/port-adapter-conformance.test.mjs', 'delivery/I01_build/tools/tests/portability-analyzer.test.mjs', 'delivery/I01_build/tools/tests/project-projection.test.mjs', 'delivery/I01_build/tools/tests/profile-probe.test.mjs'], '*'],
  ['安全投影契约测试（R-SEC-03）', ['--test', 'contracts/D08_port/tests/security-projection-contract.test.mjs'], '*'],
  ['帮助一致性（R-HELP-01）', ['governance/J03_rules/门禁/检查帮助.mjs', '--strict'], '*'],
  ['脚本可用性', ['governance/J03_rules/门禁/检查脚本可用.mjs'], 'J06'],
  ['流水线单一', ['governance/J03_rules/门禁/检查流水线.mjs'], 'I08'],
  ['密钥不入库', ['governance/J03_rules/门禁/检查密钥.mjs'], 'H04'],
  ['工区与分支收口卫生（R-GOV-26）', ['governance/J03_rules/门禁/检查工区卫生.mjs'], '*'],
  ['部署清单合规', ['governance/J03_rules/门禁/检查部署清单.mjs'], 'I05'],
  ['部署特性矩阵（拓扑×载体×实例模板×组合规则）', ['governance/J03_rules/门禁/检查部署特性矩阵.mjs'], '*'],
  ['部署特性矩阵门禁自测', ['governance/J03_rules/门禁/检查部署特性矩阵.mjs', '--self-test'], '*'],
  ['构建与交付模型与裁剪边界（R-ARCH-16）', ['governance/J03_rules/门禁/检查构建交付模型.mjs'], '*'],
  ['测试矩阵覆盖与 PT 特性映射', ['governance/J03_rules/门禁/检查测试矩阵.mjs'], 'I03'],
  ['测试矩阵门禁自测', ['governance/J03_rules/门禁/检查测试矩阵.mjs', '--self-test'], 'I03'],
  ['许可与品牌', ['governance/J03_rules/门禁/检查品牌与许可.mjs'], 'J02'],
  ['壳槽位契约与能力声明', ['governance/J03_rules/门禁/检查壳契约.mjs'], 'A10'],
  ['壳能力矩阵一致', ['delivery/I01_build/generators/shell-matrix/build.mjs', '--check'], 'A10'],
  ['壳功能等价契约（跨壳 fixture 与 a11y）', ['--test', 'quality/I03_test/tests/shell-parity.test.mjs', 'quality/I03_test/tests/shell-a11y.test.mjs'], 'I03'],
  ['样式所有权与级联契约（R-DS-24）', ['--test', 'quality/I03_test/tests/css-ownership.test.mjs'], 'I03'],
  ['retiehe 热铁盒工作台壳层内测试', ['--test', 'design-system/A10_design_system/shells/retiehe/tests/shell.test.mjs'], 'A10'],
  ['设计领域互斥与项目配置边界', ['governance/J03_rules/门禁/检查领域互斥.mjs'], 'A10'],
  ['原生控件残留', ['governance/J03_rules/门禁/检查原生控件残留.mjs'], 'A10'],
  ['起手模板 landing·workbench', ['governance/J03_rules/门禁/检查起手模板.mjs'], '*'],
  ['选型套基线与变体', ['quality/J06_scripts/脚本/检查选型套.mjs'], 'J10'],
  ['内化登记与教学义务', ['quality/J06_scripts/脚本/检查内化与教学.mjs'], 'J04'],
  ['壳体基线套层内测试', ['--test', 'design-system/A10_design_system/shells/console/tests/shell.test.mjs'], 'A10'],
  ['cool-admin 外观套壳体层内测试', ['--test', 'design-system/A10_design_system/shells/cooladmin/tests/shell.test.mjs'], 'A10'],
  ['A10 设计系统 S31 槽位层内测试', ['--test', 'design-system/A10_design_system/tests/s31-slots.test.mjs'], 'A10'],
  ['验收台壳变体（驾驶舱五区第二套壳）', ['--test', 'quality/I03_test/tests/shell-variants.test.mjs'], 'J10'],
  /* Wave1 层内测试已接回（2026-12-20 工人四分支合并后，干净检出可跑通）；清单见 流程/wave1-接线清单.md */
  ['E01 仓储层内测试', ['--test', 'data/E01_repository/tests/repository.test.mjs'], 'E01'],
  ['E02 ORM层内测试', ['--test', 'data/E02_orm/tests/orm.test.mjs'], 'E02'],
  ['B07 资源契约与协议层内测试', ['--test', 'contracts/B07_contract/tests/resource-contract.test.mjs', 'contracts/B07_contract/tests/resource-contract-v2.test.mjs', 'contracts/B07_contract/tests/system-contracts.test.mjs', 'contracts/B07_contract/tests/business-contracts.test.mjs', 'contracts/B07_contract/tests/contract-dx-modules.test.mjs', 'contracts/B07_contract/tests/action-error-contract.test.mjs'], 'B07'],
  ['A01 通用资源页层内测试', ['--test', 'app-shell/A01_view/tests/crud-view.test.mjs', 'app-shell/A01_view/tests/crud-view-v2.test.mjs', 'app-shell/A01_view/tests/crud-runtime.test.mjs', 'app-shell/A01_view/tests/i18n-view.test.mjs', 'app-shell/A01_view/tests/topology.test.mjs', 'app-shell/A01_view/tests/row.test.mjs', 'app-shell/A01_view/tests/template-parity.test.mjs'], 'A01'],
  ['I02 业务资源生成器层内测试', ['--test', 'resource-engine/I02_codegen/tests/resource-kit.test.mjs', 'resource-engine/I02_codegen/tests/resource-kit-v2.test.mjs', 'resource-engine/I02_codegen/tests/resource-kit-s28.test.mjs', 'resource-engine/I02_codegen/tests/contract-dx-kit.test.mjs', 'resource-engine/I02_codegen/tests/openapi-draft.test.mjs'], 'I02'],
  ['live-docs 生成器层内测试', ['--test', 'delivery/I01_build/generators/live-docs/tests/live-docs.test.mjs'], 'I01'],
  ['software-catalog 生成器层内测试', ['--test', 'delivery/I01_build/generators/software-catalog/tests/software-catalog.test.mjs'], 'I01'],
  ['dependency-graph 生成器层内测试', ['--test', 'delivery/I01_build/generators/dependency-graph/tests/dependency-graph.test.mjs'], 'I01'],
  ['交付产物分段/两段部署/发布台账层内测试', ['--test', 'delivery/I01_build/tests/artifact-layout.test.mjs', 'delivery/I05_deploy/tests/target-plan.test.mjs', 'delivery/I07_release/tests/release-log.test.mjs'], 'I07'],
  ['平台依赖锁一致性测试', ['--test', 'delivery/I04_artifact/tests/lockfile.test.mjs'], 'I04'],
  ['门户矩阵视图层内测试', ['--test', 'delivery/I01_build/generators/derived-project/tests/portal-views.test.mjs', 'developer-portal/J10_console/tests/portal-matrix-views.test.mjs'], 'J10'],
  ['recipes 生成器层内测试', ['--test', 'delivery/I01_build/generators/recipes/tests/recipes.test.mjs'], 'I01'],
  ['黄金路径配方门禁测试', ['--test', 'quality/I03_test/tests/recipes.test.mjs'], 'J03'],
  ['业务装配套试点示例端到端', ['--test', '../projects/crud-kit/tests/example.test.mjs', '../projects/crud-kit/tests/business.test.mjs', '../projects/crud-kit/tests/business-s28.test.mjs', '../projects/crud-kit/tests/business-s29.test.mjs', '../projects/crud-kit/tests/business-s30.test.mjs', '../projects/crud-kit/tests/business-s31.test.mjs'], 'I03'],
  ['E03 缓存层内测试', ['--test', 'data/E03_cache/tests/cache.test.mjs'], 'E03'],
  ['E04 持久化层内测试', ['--test', 'data/E04_persistence/tests/data-source-contract.test.mjs', 'data/E04_persistence/tests/sql-adapters.test.mjs', 'data/E04_persistence/tests/outbox-store.test.mjs'], 'E04'],
  ['E08 迁移层内测试', ['--test', 'data/E08_migration/tests/migration.test.mjs'], 'E08'],
  ['F04 认证授权层内测试', ['--test', 'iam/F04_auth/tests/auth-contract.test.mjs', 'iam/F04_auth/tests/policy-parity.test.mjs', 'iam/F04_auth/tests/mfa.test.mjs', 'iam/F04_auth/tests/token-governance.test.mjs', 'iam/F04_auth/tests/providers.test.mjs', 'iam/F04_auth/tests/session-transport.test.mjs'], 'F04'],
  ['F07 内核能力层内测试', ['--test', 'host/F07_kernel_capability/tests/clock-contract.test.mjs', 'host/F07_kernel_capability/tests/id-contract.test.mjs', 'host/F07_kernel_capability/tests/logger-contract.test.mjs', 'host/F07_kernel_capability/tests/random-crypto.test.mjs', 'host/F07_kernel_capability/tests/data-ops-crypto-xlsx.test.mjs'], 'F07'],
  ['H01 可观测性层内测试', ['--test', 'cross-cutting/H01_observability/tests/logger.test.mjs', 'cross-cutting/H01_observability/tests/metrics.test.mjs', 'cross-cutting/H01_observability/tests/tracing.test.mjs'], 'H01'],
  ['H02 配置层内测试', ['--test', 'cross-cutting/H02_config/tests/config.test.mjs'], 'H02'],
  ['H04 安全层内测试', ['--test', 'cross-cutting/H04_security/tests/security.test.mjs', 'cross-cutting/H04_security/tests/http-policy.test.mjs'], 'H04'],
  ['D07 限界上下文层内测试', ['--test', 'resource-engine/D07_bounded_context/src/artifact.contract.test.mjs', 'resource-engine/D07_bounded_context/src/csv.test.mjs', 'resource-engine/D07_bounded_context/src/domain.test.mjs', 'resource-engine/D07_bounded_context/src/http-baseline.test.mjs', 'resource-engine/D07_bounded_context/src/http-origin.test.mjs', 'resource-engine/D07_bounded_context/src/layout.test.mjs', 'resource-engine/D07_bounded_context/src/policy.test.mjs', 'resource-engine/D07_bounded_context/src/relations.test.mjs', 'resource-engine/D07_bounded_context/src/scope.test.mjs', 'resource-engine/D07_bounded_context/src/slots.test.mjs', 'resource-engine/D07_bounded_context/src/table-display.test.mjs', 'resource-engine/D07_bounded_context/src/table-export.test.mjs', 'resource-engine/D07_bounded_context/src/table-filter.test.mjs', 'resource-engine/D07_bounded_context/src/table-import.test.mjs', 'resource-engine/D07_bounded_context/src/table-kernel.test.mjs', 'resource-engine/D07_bounded_context/src/table-view.test.mjs', 'resource-engine/D07_bounded_context/src/table.test.mjs', 'resource-engine/D07_bounded_context/src/tabs.test.mjs'], 'D07'],
  ['D02 聚合层内测试', ['--test', 'resource-engine/D02_aggregate/tests/aggregate-root.test.mjs'], 'D02'],
  ['D03 实体层内测试', ['--test', 'resource-engine/D03_entity/tests/entity.test.mjs'], 'D03'],
  ['D04 值对象层内测试', ['--test', 'resource-engine/D04_value_object/tests/value-object.test.mjs', 'resource-engine/D04_value_object/tests/query-kernel.test.mjs'], 'D04'],
  ['D06 不变量层内测试', ['--test', 'resource-engine/D06_invariant/tests/invariant.test.mjs', 'resource-engine/D06_invariant/tests/optimistic-concurrency.test.mjs', 'resource-engine/D06_invariant/tests/state-machine.test.mjs'], 'D06'],
  ['D09 权限策略内核层内测试', ['--test', 'iam/D09_policy/tests/policy-kernel.test.mjs', 'iam/D09_policy/tests/menu-model.test.mjs', 'iam/D09_policy/tests/data-scope.test.mjs', 'iam/D09_policy/tests/scaffold-permission.test.mjs', 'iam/D09_policy/tests/permission-set-equivalence.test.mjs', 'iam/D09_policy/tests/tenant-scope.test.mjs'], 'D09'],
  ['项目端到端测试（全部标准项目）', ['--test', '../projects/cockpit/tests/cockpit.test.mjs', '../projects/cockpit/tests/help.test.mjs', '../projects/crud-kit/tests/mount.test.mjs', '../projects/storefront/tests/storefront.test.mjs', '../projects/storefront/tests/backend-switch.test.mjs', '../projects/admin-demo/tests/admin-demo.test.mjs', '../projects/admin-scaffold/tests/app.test.mjs', '../projects/admin-scaffold/tests/log-view.test.mjs', '../projects/cooladmin/tests/permission.test.mjs', '../projects/console/tests/console.test.mjs'], 'C05'],
  ['D01 领域服务层内测试', ['--test', 'resource-engine/D01_service/tests/codegen.test.mjs', 'resource-engine/D01_service/tests/log-stats.test.mjs', 'resource-engine/D01_service/tests/crud-rules.test.mjs', 'resource-engine/D01_service/tests/crud-kit-rules.test.mjs', 'resource-engine/D01_service/tests/crud-csv.test.mjs', 'resource-engine/D01_service/tests/automation-rules.test.mjs', 'resource-engine/D01_service/tests/data-policy-report.test.mjs', 'resource-engine/D01_service/tests/ai-rules.test.mjs'], 'D01'],
  ['C01 应用服务层内测试', ['--test', 'resource-engine/C01_service/tests/service.test.mjs', 'resource-engine/C01_service/tests/crud-kit.test.mjs', 'resource-engine/C01_service/tests/crud-kit-v2.test.mjs', 'resource-engine/C01_service/tests/crud-kit-s28.test.mjs', 'resource-engine/C01_service/tests/use-case-kit.test.mjs', 'resource-engine/C01_service/tests/approvals.test.mjs', 'resource-engine/C01_service/tests/data-ops-report-jobs.test.mjs', 'resource-engine/C01_service/tests/ai-ops-tenant.test.mjs'], 'C01'],
  ['C04 调度层内测试', ['--test', 'host/C04_scheduler/tests/cron.test.mjs', 'host/C04_scheduler/tests/scheduler.test.mjs'], 'C04'],
  ['D08 声明式契约层内测试', ['--test', 'contracts/D08_port/tests/capability-declaration.schema.test.mjs', 'contracts/D08_port/tests/deployment-contract.test.mjs'], 'D08'],
  ['C05 装配层内测试', ['--test', 'host/C05_composition_root/tests/deployment-forms.test.mjs', 'host/C05_composition_root/tests/composition-root.test.mjs', 'host/C05_composition_root/tests/routing.test.mjs', 'host/C05_composition_root/tests/crud-wiring.test.mjs', 'host/C05_composition_root/tests/crud-wiring-v2.test.mjs', 'host/C05_composition_root/tests/crud-system.test.mjs', 'host/C05_composition_root/tests/crud-automation.test.mjs', 'host/C05_composition_root/tests/crud-data-ops.test.mjs', 'host/C05_composition_root/tests/crud-ai-ops.test.mjs', 'host/C05_composition_root/tests/shell-port.test.mjs', 'host/C05_composition_root/tests/host-hardening.test.mjs', 'host/C05_composition_root/tests/scaffold-golden-path.test.mjs'], 'C05'],
  ['C03 事务边界层内测试', ['--test', 'host/C03_transaction/tests/unit-of-work.test.mjs'], 'C03'],
  ['A04 离线用例层内测试', ['--test', 'client-runtime/A04_use_case/tests/offline_queue.test.mjs'], 'A04'],
  ['A07 本地存储层内测试', ['--test', 'client-runtime/A07_local_storage/tests/local_storage_source.test.mjs', 'client-runtime/A07_local_storage/tests/indexed_db_source.test.mjs', 'client-runtime/A07_local_storage/tests/three_source_parity.test.mjs'], 'A07'],
  ['A09 平台适配层内测试', ['--test', 'client-runtime/A09_platform_adapter/tests/platform.test.mjs'], 'A09'],
  ['J07 测试夹具层内测试', ['--test', 'quality/J07_fixtures/tests/fixtures.test.mjs'], 'J07'],
  ['A03 状态层内测试', ['--test', 'client-runtime/A03_state/tests/state.test.mjs', 'client-runtime/A03_state/tests/store.test.mjs', 'client-runtime/A03_state/tests/crud.test.mjs', 'client-runtime/A03_state/tests/crud-v2.test.mjs', 'client-runtime/A03_state/tests/offline-state.test.mjs'], 'A03'],
  ['A06 端侧数据访问层内测试', ['--test', 'client-runtime/A06_data_access/tests/memory_data_source.test.mjs', 'client-runtime/A06_data_access/tests/remote_data_source.test.mjs', 'client-runtime/A06_data_access/tests/crud_client.test.mjs', 'client-runtime/A06_data_access/tests/crud_client-v2.test.mjs', 'client-runtime/A06_data_access/tests/offline-client.test.mjs'], 'A06'],
  ['I03 测试与验收层内测试', ['--test', 'quality/I03_test/tests/b07_wire_contract.test.mjs', 'quality/I03_test/tests/parity.test.mjs', 'quality/I03_test/tests/swap_store_zero_change.test.mjs', 'quality/I03_test/tests/e2e_skeleton.test.mjs', 'quality/I03_test/tests/crud_kit_e2e.test.mjs', 'quality/I03_test/tests/crud_kit_v2_e2e.test.mjs', 'quality/I03_test/tests/crud_kit_s29_e2e.test.mjs', 'quality/I03_test/tests/crud_kit_s30_e2e.test.mjs', 'quality/I03_test/tests/crud_kit_s31_e2e.test.mjs', 'quality/I03_test/tests/shell-contract.test.mjs', 'quality/I03_test/tests/platform-entry.test.mjs', 'quality/I03_test/tests/form-e2e.test.mjs', 'quality/I03_test/tests/topology-e2e.test.mjs'], 'I03'],
  ['新项目脚手架生成器测试', ['--test', 'quality/I03_test/tests/project-scaffold.test.mjs'], 'J05'],
  ['组件一致性验收（Button 垂直样板）', ['--test', 'quality/I03_test/tests/components/button.conformance.test.mjs'], 'I03'],
  ['组件一致性验收（Table 垂直样板）', ['--test', 'quality/I03_test/tests/components/table.conformance.test.mjs'], 'I03'],
  ['H03 特征开关层内测试', ['--test', 'cross-cutting/H03_feature_flag/tests/flags.test.mjs'], 'H03'],
  ['A01 页面模型契约测试', ['--test', 'app-shell/A01_view/tests/page-model.test.mjs'], 'A01'],  ['H05 韧性层内测试', ['--test', 'cross-cutting/H05_resilience/tests/resilience.test.mjs'], 'H05'],
  ['H06 并发层内测试', ['--test', 'cross-cutting/H06_concurrency/tests/concurrency.test.mjs', 'cross-cutting/H06_concurrency/tests/idempotency.test.mjs'], 'H06'],
  ['H07 国际化层内测试', ['--test', 'cross-cutting/H07_i18n/tests/i18n.test.mjs', 'cross-cutting/H07_i18n/tests/i18n-catalog.test.mjs'], 'H07'],
  ['H08 隐私层内测试', ['--test', 'cross-cutting/H08_privacy/tests/privacy.test.mjs', 'cross-cutting/H08_privacy/tests/privacy-compliance.test.mjs'], 'H08'],
  ['E05 读模型层内测试', ['--test', 'data/E05_read_model/tests/read-model.test.mjs', 'data/E05_read_model/tests/report-snapshot.test.mjs'], 'E05'],
  ['E06 事件存储层内测试', ['--test', 'data/E06_event_store/tests/event-store.test.mjs'], 'E06'],
  ['E07 搜索索引层内测试', ['--test', 'data/E07_search_index/tests/search-index.test.mjs'], 'E07'],
  ['E09 复制层内测试', ['--test', 'data/E09_replication/tests/replication.test.mjs'], 'E09'],
  ['F01 消息总线层内测试', ['--test', 'integration/F01_message_bus/tests/message-bus.test.mjs', 'integration/F01_message_bus/tests/outbound-relay.test.mjs'], 'F01'],
  ['F02 RPC层内测试', ['--test', 'integration/F02_rpc/tests/rpc.test.mjs'], 'F02'],
  ['F03 集成层内测试', ['--test', 'integration/F03_integration/tests/integration.test.mjs', 'integration/F03_integration/tests/outbound-webhook.test.mjs'], 'F03'],
  ['F05 对象存储层内测试', ['--test', 'integration/F05_object_storage/tests/object-storage.test.mjs', 'integration/F05_object_storage/tests/object-store-contract.test.mjs'], 'F05'],
  ['F06 通知层内测试', ['--test', 'integration/F06_notification/tests/notification.test.mjs', 'integration/F06_notification/tests/mail-smtp.test.mjs'], 'F06'],
  ['G03 模型网关层内测试', ['--test', 'ai-platform/G03_model_gateway/tests/model-gateway.test.mjs'], 'G03'],
  ['G04 提示上下文层内测试', ['--test', 'ai-platform/G04_prompt_context/tests/prompt-context.test.mjs'], 'G04'],
  ['G05 检索增强层内测试', ['--test', 'ai-platform/G05_rag/tests/rag.test.mjs'], 'G05'],
  ['G06 Agent与工具编排层内测试', ['--test', 'ai-platform/G06_agent/tests/agent.test.mjs', 'ai-platform/G06_agent/tests/contract-tools.test.mjs'], 'G06'],
  ['G07 模型托管与推理层内测试', ['--test', 'ai-platform/G07_inference/tests/inference.test.mjs'], 'G07'],
  ['G08 评测与护栏层内测试', ['--test', 'ai-platform/G08_evaluation/tests/evals-guardrails.test.mjs', 'ai-platform/G08_evaluation/tests/ai-eval.test.mjs'], 'G08'],
  ['G09 模型训练与微调层内测试', ['--test', 'ai-platform/G09_training/tests/training.test.mjs'], 'G09'],
  ['A05 端侧计算层内结构', ['governance/J03_rules/门禁/检查A05层内.mjs'], 'A05'],
  ['J05 资产与模板层内结构', ['governance/J03_rules/门禁/检查J05层内.mjs'], 'J05'],
  ['准入定义封闭门禁（R-ADM-01）', ['governance/J03_rules/门禁/检查准入定义.mjs', '--self-test'], '*'],
];

/* 整树构建型重型测试（CI_HEAVY）：单次 buildDelivery 整树复制在宿主沙箱文件代理下 >45s，多拓扑循环在本地沙箱必超 165s 硬超时。
   不做任何测试断言放宽，仅按环境分层：CI（CI=true）或手动 --heavy 同步强跑；本地日常全量不因此被整树复制拖死。 */
const CI_HEAVY_STEPS = [
  ['产物可复现', ['governance/J03_rules/门禁/检查可复现.mjs'], 'J10'],
  ['构建与交付模型多拓扑构建测试（CI/重型）', ['--test', 'quality/I03_test/tests/build-model.test.mjs'], 'I04'],
  ['交付清单与主题切换构建测试（CI/重型）', ['--test', 'quality/I03_test/tests/delivery-manifest.test.mjs', 'quality/I03_test/tests/theme-switch-smoke.test.mjs'], 'I03'],
];

/* 体量/风格启发式（L2，已知误报面大）：仅 --heuristics 时执行，不进默认全量 */
const HEURISTIC_STEPS = [
  ['书写规范（基线只减不增）', ['governance/J03_rules/门禁/检查书写规范.mjs'], '*'],
  ['节奏（间距/字号/行高）', ['quality/J06_scripts/脚本/检查节奏.mjs'], 'A10'],
  ['壳槽位节奏', ['governance/J03_rules/门禁/检查壳节奏.mjs'], 'J10'],
];

/* 非阻塞反馈通道（投递-消费）：开发态立即返回，检查异步执行，结果幂等落地，异常才提示。
   发布/合并门禁仍走同步默认模式，不牺牲 CI 信用。 */
const ASYNC_ROOT = path.resolve(root, '..');
const ASYNC_DIR = path.join(ASYNC_ROOT, '.local/metrics');
const QUEUE_FILE = path.join(ASYNC_DIR, 'gate-queue.jsonl');
const RESULTS_DIR = path.join(ASYNC_DIR, 'gate-results');
const readQueue = () => fs.existsSync(QUEUE_FILE)
  ? fs.readFileSync(QUEUE_FILE, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  : [];
const worktreeHash = () => crypto.createHash('sha256')
  .update(spawnSync('git', ['status', '--porcelain', '--untracked-files=normal'], { cwd: ASYNC_ROOT, encoding: 'utf8' }).stdout || '')
  .digest('hex').slice(0, 16);
const resultOf = (runId) => path.join(RESULTS_DIR, `${runId}.json`);

if (process.argv.includes('--async')) {
  fs.mkdirSync(ASYNC_DIR, { recursive: true });
  const hash = worktreeHash();
  const pending = readQueue().filter((q) => !fs.existsSync(resultOf(q.runId)));
  const dup = pending.find((q) => q.hash === hash);
  if (dup) { console.log(`已入队（防抖合并，工作树未变）：runId=${dup.runId}；--drain 执行，--status-report 查看`); process.exit(0); }
  const runId = `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  fs.appendFileSync(QUEUE_FILE, JSON.stringify({ runId, ts: new Date().toISOString(), hash, args: process.argv.slice(2).filter((a) => a !== '--async') }) + '\n');
  console.log(`已异步投递：runId=${runId}（不阻塞开发；--drain 执行，--status-report 查看结论）`);
  process.exit(0);
}

if (process.argv.includes('--drain')) {
  const req = readQueue().reverse().find((q) => !fs.existsSync(resultOf(q.runId)));
  if (!req) { console.log('[异步检查] 队列无未完成请求'); process.exit(0); }
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...req.args], {
    cwd: root, encoding: 'utf8', timeout: 600000,
  });
  const lines = ((r.stdout || '') + '\n' + (r.stderr || '')).split('\n');
  const summary = lines.filter((l) => /^\[预算\]|^统一检查(失败|通过)|^\s*! /.test(l)).slice(-12);
  const rec = {
    runId: req.runId, ts: new Date().toISOString(), durationMs: Date.now() - t0,
    code: r.status, hash: req.hash, timedOut: r.error?.code === 'ETIMEDOUT', summary,
  };
  fs.writeFileSync(resultOf(req.runId), JSON.stringify(rec, null, 2));
  console.log(`[异步检查] 完成 runId=${req.runId} code=${r.status}（${(rec.durationMs / 1000).toFixed(1)}s）`);
  for (const l of summary) console.log('  ' + l);
  process.exit(r.status === 0 ? 0 : 1);
}

if (process.argv.includes('--status-report')) {
  const files = fs.existsSync(RESULTS_DIR) ? fs.readdirSync(RESULTS_DIR).filter((f) => f.endsWith('.json')).sort() : [];
  if (!files.length) { console.log('[异步检查] 尚无完成结果'); process.exit(0); }
  const latest = JSON.parse(fs.readFileSync(path.join(RESULTS_DIR, files[files.length - 1]), 'utf8'));
  const alerts = [...latest.summary.filter((l) => l.startsWith('[预算]') || l.startsWith('统一检查失败')), ...(latest.timedOut ? ['[TIMEOUT]'] : [])];
  console.log(`[异步检查] runId=${latest.runId} 结论=${latest.code === 0 ? '绿' : '红'} 耗时=${(latest.durationMs / 1000).toFixed(1)}s${alerts.length ? '；需关注：' + alerts.join(' | ') : '；无异常'}`);
  process.exit(0);
}

/* --fix：先按登记重建全部生成物（构建脚本登记门禁保证"登记=可重建"），再走检查。
   目的：改一处源 → 不用人肉「重建→再检查」两段往返，一轮就能给出结论。 */
function rebuild() {
  /* 即使 --quiet 也透传重建进度到 stderr，避免提交钩子长时间零输出看起来像卡死 */
  const rebuildStdio = quiet ? ['ignore', 'pipe', 'inherit'] : 'inherit';
  console.error('▶ 重建生成物（build-all + derived-project）…');
  /* 只调编排入口：它扫 generators 下各包的 config.json 排依赖序，不认具体产物名 */
  const r = spawnSync(process.execPath, [path.join(root, BUILD_DIR, 'build-all.mjs')], {
    cwd: root,
    stdio: rebuildStdio,
    timeout: STEP_TIMEOUT,
  });
  if (r.status !== 0) {
    console.error('✗ 重建失败：I01 build-all.mjs');
    process.exit(1);
  }
  const repoRoot = path.resolve(root, '..');
  const derivedScript = path.join(root, 'delivery/I01_build/generators/derived-project/build.mjs');
  spawnSync(process.execPath, [derivedScript], { cwd: repoRoot, stdio: rebuildStdio, timeout: STEP_TIMEOUT });
  console.error('✓ 重建生成物完成');
}

if (fixFirst) rebuild();

/* L2/L3 观察与启发式：只报告、不阻断硬闸结论（符合 度量标准与门禁设计.md 三层归位） */
const ADVISORY_NAMES = new Set([
  '系统依赖双向对账（R-ARCH-15）',
]);

/* 手动快子集（--fast）：仅核心架构 L1 不变量；本地提交门走 --staged，不依赖本集合 */
const FAST_NAMES = new Set([
  '目录结构', '项目层与统一装配', '依赖方向与内核纯性', '密钥不入库', '软件目录（15 系统·83 层归位）', '真实依赖图（系统间实况=声明）',
  '准入定义封闭门禁（R-ADM-01）', '能力资产目录与项目副本一致',
]);

/* 产物可复现（干净检出）只对「已提交树」有意义：pre-commit 面对的是含未提交编辑的工作树，
   干净检出必然不一致，属时机错误。故 pre-commit（KAIWU_PRECOMMIT=1）跳过该项，CI 对已提交树严格跑。 */
let activeSteps = process.env.KAIWU_PRECOMMIT ? steps.filter(([n]) => n !== '产物可复现') : steps;
if (fastMode) activeSteps = activeSteps.filter(([n]) => FAST_NAMES.has(n));

/* affected（Turborepo/Nx 同思路）：测试只跑受影响层＋其反向依赖者；共享源改动=global 全跑。
   --affected＝手动快检（结构全量＋受影响测试）；--affected-tests＝在现有集合上附加受影响测试（钩子用）。
   CI 不受影响，仍全量兜底。 */
const affectedMode = process.argv.includes('--affected');
const affectedTests = process.argv.includes('--affected-tests');
let amap = null;
if (affectedMode || affectedTests) {
  const r = spawnSync(process.execPath, [path.join(root, 'quality/J06_scripts/脚本/受影响映射.mjs'), affectedTests ? '--staged' : '--worktree', '--json'], { cwd: root, encoding: 'utf8', timeout: STEP_TIMEOUT });
  try { amap = JSON.parse(r.stdout); } catch { amap = null; }
  if (!amap) { console.error('! 受影响映射取不到，退回全量测试'); amap = { global: true, layers: [] }; }
}
const isTest = (s) => s[1][0] === '--test';
const testWanted = (s) => !amap || amap.global || amap.layers.includes(s[2]);
if (affectedMode) activeSteps = activeSteps.filter((s) => !isTest(s) || testWanted(s));
if (affectedTests) {
  const extra = steps.filter((s) => isTest(s) && testWanted(s) && !activeSteps.some((a) => a[0] === s[0]));
  activeSteps = activeSteps.concat(extra);
}
if (amap && !quiet) console.log(`受影响：${amap.global ? 'global（共享源改动）' : amap.layers.join(', ') || '无层'}；测试按此过滤`);
if (onlyArg) {
  const terms = onlyArg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean);
  activeSteps = activeSteps.filter((s) => terms.some((t) => s[0].includes(t)));
  if (!activeSteps.length) { console.error(`--only 未匹配到任何门禁项：${terms.join('、')}`); process.exit(1); }
}

/* 整树构建重型测试：CI 自动全跑（发布信用不降）；本地默认跳过，可 --heavy 手动强跑 */
if ((process.env.CI && process.env.CI !== 'false') || process.argv.includes('--heavy')) activeSteps = activeSteps.concat(CI_HEAVY_STEPS);
/* 体量/风格启发式（--heuristics）：行数代理复杂度、间距字号等已知误报项默认不进全量，按需手动跑 */
if (process.argv.includes('--heuristics')) activeSteps = activeSteps.concat(HEURISTIC_STEPS);

const total = activeSteps.length;

/* 进度走 stderr：stdout 留给收尾汇总（管道/钩子只读 stdout），互不污染 */
const progressOn = !quiet && process.env.KAIWU_PROGRESS !== '0';
const progressWrite = (line) => { if (progressOn) process.stderr.write(line + '\n'); };
const elapsed = (ms) => (ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`);
const running = new Map(); /* i -> { name, startedAt }：还在跑的项，心跳据此认出慢项 */
let begun = 0;
let finished = 0;

/* 心跳：慢项超过阈值就报一行"还在跑 + 已跑多久"，避免长项把面板晾成黑箱 */
const HEARTBEAT_MS = Math.max(1000, Number(process.env.KAIWU_HEARTBEAT_MS || 10000));
const heartbeat = progressOn
  ? setInterval(() => {
      const now = Date.now();
      const slow = [...running.values()].filter((a) => now - a.startedAt >= HEARTBEAT_MS);
      if (!slow.length) return;
      const list = slow.map((a) => `${a.name} ${elapsed(now - a.startedAt)}`).join(' / ');
      progressWrite(`… 仍在跑 ${slow.length} 项：${list}`);
    }, HEARTBEAT_MS)
  : null;
heartbeat?.unref?.();

const runOne = (args, env = null, name = '') => new Promise((resolve) => {
  const t0 = Date.now();
  const c = spawn(process.execPath, args, { cwd: root, env: env ? { ...process.env, ...env } : process.env });
  let out = '', err = '', done = false;
  const finish = (code, extra = '') => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    const allErr = err + extra;
    resolve({ code, out, err: allErr, ms: Date.now() - t0, brokerErrors: (allErr.match(BROKER_RE) || []).length });
  };
  const timer = setTimeout(() => {
    try { c.kill('SIGTERM'); } catch {}
    setTimeout(() => { try { c.kill('SIGKILL'); } catch {} }, 2000).unref();
    finish(1, `\n[TIMEOUT] 单项超过 ${STEP_TIMEOUT}ms 已强制终止：${name}`);
  }, STEP_TIMEOUT);
  c.stdout.on('data', (d) => { out += d; });
  c.stderr.on('data', (d) => { err += d; });
  c.on('close', (code) => finish(code));
  c.on('error', (e) => finish(1, `\nspawn 失败：${e.message}`));
});

/* 调度顺序（Nx critical-path / dynamic packing 同思路）：按上一轮实测耗时降序派发（LPT），
   重项先起跑、小项填缝，消掉"重型测试排在 100 位之后才启动"造成的长尾；无历史＝登记序。 */
const timingsFile = path.join(path.resolve(root, '..'), '.local/check-timings.json');
let prevTimings = {};
try { prevTimings = JSON.parse(fs.readFileSync(timingsFile, 'utf8')) || {}; } catch { prevTimings = {}; }
/* 去重前置（单一真源）：build-all --check 就是「全部生成物比对」的唯一一次真实重算；
   验收台 --strict 内部还会再起一遍 derived-project build --check（同命令、同输入）。先跑它，
   通过后把结论经 env 下传，验收台跳过重复比对；失败时不传，验收台照常自查。 */
const BUILD_ALL_CHECK_NAME = '派生产物一致（I01 生成器包）';
const precheckIdx = activeSteps.findIndex(([n]) => n === BUILD_ALL_CHECK_NAME);
const dispatchOrder = activeSteps
  .map((_, i) => i)
  .filter((i) => i !== precheckIdx)
  .sort((a, b) => (prevTimings[activeSteps[b][0]] || 0) - (prevTimings[activeSteps[a][0]] || 0) || a - b);

const results = new Array(activeSteps.length);
let failed = 0;
let cursor = 0;
if (precheckIdx >= 0) {
  const [name, args, layer] = activeSteps[precheckIdx];
  const startedAt = Date.now();
  running.set(precheckIdx, { name, startedAt });
  progressWrite(`▶ [${++begun}/${total}] ${name}`);
  const r = await runOne(args, null, name);
  const ok = r.code === 0;
  const ms = Date.now() - startedAt;
  running.delete(precheckIdx);
  results[precheckIdx] = { name, ok, layer, out: r.out, err: r.err, ms, brokerErrors: r.brokerErrors };
  progressWrite(`${ok ? '✓' : '✗'} [${++finished}/${total}] ${name} ${elapsed(ms)}`);
  if (!ok && !ADVISORY_NAMES.has(name)) failed++;
}
const stepEnv = results[precheckIdx]?.ok ? { KAIWU_DERIVED_PRECHECKED: '1' } : null;

async function worker() {
  while (cursor < dispatchOrder.length) {
    const i = dispatchOrder[cursor++];
    const [name, args, layer] = activeSteps[i];
    const stepStartedAt = Date.now();
    running.set(i, { name, startedAt: stepStartedAt });
    progressWrite(`▶ [${++begun}/${total}] ${name}`);
    const r = await runOne(args, stepEnv, name);
    const ok = r.code === 0;
    const ms = Date.now() - stepStartedAt;
    running.delete(i);
    results[i] = { name, ok, layer, out: r.out, err: r.err, ms, brokerErrors: r.brokerErrors };
    const advisory = ADVISORY_NAMES.has(name);
    progressWrite(`${ok ? '✓' : advisory ? '!' : '✗'} [${++finished}/${total}] ${name} ${elapsed(ms)}`);
    if (!ok && !advisory) failed++;
    if (!quiet) console.log(`  [${i + 1}/${activeSteps.length}] ${ok ? '✓' : '✗'} ${name}（${(r.ms / 1000).toFixed(1)}s）`);
  }
}
const wallStart = Date.now();
await Promise.all(Array.from({ length: Math.min(POOL, total) }, worker));
if (heartbeat) clearInterval(heartbeat);
const wall = `${((Date.now() - wallStart) / 1000).toFixed(1)}s`;

/* 回写本轮实测耗时给下一轮调度用（.local 不入库；写失败只影响调度顺序，不拦检查） */
try {
  const next = { ...prevTimings };
  for (const r of results) if (r && typeof r.ms === 'number') next[r.name] = r.ms;
  fs.mkdirSync(path.dirname(timingsFile), { recursive: true });
  fs.writeFileSync(timingsFile, JSON.stringify(next));
} catch { /* 非关键路径 */ }

/* 结构化门禁（stdout 是 JSON 契约）：收尾按人读摘要打印，不吐原始 JSON；
   --status 直接复用同一次结果，不再 spawnSync 重跑一遍（曾造成收尾同步阻塞 + 重复体检）。 */
const parseStructure = (text) => {
  try { return JSON.parse(text); } catch { return null; }
};
const structured = (s) => (s.name === '层内结构（逐层）' ? parseStructure(s.out) : null);
const printStructure = (st) => {
  const sm = st.summary || {};
  console.log(`层结构：共 ${sm.total} 层 · 已建 ${sm.built} · 未建 ${sm.todo} · 错误 ${sm.errors} · 警告 ${sm.warnings}`);
  for (const e of st.errors || []) console.log(`  ✗ ${e}`);
  for (const w of st.warnings || []) console.log(`  ! ${w}`);
};

const totalMs = Date.now() - startedAt;
const doneResults = results.filter(Boolean);
const overSoft = doneResults.filter((s) => s.ms > SOFT_STEP_MS);
const brokerErrors = doneResults.reduce((a, s) => a + (s.brokerErrors || 0), 0);
const overTotal = totalMs > SOFT_TOTAL_MS;
const mode = fastMode ? 'fast' : onlyArg ? 'only' : affectedMode ? 'affected' : 'full';

/* 自监控遥测：每次运行追加一行结构化记录（.local/metrics 不入 Git，沿用 start-project.jsonl 范式） */
const metricsFile = path.join(REPO_ROOT, '.local/metrics/gate-runs.jsonl');
let prevTotalMs = null;
try {
  const lines = fs.readFileSync(metricsFile, 'utf8').trim().split('\n');
  const sameMode = lines.reverse().map((l) => JSON.parse(l)).find((r) => r.mode === mode);
  if (sameMode) prevTotalMs = sameMode.totalMs;
} catch {}
try {
  fs.mkdirSync(path.dirname(metricsFile), { recursive: true });
  fs.appendFileSync(metricsFile, JSON.stringify({
    ts: new Date().toISOString(), mode, totalMs, totalBudgetMs: SOFT_TOTAL_MS, overTotal,
    pool: POOL, steps: activeSteps.length, failed, overSoftStep: overSoft.length,
    brokerErrors, prevTotalMs,
    slow: [...doneResults].sort((a, b) => b.ms - a.ms).slice(0, 12)
      .map((s) => ({ name: s.name, ms: s.ms, ok: s.ok, overBudget: s.ms > SOFT_STEP_MS, timedOut: s.err?.includes('[TIMEOUT]') ?? false, brokerErrors: s.brokerErrors || 0 })),
  }) + '\n');
} catch (e) { console.warn(`! 遥测写入失败：${e.message}`); }

if (timingMode) {
  const slow = [...doneResults].sort((a, b) => b.ms - a.ms).slice(0, 12);
  console.log(`\n[计时] 池=${POOL} 项数=${activeSteps.length} 总耗时=${(totalMs / 1000).toFixed(1)}s；最慢 12 项：`);
  for (const s of slow) console.log(`  ${String(s.ms).padStart(6)}ms  ${s.ok ? '✓' : '✗'} ${s.name}`);
}
if (overSoft.length || overTotal || brokerErrors >= 3) {
  const delta = prevTotalMs == null ? '' : `，较上次同模式 ${totalMs >= prevTotalMs ? '+' : ''}${(((totalMs - prevTotalMs) / prevTotalMs) * 100).toFixed(0)}%`;
  console.log(`[预算] 总耗时 ${(totalMs / 1000).toFixed(1)}s / 软预算 ${(SOFT_TOTAL_MS / 1000).toFixed(0)}s${overTotal ? '（超）' : ''}${delta}；超单步软预算 ${(SOFT_STEP_MS / 1000).toFixed(0)}s 的项 ${overSoft.length} 个；broker 错误 ${brokerErrors}${brokerErrors >= 3 ? '（环境噪声，读数不可信）' : ''}`);
  for (const s of overSoft.slice(0, 5)) console.log(`  ! ${s.name} ${(s.ms / 1000).toFixed(1)}s`);
}

for (const s of results) {
  const st = structured(s);
  if (!quiet) {
    console.log(`\n== ${s.name} ==`);
    if (st) printStructure(st);
    else if (s.out.trim()) console.log(s.out.trim());
  }
  if (!s.ok && ADVISORY_NAMES.has(s.name)) {
    console.error(`! [建议·不阻断] ${s.name} 未达标（仅报告）：`);
    const tail = (s.err || s.out).trim().split('\n').slice(-5).join('\n');
    if (tail) console.error(tail);
  } else if (!s.ok) {
    console.error(`✗ ${s.name} 未通过`);
    if (st && st.errors?.length) {
      for (const e of st.errors) console.error(`  ✗ ${e}`);
    } else {
      const tail = (s.err || s.out).trim().split('\n').slice(-12).join('\n');
      if (tail) console.error(tail);
    }
  }
}

if (writeStatus && !fastMode) {
  /* 逐层结构结果：复用同一次「层内结构（逐层）」的 JSON 输出（单一事实源），
     不再同步 spawnSync 重跑——收尾不阻塞，也省掉一遍全层体检 */
  const structureStep = results.find((s) => s.name === '层内结构（逐层）');
  const structure = structureStep ? structured(structureStep) : null;

  const layers = {};
  for (const s of results) {
    if (s.layer === '*') continue;
    const L = s.layer;
    (layers[L] ||= { ok: true, steps: [] }).steps.push({ name: s.name, ok: s.ok });
    if (!s.ok) layers[L].ok = false;
  }
  /* 把结构体检结果并进每层：结构错误 → 该层红；未建层 → todo 名单 */
  const todo = [];
  const structureWarnings = structure ? (structure.warnings || []) : [];
  if (structure) {
    for (const [code, L] of Object.entries(structure.layers)) {
      if (L.state === 'todo') {
        todo.push(code);
        continue;
      }
      const entry = (layers[code] ||= { ok: true, steps: [] });
      entry.steps.unshift({ name: '层内结构', ok: L.ok });
      if (!L.ok) entry.ok = false;
    }
  }

  /* 未建层不进 layers：全局门禁带层码只为溯源，不能把「只有层卡」的层同时登记成 todo 和有门禁的层 */
  for (const code of todo) delete layers[code];

  /* 状态必须可证新鲜：把当前产物的构建指纹一并写入，界面指纹不一致就视为过期，不显示状态 */
  let artifactStamp = null;
  const repoRoot = path.resolve(root, '..');
  const siteOut = derivedOut(repoRoot);
  const outHtml = path.join(siteOut || root, 'index.html');
  if (fs.existsSync(outHtml)) {
    const m = fs.readFileSync(outHtml, 'utf8').match(/"stamp":"(c-[0-9a-f]{7})"/);
    if (m) artifactStamp = m[1];
  }

  /* 密钥位：只报"有没有、在哪、什么时候"，永不报值；清单来自 I05 部署清单 */
  const secrets = [];
  try {
    const repoRoot = path.resolve(root, '..');
    const yaml = fs.readFileSync(path.join(root, 'delivery/I05_deploy/部署清单.yaml'), 'utf8');
    const block = yaml.split(/^secrets:/m)[1] || '';
    const envFile = path.join(repoRoot, '.local/env.local');
    let envTxt = '', envAt = null;
    if (fs.existsSync(envFile)) {
      envTxt = fs.readFileSync(envFile, 'utf8');
      const d = fs.statSync(envFile).mtime;
      const pad = (n) => String(n).padStart(2, '0');
      envAt = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    for (const chunk of block.split(/^ {2}- name:/m).slice(1)) {
      const name = (chunk.match(/^\s*(\S+)/) || [, ''])[1];
      const key = (chunk.match(/local_key:\s*(\S+)/) || [, ''])[1];
      const ciKey = (chunk.match(/ci_env:\s*(\S+)/) || [, ''])[1];
      const where = (chunk.match(/where:\s*(.+)/) || [, ''])[1].trim();
      const purpose = (chunk.match(/purpose:\s*(.+)/) || [, ''])[1].trim();
      const inCI = process.env.CI === 'true';
      /* 谁跑的就只能证明谁：CI 侧看不到本机 .local，本机也看不到 GitHub Secrets */
      const localOk = inCI ? null : !!(key && new RegExp('^\\s*(export\\s+)?' + key + '\\s*=\\s*\\S', 'm').test(envTxt));
      const ciOk = inCI ? !!(ciKey && process.env[ciKey]) : null;
      secrets.push({ name, where, purpose, local: localOk, ci: ciOk, localAt: localOk ? envAt : null });
    }
  } catch { /* 清单缺失由门禁报红，这里静默 */ }

  /* 域级预警：按层码首字母聚合"该域有几层门禁红"。聚合只在唯一生产者做，
     端上只读不算——避免生产/消费两端各算一遍导致漂移（曾踩过层码去重坑）。
     只登记有红的域（零噪声），值封顶 9 显示 9+（MD3 Badge max 范式）。 */
  const domainAlerts = {};
  for (const [code, L] of Object.entries(layers)) {
    if (L.ok) continue;
    const dom = code[0];
    domainAlerts[dom] = (domainAlerts[dom] || 0) + 1;
  }

  const status = {
    schema: 'console-status/4',
    secrets,
    stamp: artifactStamp,
    domainAlerts,
    structure: structure ? structure.summary : null,
    todo,
    warnings: structureWarnings,
    generatedAt: (() => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  })(),
    summary: { total: activeSteps.length, passed: activeSteps.length - failed, failed },
    global: results.filter((s) => s.layer === '*').map((s) => ({ name: s.name, ok: s.ok })),
    layers,
  };
  const statusRepoRoot = path.resolve(root, '..');
  const statusOutDir = derivedOut(statusRepoRoot) || path.join(statusRepoRoot, 'projects');
  const out = path.join(statusOutDir, 'status.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  /* status.json 是运行态上传元数据，紧凑写入以节省整站上传预算 */
  fs.writeFileSync(out, JSON.stringify(status));
  console.log(`\n已写出检查状态：${path.relative(statusRepoRoot, out)}`);
  /* 状态写入改变了派生产物输入：同一进程内立刻重建，消除「--status 后再跑一遍全量」的往返 */
  const derivedBuild = path.join(root, 'delivery/I01_build/generators/derived-project/build.mjs');
  const rb = spawnSync(process.execPath, [derivedBuild], {
    cwd: statusRepoRoot, stdio: quiet ? 'pipe' : 'inherit', timeout: STEP_TIMEOUT,
  });
  if (rb.status !== 0) console.error('✗ --status 后重建派生产物失败，请手动重跑 derived-project/build.mjs');
  else console.log('✓ 已同步重建派生产物（无需再跑第二遍全量）');
}

const advisoryBad = results.filter((s) => s && !s.ok && ADVISORY_NAMES.has(s.name)).length;
const suffix = `${fastMode ? '（快子集）' : ''}${advisoryBad ? `（另 ${advisoryBad} 项建议项未达标，不阻断）` : ''}`;
if (failed) {
  console.error(`\n统一检查失败：${failed}/${activeSteps.length} 项未通过${suffix} · 用时 ${wall}`);
  process.exit(1);
}
console.log(`\n统一检查通过：${activeSteps.length}/${activeSteps.length} 项${suffix} · 用时 ${wall}`);
