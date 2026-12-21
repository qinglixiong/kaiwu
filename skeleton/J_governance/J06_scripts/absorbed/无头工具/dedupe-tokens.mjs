#!/usr/bin/env node
/**
 * 令牌去重：同一作用域内同名令牌只保留最后一次定义。
 * 同选择器、同文件内后定义者必然覆盖前者，删除前者不改变渲染结果。
 * 用法：node foundation/tools/dedupe-tokens.mjs [--apply]
 */
import fs from 'node:fs';
import path from 'node:path';

const APPLY = process.argv.includes('--apply');
const ROOT = process.cwd();
const dirs = ['foundation/kernel/design', 'foundation/frontends', 'projects'];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'build', 'output'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (p.endsWith('.css')) out.push(p);
  }
  return out;
}

const files = dirs.flatMap((d) => walk(path.join(ROOT, d)));
let removedTotal = 0;
const report = [];

for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const stack = [];
  let buffer = '';
  const decls = []; // { name, scope, line }
  let lineNo = 0;
  for (const line of lines) {
    lineNo += 1;
    const noComment = line.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const ch of noComment) {
      if (ch === '{') {
        stack.push(buffer.trim().replace(/\s+/g, ' '));
        buffer = '';
      } else if (ch === '}') {
        stack.pop();
        buffer = '';
      } else if (ch === ';') {
        const decl = buffer.trim();
        const m = decl.match(/^(--hs-[a-z0-9-]+)\s*:/);
        if (m && stack.length) decls.push({ name: m[1], scope: stack.join(' > '), line: lineNo });
        buffer = '';
      } else {
        buffer += ch;
      }
    }
    buffer = '';
  }
  const keep = new Map();
  const drop = new Set();
  for (const d of decls) {
    const key = `${d.scope}::${d.name}`;
    if (keep.has(key)) drop.add(keep.get(key));
    keep.set(key, d.line);
  }
  if (!drop.size) continue;
  removedTotal += drop.size;
  report.push(`${path.relative(ROOT, file)}: 删除 ${drop.size} 处被后定义覆盖的重复声明`);
  if (APPLY) {
    const next = lines.filter((_, i) => !drop.has(i + 1));
    fs.writeFileSync(file, next.join('\n'));
  }
}

console.log(report.slice(0, 30).join('\n'));
if (report.length > 30) console.log(`… 共 ${report.length} 个文件`);
console.log(`\n${APPLY ? '已删除' : '将删除'} ${removedTotal} 处重复声明${APPLY ? '' : '（预演，加 --apply 落盘）'}`);
