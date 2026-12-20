#!/usr/bin/env node
/**
 * 视觉回归：把预览页渲染成位图，与基线逐字节比对。
 * 用法：node 检查视觉回归.mjs [--update]   （--update 重设基线）
 * 依赖 macOS 的 qlmanage 与 sips；其它系统跳过并说明。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const repoRoot = path.resolve(root, '..');
/* 两张基线：亮色整页、暗色组件页 */
const cases = [
  { page: 'preview/views/设计系统预览.html', baseline: 'preview/baseline.png', label: '亮色整页' },
  { page: 'preview/views/暗色预览.html', baseline: 'preview/baseline-dark.png', label: '暗色组件页' },
];
const update = process.argv.includes('--update');
const THRESHOLD = 0.002; // 允许 0.2% 的字节差异（抗锯齿噪声）

if (os.platform() !== 'darwin') { console.log('非 macOS 环境，跳过视觉回归（需要 qlmanage）。'); process.exit(0); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vrt-'));
for (const c of cases) {
  c.pagePath = path.join(repoRoot, c.page);
  c.baselinePath = path.join(repoRoot, c.baseline);
  if (!fs.existsSync(c.pagePath)) { console.log(`跳过 ${c.label}：页面不存在`); continue; }
  const r1 = spawnSync('qlmanage', ['-t', '-s', '1200', '-o', tmp, c.pagePath], { stdio: 'ignore' });
  c.png = path.join(tmp, path.basename(c.pagePath) + '.png');
  if (r1.status !== 0 || !fs.existsSync(c.png)) { console.error(`✗ ${c.label} 渲染失败`); process.exit(1); }
  c.bmp = path.join(tmp, path.basename(c.pagePath) + '.bmp');
  const r2 = spawnSync('sips', ['-s', 'format', 'bmp', c.png, '--out', c.bmp], { stdio: 'ignore' });
  if (r2.status !== 0 || !fs.existsSync(c.bmp)) { console.error(`✗ ${c.label} 位图转换失败`); process.exit(1); }
}

let failed = 0;
for (const c of cases) {
  if (!c.bmp) continue;
  if (update || !fs.existsSync(c.baselinePath)) {
    fs.copyFileSync(c.png, c.baselinePath);
    console.log(`✓ 已写入视觉基线 ${c.label}：${c.baseline}（${(fs.statSync(c.baselinePath).size / 1024).toFixed(0)} KB）`);
    continue;
  }
  const baseBmp = path.join(tmp, `base-${path.basename(c.baseline)}.bmp`);
  const r3 = spawnSync('sips', ['-s', 'format', 'bmp', c.baselinePath, '--out', baseBmp], { stdio: 'ignore' });
  if (r3.status !== 0 || !fs.existsSync(baseBmp)) { console.error(`✗ ${c.label} 基线无法解码`); failed++; continue; }
  const now = fs.readFileSync(c.bmp);
  const base = fs.readFileSync(baseBmp);
  if (base.length !== now.length) {
    console.error(`✗ ${c.label} 尺寸变了：基线 ${base.length} 字节，当前 ${now.length} 字节。确认后跑 --update 重设。`);
    failed++; continue;
  }
  let diff = 0;
  for (let i = 0; i < base.length; i++) if (base[i] !== now[i]) diff++;
  const ratio = diff / base.length;
  if (ratio > THRESHOLD) {
    console.error(`✗ ${c.label} 视觉回归不通过：${(ratio * 100).toFixed(3)}% 字节不同（阈值 ${(THRESHOLD * 100).toFixed(2)}%）`);
    failed++; continue;
  }
  console.log(`✓ ${c.label} 视觉回归通过：差异 ${(ratio * 100).toFixed(4)}%`);
}
if (failed) {
  console.error('  若确认是有意改动，跑 node J_governance/J06_scripts/脚本/检查视觉回归.mjs --update 重设基线');
  process.exit(1);
}
