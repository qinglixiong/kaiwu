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
import { derivedOut } from '../../../quality/J06_scripts/脚本/lib/derived-project.mjs';
import { loadManifests, scanProjectViolations, projectRuleZh } from './lib/component-registry.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../..');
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

/* 3) 派生验收台：组件展台作为导航片（workbench）提供单壳视图 + 侧栏分组入口 + 每组件详情分片；旧每组件独立视图必须清零 */
const siteOut = derivedOut(repoRoot);
const outFile = siteOut ? path.join(siteOut, 'index.html') : '';
if (!outFile || !fs.existsSync(outFile)) {
  errors.push('派生验收项目产物缺失：projects/<id>/out/index.html（需用 derived-project/build.mjs 重建）');
} else {
  const out = fs.readFileSync(outFile, 'utf8');
  const catalogPath = 'platform/design-system/A10_design_system/~组件展台';
  let data = null;
  try {
    const m = out.match(/window\.__CONSOLE__=(\{[\s\S]*?\});<\/script>/);
    data = m ? JSON.parse(m[1]) : null;
  } catch {
    data = null;
  }
  if (!data) {
    errors.push('派生验收项目产物无法解析 __CONSOLE__ 数据块');
  } else {
    if (!data.content || !data.content[catalogPath]) errors.push(`派生验收项目缺组件展台单壳视图：${catalogPath}`);
    const wbSlice = (data.slices || []).find((s) => s.id === 'workbench');
    if (!wbSlice || !wbSlice.nodes.some((n) => n.p === catalogPath)) {
      errors.push('侧栏缺组件展台导航片分组入口（应来自导航片契约 workbench）');
    }
    const chunkDir = path.join(siteOut, 'chunks');
    const packByChunk = new Map();
    for (const id of data.chunks || []) {
      const f = path.join(chunkDir, `${id}.js`);
      if (!fs.existsSync(f)) continue;
      const code = fs.readFileSync(f, 'utf8');
      const idx = code.indexOf(']=');
      if (idx === -1) continue;
      try { packByChunk.set(id, JSON.parse(code.slice(idx + 2, -1))); } catch { /* 结构错误由检查验收台报 */ }
    }
    let workbenchHtml = '';
    for (const pack of packByChunk.values()) {
      if (pack[catalogPath] && typeof pack[catalogPath].html === 'string') workbenchHtml = pack[catalogPath].html;
    }
    if (!workbenchHtml) {
      errors.push('派生项目分片中找不到组件展台视图内容（需重建）');
    } else {
      /* 导航唯一入口：组件树归验收台侧栏（导航片树），组件展台文档主区不得自带侧栏/导航（同类反模式严格限制） */
      if (/class="wb-side"|data-wb-nav|class="wb-nav/.test(workbenchHtml)) {
        errors.push('组件展台文档主区自带导航（wb-side / wb-nav）：导航必须归验收台统一侧栏，内容区不放第二套菜单');
      }
      const rm = workbenchHtml.match(/window\.__WB_ROUTES__=(\{[\s\S]*?\});<\/script>/);
      if (!rm) {
        errors.push('组件展台单壳视图缺路由表 window.__WB_ROUTES__');
      } else {
        let routes = {};
        try { routes = JSON.parse(rm[1]); } catch { errors.push('组件展台路由表不是合法 JSON'); }
        for (const entry of entries) {
          const key = `${entry.component}/${entry.recipe}`;
          const route = routes[key];
          if (!route || !route.chunk) {
            errors.push(`组件展台缺组件详情路由：${key}`);
            continue;
          }
          const pack = packByChunk.get(route.chunk);
          if (!pack || !pack[key] || typeof pack[key].html !== 'string') {
            errors.push(`组件展台缺详情分片：${key}（${route.chunk}.js）`);
          }
        }
      }
    }
    for (const entry of entries) {
      const legacy = `platform/design-system/A10_design_system/components/${entry.component}/${entry.recipe}/~展台`;
      const legacyNode = (data.slices || []).some((s) => s.nodes.some((n) => n.p === legacy));
      if ((data.content && data.content[legacy]) || legacyNode) {
        errors.push(`派生验收项目仍存在每组件独立展台视图：${legacy}；应统一为 ${catalogPath}#component=${entry.component}/${entry.recipe}`);
      }
      if (workbenchHtml.includes(`components/${entry.component}/${entry.recipe}/~展台`)) {
        errors.push(`组件展台单壳内容仍引用旧每组件路径：${entry.component}/${entry.recipe}`);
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
