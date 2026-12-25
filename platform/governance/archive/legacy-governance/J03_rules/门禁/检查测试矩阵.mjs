#!/usr/bin/env node
// 门禁 · 测试矩阵覆盖校验（I03 测试矩阵）
//   单一真源：quality/I03_test/测试矩阵.json（特性 × 形态 × 适配器 × 测试文件 × 状态）。
//   判据：
//     - 结构封闭：feature/form/adapter/status 必须落在矩阵登记枚举内；条目 id 唯一。
//     - verified：testFile 必须在位（相对仓库根），缺文件即红——不得把暂缺单元标 verified。
//     - planned：文件可暂缺，列入待接线清单（告警，不阻断）。
//     - pending：尚未开始，testFile 可为空。
//     - skipped：显式跳过，必须写 dependsOn 注明依赖卡，否则红。
//     - traitVocabulary：必须恰好按顺序覆盖 PT-01…PT-16（16 维）；每条 entry traits 非空且全部在册。
// 用法：
//   node governance/J03_rules/门禁/检查测试矩阵.mjs              默认检查，失败 exit 1
//   node governance/J03_rules/门禁/检查测试矩阵.mjs --report     仅报告，exit 0
//   node governance/J03_rules/门禁/检查测试矩阵.mjs --self-test  正/负例自测
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..');
const repoRoot = path.dirname(platformRoot);
const matrixFile = path.join(platformRoot, 'quality/I03_test/测试矩阵.json');

const reportOnly = process.argv.includes('--report');
const SELF_TEST = process.argv.includes('--self-test');

const REQUIRED_ENTRY_KEYS = ['id', 'feature', 'form', 'adapter', 'status'];

/** 项目特性画像固定 16 维（唯一口径：项目特性技能 references/特性到层影响矩阵.md）。 */
const EXPECTED_TRAITS = ['PT-01', 'PT-02', 'PT-03', 'PT-04', 'PT-05', 'PT-06', 'PT-07', 'PT-08', 'PT-09', 'PT-10', 'PT-11', 'PT-12', 'PT-13', 'PT-14', 'PT-15', 'PT-16'];

/** 路径合法性：仓库根相对、正向相对路径，禁止绝对路径与 `..` 穿越。 */
function safeRelPath(p) {
  return typeof p === 'string' && p.length > 0 && !path.isAbsolute(p) && !p.split('/').includes('..');
}

/**
 * 纯检查函数：正式扫描与 --self-test 共用同一判据。
 * @param {object} matrix 解析后的矩阵对象
 * @param {{exists?: (rel: string) => boolean}} [opts] exists 注入文件存在判定（自测用）
 * @returns {{errors: string[], warnings: string[], planned: string[], counts: Record<string, number>}}
 */
export function checkMatrix(matrix, opts = {}) {
  const errors = [];
  const warnings = [];
  const planned = [];
  const counts = { verified: 0, planned: 0, pending: 0, skipped: 0 };
  const exists = opts.exists ?? ((rel) => fs.existsSync(path.join(repoRoot, rel)));

  if (!matrix || typeof matrix !== 'object') {
    errors.push('测试矩阵不是对象');
    return { errors, warnings, planned, counts };
  }
  if (matrix.schema !== 'test-matrix/1') errors.push(`schema 必须是 test-matrix/1（现为 ${String(matrix.schema)}）`);

  const forms = new Set(matrix.forms ?? []);
  const features = new Set(matrix.features ?? []);
  const adapters = new Set(matrix.adapters ?? []);
  const statuses = new Set(matrix.statuses ?? []);
  for (const [name, set] of [['forms', forms], ['features', features], ['adapters', adapters], ['statuses', statuses]]) {
    if (!set.size) errors.push(`矩阵枚举 ${name} 为空`);
  }

  const vocab = Array.isArray(matrix.traitVocabulary) ? matrix.traitVocabulary : [];
  const traitIds = [];
  for (const [i, trait] of vocab.entries()) {
    const where = `traitVocabulary[${i}]`;
    if (!trait || typeof trait !== 'object') { errors.push(`${where} 不是对象`); continue; }
    if (typeof trait.id !== 'string' || !trait.id) errors.push(`${where} 缺 id`);
    if (typeof trait.label !== 'string' || !trait.label.trim()) errors.push(`${where} ${trait.id ?? '?'} label 为空`);
    if (trait.id && traitIds.includes(trait.id)) errors.push(`${where} id 重复：${trait.id}`);
    if (trait.id) traitIds.push(trait.id);
  }
  if (JSON.stringify(traitIds) !== JSON.stringify(EXPECTED_TRAITS)) {
    errors.push(`traitVocabulary 必须恰好按顺序覆盖 ${EXPECTED_TRAITS.join(',')}（现为 ${traitIds.join(',') || '空'}）`);
  }
  const traitSet = new Set(traitIds);

  const entries = Array.isArray(matrix.entries) ? matrix.entries : [];
  if (!entries.length) errors.push('entries 为空：矩阵至少要有一条覆盖单元');

  const seenIds = new Set();
  for (const [index, entry] of entries.entries()) {
    const where = `entries[${index}]`;
    if (!entry || typeof entry !== 'object') { errors.push(`${where} 不是对象`); continue; }

    for (const key of REQUIRED_ENTRY_KEYS) {
      if (typeof entry[key] !== 'string' || !entry[key]) errors.push(`${where} 缺必填键 ${key}`);
    }
    if (seenIds.has(entry.id)) errors.push(`${where} id 重复：${entry.id}`);
    seenIds.add(entry.id);

    if (entry.feature && !features.has(entry.feature)) errors.push(`${where} 特性 ${entry.feature} 不在登记枚举`);
    if (entry.form && !forms.has(entry.form)) errors.push(`${where} 形态 ${entry.form} 不在登记枚举`);
    if (entry.adapter && !adapters.has(entry.adapter)) errors.push(`${where} 适配器 ${entry.adapter} 不在登记枚举`);
    if (entry.status && !statuses.has(entry.status)) errors.push(`${where} 状态 ${entry.status} 不在登记枚举`);

    if (!Array.isArray(entry.traits) || entry.traits.length === 0) {
      errors.push(`${where} 缺 traits（必须是非空数组）`);
    } else {
      for (const trait of entry.traits) {
        if (!traitSet.has(trait)) errors.push(`${where} 特性 trait ${trait} 不在 traitVocabulary`);
      }
    }

    const file = typeof entry.testFile === 'string' ? entry.testFile : '';
    if (entry.status === 'verified') {
      counts.verified += 1;
      if (!file) {
        errors.push(`${where} 状态 verified 必须填 testFile（不得把暂缺单元标 verified）`);
      } else if (!safeRelPath(file)) {
        errors.push(`${where} testFile 路径不合法：${file}`);
      } else if (!exists(file)) {
        errors.push(`${where} verified 但测试文件不存在：${file}`);
      }
    } else if (entry.status === 'planned') {
      counts.planned += 1;
      if (!file) {
        errors.push(`${where} 状态 planned 须登记预期 testFile 路径（可暂缺）`);
      } else if (!safeRelPath(file)) {
        errors.push(`${where} testFile 路径不合法：${file}`);
      } else if (!exists(file)) {
        planned.push(`${entry.id} → ${file}`);
      }
    } else if (entry.status === 'pending') {
      counts.pending += 1;
    } else if (entry.status === 'skipped') {
      counts.skipped += 1;
      if (typeof entry.dependsOn !== 'string' || !entry.dependsOn) {
        errors.push(`${where} 状态 skipped 必须写 dependsOn 注明依赖卡`);
      }
    }

    if (file && !safeRelPath(file)) errors.push(`${where} testFile 路径不合法：${file}`);
  }

  return { errors, warnings, planned, counts };
}

function loadMatrix() {
  if (!fs.existsSync(matrixFile)) {
    return { error: `缺测试矩阵文件：${path.relative(repoRoot, matrixFile)}` };
  }
  try {
    return { matrix: JSON.parse(fs.readFileSync(matrixFile, 'utf8')) };
  } catch (e) {
    return { error: `测试矩阵 JSON 解析失败：${e.message}` };
  }
}

function selfTest() {
  const validVocab = EXPECTED_TRAITS.map((id, i) => ({ id, label: `特性 ${id}` }));
  const auditTraits = ['PT-01', 'PT-02', 'PT-03', 'PT-05', 'PT-10', 'PT-14'];
  const valid = {
    schema: 'test-matrix/1',
    forms: ['full-server', 'serverless'],
    features: ['audit'],
    adapters: ['memory', 'kv'],
    statuses: ['verified', 'planned', 'pending', 'skipped'],
    traitVocabulary: validVocab,
    entries: [
      { id: 'audit|full-server|memory', feature: 'audit', form: 'full-server', adapter: 'memory', status: 'verified', testFile: 'platform/quality/I03_test/tests/demo.test.mjs', traits: auditTraits },
      { id: 'audit|serverless|kv', feature: 'audit', form: 'serverless', adapter: 'kv', status: 'skipped', dependsOn: '依赖卡 X', testFile: '', traits: auditTraits },
    ],
  };
  const cases = [
    {
      name: '合法矩阵（verified 文件在位 + skipped 注明依赖）应通过',
      matrix: valid,
      exists: () => true,
      expect: null,
    },
    {
      name: '未知特性应报错',
      matrix: { ...valid, entries: [{ id: 'x', feature: 'nope', form: 'full-server', adapter: 'memory', status: 'pending', traits: auditTraits }] },
      exists: () => true,
      expect: '特性 nope 不在登记枚举',
    },
    {
      name: 'verified 指向缺失文件应报错',
      matrix: { ...valid, entries: [{ id: 'y', feature: 'audit', form: 'full-server', adapter: 'memory', status: 'verified', testFile: 'platform/quality/I03_test/tests/missing.test.mjs', traits: auditTraits }] },
      exists: () => false,
      expect: '测试文件不存在',
    },
    {
      name: '重复 id 应报错',
      matrix: { ...valid, entries: [valid.entries[0], valid.entries[0]] },
      exists: () => true,
      expect: 'id 重复',
    },
    {
      name: 'planned 文件暂缺应放行并列入待接线',
      matrix: { ...valid, entries: [{ id: 'z', feature: 'audit', form: 'full-server', adapter: 'kv', status: 'planned', testFile: 'platform/quality/I03_test/tests/todo.test.mjs', traits: auditTraits }] },
      exists: () => false,
      expect: null,
      expectPlanned: 1,
    },
    {
      name: 'skipped 缺 dependsOn 应报错',
      matrix: { ...valid, entries: [{ id: 'w', feature: 'audit', form: 'serverless', adapter: 'kv', status: 'skipped', testFile: '', traits: auditTraits }] },
      exists: () => true,
      expect: 'dependsOn',
    },
    {
      name: '未知状态应报错',
      matrix: { ...valid, entries: [{ id: 'v', feature: 'audit', form: 'full-server', adapter: 'memory', status: 'maybe', traits: auditTraits }] },
      exists: () => true,
      expect: '状态 maybe 不在登记枚举',
    },
    {
      name: '条目引用未知 trait 应报错',
      matrix: { ...valid, entries: [{ id: 'u', feature: 'audit', form: 'full-server', adapter: 'memory', status: 'pending', traits: ['PT-99'] }] },
      exists: () => true,
      expect: '不在 traitVocabulary',
    },
    {
      name: '条目缺 traits 应报错',
      matrix: { ...valid, entries: [{ id: 't', feature: 'audit', form: 'full-server', adapter: 'memory', status: 'pending' }] },
      exists: () => true,
      expect: '缺 traits',
    },
    {
      name: 'traitVocabulary 缺一项应报错',
      matrix: { ...valid, traitVocabulary: validVocab.slice(0, 13) },
      exists: () => true,
      expect: 'traitVocabulary 必须恰好',
    },
  ];

  let ok = true;
  for (const c of cases) {
    const { errors, planned } = checkMatrix(c.matrix, { exists: c.exists });
    const hit = errors.join(' ');
    const pass = (c.expect ? hit.includes(c.expect) : errors.length === 0)
      && (c.expectPlanned === undefined || planned.length === c.expectPlanned);
    if (!pass) ok = false;
    console.log(`${pass ? '✓' : '✗'} ${c.name}${pass ? '' : `（期望 ${c.expect ?? '零命中'}，实际 ${hit || '零命中'}；planned=${planned.length}）`}`);
  }
  if (!ok) process.exit(1);
  console.log(`测试矩阵负例自测通过：${cases.length} 例`);
}

if (SELF_TEST) {
  selfTest();
} else {
  const { matrix, error } = loadMatrix();
  if (error) {
    console.error(`✗ 测试矩阵检查未通过：${error}`);
    if (!reportOnly) process.exit(1);
  } else {
    const { errors, warnings, planned, counts } = checkMatrix(matrix);
    for (const w of warnings) console.warn(`  ! ${w}`);
    if (planned.length) {
      console.warn(`  ! 待接线 planned 单元 ${planned.length} 个：`);
      for (const p of planned) console.warn(`    - ${p}`);
    }
    if (errors.length) {
      console.error(`✗ 测试矩阵检查未通过（${errors.length} 项）：`);
      for (const e of errors.slice(0, 40)) console.error(`  ✗ ${e}`);
      if (!reportOnly) process.exit(1);
    } else {
      console.log(`测试矩阵检查通过：verified ${counts.verified} / planned ${counts.planned} / pending ${counts.pending} / skipped ${counts.skipped}，枚举封闭、引用在位`);
    }
  }
}
