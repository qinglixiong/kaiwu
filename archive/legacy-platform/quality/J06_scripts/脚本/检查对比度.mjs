#!/usr/bin/env node
/**
 * 对比度门禁：经共享 resolver 解析全部 context（<theme>-<light|dark>），
 * 按 tokens/contrast.json 全部配对计算前景/背景比值（WCAG 2.2 AA），含 shell 侧栏配对。
 * 任一 context 任一配对不达标即退出码 1。
 *
 * WCAG 2.2 新增 AA 对齐（来源：W3C WCAG 2.2 Recommendation，2024-12-12，
 * https://www.w3.org/TR/WCAG22/）：
 *   2.4.11 Focus Not Obscured (Minimum)、2.5.7 Dragging Movements、
 *   2.5.8 Target Size (Minimum)、3.3.8 Accessible Authentication (Minimum)。
 * 下方「静态可机检」命中即计入 fail；依赖真实浏览器布局/交互与例外条款的项
 * 统一输出 manual 清单（注明只能人工验），不伪称机器已覆盖。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAll } from '../../../delivery/I01_build/generators/tokens/resolver.mjs';
import { parseColor, composite, contrastRatio } from '../../../delivery/I01_build/generators/tokens/contrast.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const repoRoot = path.resolve(root, '..');
const A10 = path.join(root, 'design-system/A10_design_system');
const spec = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/contrast.json'), 'utf8'));

const cssVar = (role) => '--' + role.replaceAll('.', '-');

let fail = 0;
const rows = [];
const minByContext = new Map();

const contexts = resolveAll();
for (const ctx of contexts) {
  const byVar = new Map([...ctx.roles.keys()].map((role) => [cssVar(role), role]));
  let min = Infinity;
  for (const pair of spec.pairs) {
    const fgRole = byVar.get(pair.fg);
    const bgRole = byVar.get(pair.bg);
    if (!fgRole || !bgRole) {
      rows.push(`${ctx.theme}·${ctx.mode}｜${pair.name}：令牌缺失（${pair.fg} / ${pair.bg}）`);
      fail++;
      continue;
    }
    const fg = parseColor(ctx.roles.get(fgRole).resolved);
    let bg = parseColor(ctx.roles.get(bgRole).resolved);
    if (!fg || !bg) {
      rows.push(`${ctx.theme}·${ctx.mode}｜${pair.name}：颜色无法解析`);
      fail++;
      continue;
    }
    if (bgRole.endsWith('.sidebar-hover')) {
      const underlay = parseColor(ctx.roles.get('color.shell.sidebar-bg').resolved);
      if (underlay) bg = composite(underlay, bg);
    }
    const r = contrastRatio(fg, bg);
    if (r < min) min = r;
    if (r + 1e-9 < pair.min) {
      rows.push(`${ctx.theme}·${ctx.mode}｜${pair.name}：${r.toFixed(2)} < ${pair.min}`);
      fail++;
    }
  }
  minByContext.set(`${ctx.theme}-${ctx.mode}`, min);
}

/* ── WCAG 2.2 新增 AA 静态可机检（来源：W3C WCAG 2.2 REC 2024-12-12） ── */
const SKIP_DIRS = new Set(['.local', '.git', 'node_modules', 'out', 'output', 'dist', 'tests']);
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue;
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(abs, out);
    else if (ent.isFile() && /\.(css|mjs|html)$/.test(ent.name) && !ent.name.endsWith('.test.mjs')) out.push(abs);
  }
  return out;
}
const files = walk(repoRoot).sort();
const relOf = (f) => path.relative(repoRoot, f).split(path.sep).join('/');

function cssRules(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  let i = 0;
  while (i < clean.length) {
    const start = clean.indexOf('{', i);
    if (start < 0) break;
    const end = clean.indexOf('}', start);
    if (end < 0) break;
    rules.push({ selector: clean.slice(i, start).trim(), body: clean.slice(start + 1, end) });
    i = end + 1;
  }
  return rules;
}
const interactiveTail = /(^|[\s,>+~])(button|a|input|select|textarea|summary|\[role\s*=\s*"(button|link|tab|checkbox|radio|switch|menuitem|combobox)"\]|[^\s,>+~]*(?:-btn|-button|-close|-toggle|-tab|btn)\b)/i;
const smallPx = /\b(min-)?(width|height)\s*:\s*(\d+(?:\.\d+)?)px\b/gi;
const manualTargets = [];
let wcagFiles = 0;

for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  if (file.endsWith('.css')) {
    wcagFiles++;
    for (const { selector, body } of cssRules(text)) {
      // 2.4.11：:focus/:focus-visible 取消 outline 必须有替代可见焦点指示
      if (/focus/i.test(selector) && /\boutline\s*:\s*(none|0)\b/i.test(body)
        && !/(box-shadow|border|outline-offset|background|text-decoration|filter|ring)/i.test(body)) {
        rows.push(`[2.4.11] ${relOf(file)}｜${selector.replace(/\s+/g, ' ')}：取消 outline 且无替代焦点指示`);
        fail++;
      }
      // 2.5.8：交互控件自身显式固定尺寸 <24px（图标/伪元素/后代不误判；checkbox/radio 走人工例外核验）
      if (!/::|:before|:after/i.test(selector)) {
        const last = selector.split(/[\s,>+~]/).pop().trim();
        if (interactiveTail.test(last)) {
          const small = [...body.matchAll(smallPx)].filter((m) => Number(m[3]) < 24);
          if (small.length) {
            const compensated = [...body.matchAll(/\bmin-(width|height)\s*:\s*(\d+(?:\.\d+)?)px\b/gi)].some((m) => Number(m[2]) >= 24);
            if (!compensated) {
              if (/^input\[type\s*=\s*["']?(checkbox|radio)/i.test(last)) {
                manualTargets.push(`${relOf(file)}｜${selector.replace(/\s+/g, ' ')}（${small.map((m) => m[0]).join(', ')}）`);
              } else {
                rows.push(`[2.5.8] ${relOf(file)}｜${selector.replace(/\s+/g, ' ')}：目标尺寸 ${small.map((m) => m[0]).join(', ')} < 24px`);
                fail++;
              }
            }
          }
        }
      }
    }
  } else {
    // 2.5.7：存在拖拽实现却无单指替代声明即判红
    if (/\bdraggable\s*=\s*["']?true|\bdraggable\s*:\s*true|data-drag(?:gable)?\b/i.test(text)
      && !/(data-single-pointer|single-pointer|单指替代|点击替代|click-to-)/i.test(text)) {
      rows.push(`[2.5.7] ${relOf(file)}：存在拖拽交互但缺单指替代声明`);
      fail++;
    }
    // 3.3.8：登录/认证表单禁用粘贴或强制 autocomplete=off 即判红
    if (/<input[^>]*\btype\s*=\s*["']password["'][^>]*>/i.test(text) || /captcha/i.test(text)) {
      if (/\bonpaste\s*=\s*["']return\s+false/i.test(text)
        || /<input[^>]*\btype\s*=\s*["']password["'][^>]*\bautocomplete\s*=\s*["']off["']/i.test(text)) {
        rows.push(`[3.3.8] ${relOf(file)}：密码输入禁用粘贴或关闭密码管理器自动填充`);
        fail++;
      }
    }
  }
}
// 2.4.11 辅助机检：各壳 look.css 必须声明 :focus-visible
const shellsDir = path.join(A10, 'shells');
if (fs.existsSync(shellsDir)) {
  for (const name of fs.readdirSync(shellsDir)) {
    const look = path.join(shellsDir, name, 'look.css');
    if (fs.existsSync(look) && !fs.readFileSync(look, 'utf8').includes(':focus-visible')) {
      rows.push(`[2.4.11] ${relOf(look)}：缺 :focus-visible 焦点可见样式`);
      fail++;
    }
  }
}

const total = contexts.length * spec.pairs.length;
if (fail) {
  console.log(`✗ 对比度／WCAG 2.2 不达标 ${fail} 处 / 对比度 ${total} 项`);
  for (const r of rows) console.log('  - ' + r);
} else {
  const mins = [...minByContext.entries()].map(([k, v]) => `${k} ${v.toFixed(2)}:1`);
  console.log(`✓ 对比度全部达标：${total} 项（${contexts.length} 个 context × ${spec.pairs.length} 配对）`);
  console.log(`  各 context 最低比值：${mins.join('、')}`);
  console.log(`✓ WCAG 2.2 新增 AA 静态可机检通过：扫描 ${wcagFiles} 份 CSS + ${files.length - wcagFiles} 份脚本/HTML，0 违规`);
}
console.log('[manual] WCAG 2.2 新增 AA（只能人工/真实浏览器验，机器不判定）：');
console.log('  - 2.4.11 Focus Not Obscured (Minimum)：sticky/fixed 顶栏、侧栏与弹层是否遮挡当前焦点元素（需焦点遍历）；');
console.log('  - 2.5.7 Dragging Movements：拖拽控件的单指点击/键盘替代是否完成同等操作（静态扫描无 draggable 不等于交互无拖拽）；');
console.log(`  - 2.5.8 Target Size (Minimum)：24×24 CSS px 的 Spacing/Equivalent/Inline/User agent control 例外与 label 命中区；本次静态提示 ${manualTargets.length} 处需人工核验`);
for (const t of manualTargets) console.log('      · ' + t);
console.log('  - 3.3.8 Accessible Authentication (Minimum)：SVG 验证码/认知测试是否命中例外或提供无认知测试路径、密码管理器与粘贴是否可用（如 projects/cooladmin 登录验证码）。');
if (fail) process.exit(1);
