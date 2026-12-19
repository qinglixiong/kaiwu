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
const page = path.join(repoRoot, 'preview/设计系统预览.html');
const baseline = path.join(repoRoot, 'preview/baseline.png');
const update = process.argv.includes('--update');
const THRESHOLD = 0.002; // 允许 0.2% 的字节差异（抗锯齿噪声）

if (!fs.existsSync(page)) { console.log('未找到预览页，跳过视觉回归。'); process.exit(0); }
if (os.platform() !== 'darwin') { console.log('非 macOS 环境，跳过视觉回归（需要 qlmanage）。'); process.exit(0); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vrt-'));
const r1 = spawnSync('qlmanage', ['-t', '-s', '1200', '-o', tmp, page], { stdio: 'ignore' });
const png = path.join(tmp, path.basename(page) + '.png');
if (r1.status !== 0 || !fs.existsSync(png)) { console.error('✗ 渲染失败，无法做视觉回归'); process.exit(1); }

const bmp = path.join(tmp, 'render.bmp');
const r2 = spawnSync('sips', ['-s', 'format', 'bmp', png, '--out', bmp], { stdio: 'ignore' });
if (r2.status !== 0 || !fs.existsSync(bmp)) { console.error('✗ 位图转换失败'); process.exit(1); }

if (update || !fs.existsSync(baseline)) {
  fs.copyFileSync(png, baseline);
  console.log(`✓ 已写入视觉基线：${path.relative(repoRoot, baseline)}（${(fs.statSync(baseline).size / 1024).toFixed(0)} KB）`);
  process.exit(0);
}

// 基线存 PNG（体积小），比对时统一转成 BMP 逐字节算
const baseBmp = path.join(tmp, 'baseline.bmp');
const r3 = spawnSync('sips', ['-s', 'format', 'bmp', baseline, '--out', baseBmp], { stdio: 'ignore' });
if (r3.status !== 0 || !fs.existsSync(baseBmp)) { console.error('✗ 基线图无法解码'); process.exit(1); }
const now = fs.readFileSync(bmp);
const base = fs.readFileSync(baseBmp);
if (base.length !== now.length) {
  console.error(`✗ 尺寸变了：基线 ${base.length} 字节，当前 ${now.length} 字节。确认后跑 --update 重设。`);
  process.exit(1);
}
let diff = 0;
for (let i = 0; i < base.length; i++) if (base[i] !== now[i]) diff++;
const ratio = diff / base.length;
if (ratio > THRESHOLD) {
  console.error(`✗ 视觉回归不通过：${(ratio * 100).toFixed(3)}% 字节不同（阈值 ${(THRESHOLD * 100).toFixed(2)}%）`);
  console.error('  若确认是有意改动，跑 node J_governance/J06_scripts/脚本/检查视觉回归.mjs --update 重设基线');
  process.exit(1);
}
console.log(`✓ 视觉回归通过：差异 ${(ratio * 100).toFixed(4)}%（阈值 ${(THRESHOLD * 100).toFixed(2)}%）`);
