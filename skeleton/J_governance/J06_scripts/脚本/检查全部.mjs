#!/usr/bin/env node
// 统一检查入口：一条命令跑完全部门禁
// 用法：node J_governance/J06_scripts/脚本/检查全部.mjs [--status] [--quiet] [--fix]
//   --status  额外把逐项结果写成 J_governance/J10_console/out/status.json，供验收台显示层状态
//   --quiet   只打印失败项与总结（提交钩子用：正常提交不刷屏）
//   --fix     先按登记重跑全部生成器（派生物 + 验收台产物），再检查：改完源不用手动重建
//   说明：全量 31 项本机约 8 秒（单项最长 2.7 秒），因此不设"只跑受影响层"的快检——
//   那会把一致性交给记忆；真正的耗时在网络上，见 .githooks 与远端通道。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const writeStatus = process.argv.includes('--status');
const quiet = process.argv.includes('--quiet');
const fixFirst = process.argv.includes('--fix');
const BUILD_DIR = 'I_delivery/I01_build';

/* 每项门禁声明它约束哪些层：'*' 表示全局约束（任一失败，全台转红） */
const steps = [
  ['层卡生成物比对', ['J_governance/J06_scripts/脚本/生成层卡.mjs', '--check'], '*'],
  ['目录结构', ['J_governance/J03_rules/门禁/检查目录结构.mjs'], '*'],
  ['层表口径一致', ['J_governance/J03_rules/门禁/检查层表口径.mjs'], '*'],
  ['依赖方向与内核纯性', ['J_governance/J03_rules/门禁/检查依赖方向.mjs'], '*'],
  ['文档链接与白名单', ['J_governance/J03_rules/门禁/检查文档.mjs'], '*'],
  ['层内结构（逐层）', ['J_governance/J03_rules/门禁/检查层结构.mjs'], '*'],
  ['设计系统层内结构', ['J_governance/J03_rules/门禁/检查设计系统.mjs', '--strict'], 'A10'],
  ['令牌 DTCG 合规', ['J_governance/J03_rules/门禁/检查令牌格式.mjs', '--strict'], 'A10'],
  ['主题包契约与对比度', ['J_governance/J03_rules/门禁/检查主题.mjs', '--strict'], 'A10'],
  ['视图层结构与语义', ['J_governance/J03_rules/门禁/检查视图.mjs', '--strict'], 'A01'],
  ['交互层内结构', ['J_governance/J03_rules/门禁/检查交互.mjs', '--strict'], 'A02'],
  ['派生产物一致（I01 生成器包）', ['I_delivery/I01_build/build-all.mjs', '--check'], 'I01'],
  ['交互行为测试', ['--test', 'A_client/A02_interaction/tests/behaviors.test.mjs', 'A_client/A02_interaction/tests/coverage.test.mjs', 'A_client/A02_interaction/tests/industry.test.mjs'], 'A02'],
  ['对比度（WCAG AA）', ['J_governance/J06_scripts/脚本/检查对比度.mjs'], 'A10'],
  ['图标结构', ['J_governance/J03_rules/门禁/检查图标.mjs'], 'A10'],
  ['节奏（间距/字号/行高）', ['J_governance/J06_scripts/脚本/检查节奏.mjs'], 'A10'],
  ['验收台产物一致', ['J_governance/J03_rules/门禁/检查验收台.mjs', '--strict'], 'J10'],
  ['产物可复现', ['J_governance/J03_rules/门禁/检查可复现.mjs'], 'J10'],
  ['构建脚本登记', ['J_governance/J03_rules/门禁/检查构建脚本.mjs'], 'I01'],
  ['规则与门禁可追溯', ['J_governance/J03_rules/门禁/检查规则追溯.mjs'], 'J03'],
  ['脚本可用性', ['J_governance/J03_rules/门禁/检查脚本可用.mjs'], 'J06'],
  ['流水线单一', ['J_governance/J03_rules/门禁/检查流水线.mjs'], 'I08'],
  ['密钥不入库', ['J_governance/J03_rules/门禁/检查密钥.mjs'], 'H04'],
  ['部署清单合规', ['J_governance/J03_rules/门禁/检查部署清单.mjs'], 'I05'],
  ['许可与品牌', ['J_governance/J03_rules/门禁/检查品牌与许可.mjs'], 'J02'],
  /* Wave1 并行会话交付层的层内测试（治理接线：有实现必须纳管，状态才转 ok） */
  ['E01 仓储契约测试', ['--test', 'E_data/E01_repository/tests/repository.test.mjs'], 'E01'],
  ['E02 ORM 契约测试', ['--test', 'E_data/E02_orm/tests/consistency.test.mjs', 'E_data/E02_orm/tests/query-parity.test.mjs', 'E_data/E02_orm/tests/relational.test.mjs'], 'E02'],
  ['E03 缓存契约测试', ['--test', 'E_data/E03_cache/tests/cache.test.mjs'], 'E03'],
  ['E04 持久化契约测试', ['--test', 'E_data/E04_persistence/tests/adapters.test.mjs', 'E_data/E04_persistence/tests/contract.test.mjs', 'E_data/E04_persistence/tests/contract-suite.mjs'], 'E04'],
  ['E08 迁移测试', ['--test', 'E_data/E08_migration/tests/migration.test.mjs'], 'E08'],
  ['F04 认证契约测试', ['--test', 'F_infrastructure/F04_auth/tests/auth-contract.test.mjs'], 'F04'],
  ['F07 内核能力契约测试', ['--test', 'F_infrastructure/F07_kernel_capability/tests/clock-contract.test.mjs', 'F_infrastructure/F07_kernel_capability/tests/id-contract.test.mjs', 'F_infrastructure/F07_kernel_capability/tests/logger-contract.test.mjs', 'F_infrastructure/F07_kernel_capability/tests/random-crypto.test.mjs'], 'F07'],
  ['H01 可观测测试', ['--test', 'H_cross_cutting/H01_observability/tests/logger.test.mjs', 'H_cross_cutting/H01_observability/tests/metrics.test.mjs', 'H_cross_cutting/H01_observability/tests/tracing.test.mjs'], 'H01'],
  ['H02 配置测试', ['--test', 'H_cross_cutting/H02_config/tests/config.test.mjs'], 'H02'],
  ['H04 安全测试', ['--test', 'H_cross_cutting/H04_security/tests/security.test.mjs'], 'H04'],
  ['D02 聚合测试', ['--test', 'D_domain/D02_aggregate/aggregate-root.test.mjs'], 'D02'],
  ['D03 实体测试', ['--test', 'D_domain/D03_entity/entity.test.mjs'], 'D03'],
  ['D04 值对象测试', ['--test', 'D_domain/D04_value_object/value-object.test.mjs', 'D_domain/D04_value_object/query-kernel.test.mjs'], 'D04'],
  ['D06 不变量测试', ['--test', 'D_domain/D06_invariant/invariant.test.mjs', 'D_domain/D06_invariant/optimistic-concurrency.test.mjs', 'D_domain/D06_invariant/state-machine.test.mjs'], 'D06'],
  ['C01 应用服务测试', ['--test', 'C_application/C01_service/service.test.mjs'], 'C01'],
  ['C05 装配根测试', ['--test', 'C_application/C05_composition_root/composition-root.test.mjs', 'C_application/C05_composition_root/routing.test.mjs'], 'C05'],
  ['A03 状态测试', ['--test', 'A_client/A03_state/tests/state.test.mjs', 'A_client/A03_state/tests/store.test.mjs'], 'A03'],
  ['A06 端侧数据测试', ['--test', 'A_client/A06_data_access/tests/memory_data_source.test.mjs', 'A_client/A06_data_access/tests/remote_data_source.test.mjs'], 'A06'],
  ['I03 跨层契约测试', ['--test', 'I_delivery/I03_test/tests/b07_wire_contract.test.mjs', 'I_delivery/I03_test/tests/parity.test.mjs', 'I_delivery/I03_test/tests/swap_store_zero_change.test.mjs', 'I_delivery/I03_test/tests/e2e_skeleton.test.mjs'], 'I03'],
];

/* --fix：先按登记重建全部生成物（构建脚本登记门禁保证"登记=可重建"），再走检查。
   目的：改一处源 → 不用人肉「重建→再检查」两段往返，一轮就能给出结论。 */
function rebuild() {
  /* 只调编排入口：它扫 generators 下各包的 config.json 排依赖序，不认具体产物名 */
  const r = spawnSync(process.execPath, [path.join(root, BUILD_DIR, 'build-all.mjs')], {
    cwd: root,
    stdio: quiet ? 'pipe' : 'inherit',
  });
  if (r.status !== 0) {
    console.error('✗ 重建失败：I01 build-all.mjs');
    process.exit(1);
  }
  const console = path.join(root, 'J_governance/J10_console/src/build.mjs');
  spawnSync(process.execPath, [console], { cwd: root, stdio: quiet ? 'pipe' : 'inherit' });
}

if (fixFirst) rebuild();

/* 产物可复现（干净检出）只对「已提交树」有意义：pre-commit 面对的是含未提交编辑的工作树，
   干净检出必然不一致，属时机错误。故 pre-commit（KAIWU_PRECOMMIT=1）跳过该项，CI 对已提交树严格跑。 */
const activeSteps = process.env.KAIWU_PRECOMMIT ? steps.filter(([n]) => n !== '产物可复现') : steps;

const results = [];
let failed = 0;
for (const [name, args, layer] of activeSteps) {
  if (!quiet) console.log(`\n== ${name} ==`);
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: quiet ? 'pipe' : 'inherit' });
  const ok = r.status === 0;
  results.push({ name, ok, layer });
  if (!ok) {
    failed++;
    console.error(`✗ ${name} 未通过`);
    if (quiet && r.stdout) console.error(String(r.stdout).trim().split('\n').slice(-12).join('\n'));
  }
}

if (writeStatus) {
  /* 逐层结构结果：由层内结构门禁单独产出，用来区分"已建/未建"和逐层错误 */
  let structure = null;
  try {
    const r = spawnSync(process.execPath, ['J_governance/J03_rules/门禁/检查层结构.mjs', '--json'], {
      cwd: root,
      encoding: 'utf8',
    });
    if (r.stdout) structure = JSON.parse(r.stdout);
  } catch {
    structure = null;
  }

  const layers = {};
  for (const s of results) {
    if (s.layer === '*') continue;
    const L = s.layer;
    (layers[L] ||= { ok: true, steps: [] }).steps.push({ name: s.name, ok: s.ok });
    if (!s.ok) layers[L].ok = false;
  }
  /* 把结构体检结果并进每层：结构错误 → 该层红；未建层 → todo 名单 */
  const todo = [];
  const structureWarnings = structure ? structure.warnings : [];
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
  const outHtml = path.join(root, 'J_governance/J10_console/out/index.html');
  if (fs.existsSync(outHtml)) {
    const m = fs.readFileSync(outHtml, 'utf8').match(/"stamp":"(c-[0-9a-f]{7})"/);
    if (m) artifactStamp = m[1];
  }

  /* 密钥位：只报"有没有、在哪、什么时候"，永不报值；清单来自 I05 部署清单 */
  const secrets = [];
  try {
    const repoRoot = path.resolve(root, '..');
    const yaml = fs.readFileSync(path.join(root, 'I_delivery/I05_deploy/部署清单.yaml'), 'utf8');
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

  const status = {
    schema: 'console-status/3',
    secrets,
    stamp: artifactStamp,
    stamp: artifactStamp,
    structure: structure ? structure.summary : null,
    todo,
    warnings: structureWarnings,
    generatedAt: (() => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  })(),
    summary: { total: steps.length, passed: steps.length - failed, failed },
    global: results.filter((s) => s.layer === '*').map((s) => ({ name: s.name, ok: s.ok })),
    layers,
  };
  const out = path.join(root, 'J_governance/J10_console/out/status.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(status, null, 2) + '\n');
  console.log(`\n已写出检查状态：skeleton/J_governance/J10_console/out/status.json`);
}

if (failed) {
  console.error(`\n统一检查失败：${failed}/${steps.length} 项未通过`);
  process.exit(1);
}
console.log(`\n统一检查通过：${steps.length}/${steps.length} 项`);
