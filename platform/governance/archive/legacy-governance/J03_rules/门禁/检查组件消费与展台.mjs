#!/usr/bin/env node
// R-CN-26 组件消费与展台一致性（S41 生效）
//   1) 清单 ↔ 展台 ↔ 测试三方一致：supported 能力必须有清单预览，并在 I03 一致性测试中被显式引用
//   2) 展台生成物必须与清单/渲染源一致（component-workbench/build.mjs --check）
//   3) J10 验收台必须有单壳组件展台视图（~组件展台 + 侧栏入口 + 每组件详情分片），不得再为每组件生成独立视图/HTML
//   4) 项目手写组件类/自建同类组件：零容忍（S44 清零后删除存量基线）
// 用法：node governance/J03_rules/门禁/检查组件消费与展台.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadManifests, scanProjectViolations, projectRuleZh } from './lib/component-registry.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../../..');
const repoRoot = path.resolve(skeleton, '..');
const errors = [];
const warnings = [];

/* S44 全项目迁移完成后：按钮域 / 表格域手写组件零容忍，不再有存量基线或白名单。 */
const BASELINE_DOMAINS = [
  { key: 'button', scan: 'button', label: '按钮域' },
  { key: 'table', scan: 'table', label: '表格域' },
  { key: 'input', scan: 'input', label: '输入域' },
  { key: 'select', scan: 'select', label: '下拉域' },
  { key: 'field', scan: 'field', label: '字段域' },
  { key: 'dialog', scan: 'dialog', label: '弹窗域' },
  { key: 'tabs', scan: 'tabs', label: '标签页域' },
  { key: 'tag', scan: 'tag', label: '标签域' },
  { key: 'tooltip', scan: 'tooltip', label: '提示域' },
  { key: 'toast', scan: 'toast', label: '轻提示域' },
  { key: 'counter-badge', scan: 'counter-badge', label: '计数徽标域' },
];

const entries = loadManifests(skeleton);

/* 1) 清单 ↔ 测试 ↔ 基线 */
for (const entry of entries) {
  const m = entry.manifest;
  const testRel = `quality/I03_test/tests/components/${m.component}.conformance.test.mjs`;
  const testFile = path.join(skeleton, testRel);
  if (!fs.existsSync(testFile)) {
    errors.push(`${entry.rel}: 缺组件一致性测试 ${testRel}`);
  } else {
    const testText = fs.readFileSync(testFile, 'utf8');
    for (const p of m.previews || []) {
      if (!testText.includes(`'${p.id}'`) && !testText.includes(`"${p.id}"`)) {
        errors.push(`${entry.rel}: preview ${p.id} 未在 ${testRel} 中显式引用（每个 supported 预览都必须有测试）`);
      }
    }
    for (const [key, status] of Object.entries(m.capabilityMatrix || {})) {
      if (status !== 'supported') continue;
      if (!testText.includes(`'${key}'`) && !testText.includes(`"${key}"`)) {
        errors.push(`${entry.rel}: supported 能力 ${key} 未在 ${testRel} 中显式引用`);
      }
    }
  }
  const visualRel = `quality/I03_test/tests/${m.component}.visual.baseline.json`;
  if (!fs.existsSync(path.join(skeleton, visualRel))) errors.push(`${entry.rel}: 缺视觉回归基线 ${visualRel}`);
}

/* 2) 展台生成器 --check：生成物必须与清单/渲染源一致 */
const generator = path.join(skeleton, 'delivery/I01_build/generators/component-workbench/build.mjs');
const r = spawnSync(process.execPath, [generator, '--check'], { cwd: repoRoot, encoding: 'utf8' });
if (r.status !== 0) {
  errors.push(`组件展台生成物过期或不一致（跑 node platform/delivery/I01_build/generators/component-workbench/build.mjs 重建）：${(r.stderr || r.stdout || '').trim().split('\n')[0] || '未知错误'}`);
}

/* 3) 组件展台单壳（派生验收台退役后直接校验生成器产物，ADR-0066）：
   单壳入口 + 每组件详情路由分片 + 主区不自带第二套导航；旧每组件独立展台路径必须清零 */
const wbDir = path.join(skeleton, 'design-system/A10_design_system/dist/workbench');
const wbIndex = path.join(wbDir, 'index.html');
const CATALOG = 'platform/design-system/A10_design_system/~组件展台';
if (!fs.existsSync(wbIndex)) {
  errors.push('组件展台产物缺失：platform/design-system/A10_design_system/dist/workbench/index.html（跑 node platform/delivery/I01_build/generators/component-workbench/build.mjs 重建）');
} else {
  const indexHtml = fs.readFileSync(wbIndex, 'utf8');
  /* 导航唯一入口：组件树归验收台侧栏（导航片树），展台主区不得自带侧栏/第二套菜单 */
  if (/class="wb-side"|data-wb-nav|class="wb-nav/.test(indexHtml)) {
    errors.push('组件展台主区自带导航（wb-side / wb-nav）：导航必须归验收台统一侧栏，内容区不放第二套菜单');
  }
  const rm = indexHtml.match(/window\.__WB_ROUTES__=(\{[\s\S]*?\});<\/script>/);
  if (!rm) {
    errors.push('组件展台单壳缺路由表 window.__WB_ROUTES__（详情页无从加载）');
  } else {
    let routes = {};
    try { routes = JSON.parse(rm[1]); } catch { errors.push('组件展台路由表不是合法 JSON'); }
    const chunkDir = path.join(wbDir, 'data/chunks');
    const packCache = new Map();
    const loadPack = (id) => {
      if (packCache.has(id)) return packCache.get(id);
      const f = path.join(chunkDir, `${id}.js`);
      let pack = null;
      if (fs.existsSync(f)) {
        const code = fs.readFileSync(f, 'utf8');
        const open = code.indexOf('=', code.indexOf('__KAIWU_CHUNKS__['));
        try { pack = JSON.parse(code.slice(open + 1).trim().replace(/;$/, '')); } catch { pack = null; }
      }
      packCache.set(id, pack);
      return pack;
    };
    for (const entry of entries) {
      const key = `${entry.component}/${entry.recipe}`;
      const route = routes[key];
      if (!route || !route.chunk) {
        errors.push(`组件展台缺组件详情路由：${key}`);
        continue;
      }
      const pack = loadPack(route.chunk);
      if (!pack || !pack[key] || typeof pack[key].html !== 'string') {
        errors.push(`组件展台缺详情分片：${key}（data/chunks/${route.chunk}.js）`);
        continue;
      }
      if (pack[key].html.includes(`components/${entry.component}/${entry.recipe}/~展台`)) {
        errors.push(`组件展台单壳内容仍引用旧每组件路径：${key}；应统一为 ${CATALOG}#component=${key}`);
      }
    }
  }
}

/* 4) 项目手写组件类：分域治理
   - 已迁完的域（按钮/表格）：零容忍，任何新增即红；
   - 其余域：存量基线只减不增（基线登记在 门禁/基线/组件手写存量.json）——
     超过基线即红，低于基线提示可下调。规则超前于实现时用基线承接，
     不假装已经清零，也不因未迁完而阻断交付（度量分级：L1 只对已确立不变量硬红）。 */
const ZERO_TOLERANCE_DOMAINS = new Set(['button', 'table']);
const baselineFile = path.join(skeleton, 'governance/J03_rules/门禁/基线/组件手写存量.json');
const writeBaseline = process.argv.includes('--write-baseline');

let baseline = { domains: {} };
if (fs.existsSync(baselineFile)) {
  try { baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8')); } catch (e) { errors.push(`组件手写存量基线解析失败：${e.message}`); }
} else if (!writeBaseline) {
  errors.push('缺组件手写存量基线：governance/J03_rules/门禁/基线/组件手写存量.json（先跑 --write-baseline 生成）');
}

const domainStats = [];
const nextBaseline = { schema: 'component-handwritten-baseline/1', generatedAt: new Date().toISOString().slice(0, 10), domains: {} };
for (const d of BASELINE_DOMAINS) {
  const current = scanProjectViolations(repoRoot, d.scan);
  const zero = ZERO_TOLERANCE_DOMAINS.has(d.key);
  const base = baseline.domains?.[d.key] ?? {};
  const cur = {};
  for (const v of current) {
    const key = `${v.file}||${v.rule}`;
    cur[key] = v.count;
    if (zero) {
      errors.push(`手写组件（${d.label}·${projectRuleZh(v.rule)}）：${v.file} ×${v.count}；必须改用 A01 声明式 API，不得自建同类组件`);
      continue;
    }
    const allowed = base[key];
    if (allowed === undefined) {
      errors.push(`手写组件新增（${d.label}·${projectRuleZh(v.rule)}）：${v.file} ×${v.count}；该域已登记存量基线，新增即红`);
    } else if (v.count > allowed) {
      errors.push(`手写组件超存量（${d.label}·${projectRuleZh(v.rule)}）：${v.file} ×${v.count} > 基线 ${allowed}；存量只减不增`);
    }
  }
  if (!zero) {
    for (const [key, allowed] of Object.entries(base)) {
      if (cur[key] === undefined) warnings.push(`存量已清零，可下调基线：${d.label} ${key.replace('||', '·')}（原 ${allowed}）`);
    }
    nextBaseline.domains[d.key] = cur;
  }
  domainStats.push({ ...d, zero, entries: current.length, total: current.reduce((n, v) => n + v.count, 0) });
}
if (writeBaseline) {
  fs.mkdirSync(path.dirname(baselineFile), { recursive: true });
  fs.writeFileSync(baselineFile, JSON.stringify(nextBaseline, null, 2) + '\n');
  console.log(`✓ 已写组件手写存量基线：${path.relative(repoRoot, baselineFile)}（${Object.entries(nextBaseline.domains).map(([k, v]) => `${k} ${Object.keys(v).length} 项`).join('；')}）`);
}

if (errors.length) {
  console.error(`\n✗ R-CN-26 组件消费与展台一致性未通过（${errors.length} 项）：`);
  for (const e of errors.slice(0, 40)) console.error(' - ' + e);
  if (errors.length > 40) console.error(` ... 其余 ${errors.length - 40} 项省略`);
  process.exit(1);
}
console.log(`✓ R-CN-26 组件消费与展台：${entries.length} 个组件清单↔展台↔测试一致；${domainStats.map((d) => `${d.label}手写组件 ${d.entries} 项/${d.total} 次${d.zero ? '（零容忍）' : '（存量基线内）'}`).join('；')}`);
