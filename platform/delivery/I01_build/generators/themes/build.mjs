#!/usr/bin/env node
/**
 * 主题包 CSS 生成器：经共享 resolver 解析全部 context（<theme>-<light|dark>），
 * 输出 tokens/generated/themes/<id>-<mode>.css 小 chunk + 聚合 themes.css。
 *
 * 用法：
 *   node delivery/I01_build/generators/themes/build.mjs            生成
 *   node delivery/I01_build/generators/themes/build.mjs --check    只比对，不一致退出 1
 *
 * 选择器约定：亮色 `[data-brand="<id>"]`；暗色 `[data-brand="<id>"][data-theme="dark"]`。
 * 主题分片只允许可主题化组；解析后角色集合严格同构（resolver 校验）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAll, THEMES_DIR, A10 } from '../tokens/resolver.mjs';

const checkOnly = process.argv.includes('--check');
const OUT_DIR = path.join(A10, 'tokens/generated/themes');
const AGGREGATE = path.join(A10, 'tokens/generated/themes.css');

const cssName = (role) => '--' + role.replaceAll('.', '-');

function cssValue(type, resolved) {
  if (type === 'typography') {
    return `${resolved.fontWeight} ${resolved.fontSize}/${resolved.lineHeight} ${resolved.fontFamily}`;
  }
  if (Array.isArray(resolved)) return `cubic-bezier(${resolved.join(',')})`;
  if (resolved && typeof resolved === 'object') {
    if (type === 'duration') return `${resolved.value}${resolved.unit}`;
    if (type === 'shadow') return `${resolved.offsetX} ${resolved.offsetY} ${resolved.blur} ${resolved.spread} ${resolved.color}`;
  }
  return String(resolved);
}

const contexts = resolveAll();

const chunks = contexts.map((ctx) => {
  const manifest = JSON.parse(fs.readFileSync(path.join(THEMES_DIR, ctx.theme, 'theme.json'), 'utf8'));
  const selector = ctx.mode === 'dark'
    ? `[data-brand="${ctx.theme}"][data-theme="dark"]`
    : `[data-brand="${ctx.theme}"]`;
  const lines = [...ctx.roles.entries()].map(([role, entry]) => `  ${cssName(role)}: ${cssValue(entry.type, entry.resolved)};`);
  const body = `${selector} {\n${lines.join('\n')}\n}`;
  const chunk = `/* 主题包：${ctx.theme} · ${ctx.mode} —— ${manifest.description || ''} */\n${body}\n`;
  return { theme: ctx.theme, mode: ctx.mode, file: `themes/${ctx.theme}-${ctx.mode}.css`, chunk };
});

const aggregate = `/* 自动生成：node delivery/I01_build/generators/themes/build.mjs，请勿手改 */\n${chunks.map((c) => c.chunk).join('\n')}`;

const report = contexts.map((c) => `${c.theme}-${c.mode}（${c.roles.size} 角色）`);

let drift = 0;
fs.mkdirSync(OUT_DIR, { recursive: true });
for (const c of chunks) {
  const file = path.join(OUT_DIR, `${c.theme}-${c.mode}.css`);
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (checkOnly) {
    if (before !== c.chunk) { console.error(`✗ ${c.file} 与主题分片不一致，请重跑 build-themes.mjs`); drift++; }
  } else {
    fs.writeFileSync(file, c.chunk);
  }
}
const aggBefore = fs.existsSync(AGGREGATE) ? fs.readFileSync(AGGREGATE, 'utf8') : '';
if (checkOnly) {
  if (aggBefore !== aggregate) { console.error('✗ themes.css 与主题契约不一致，请重跑 build-themes.mjs'); drift++; }
} else {
  fs.writeFileSync(AGGREGATE, aggregate);
}

if (checkOnly) {
  if (drift) process.exit(1);
  console.log(`✓ 主题包一致：${report.join(' / ')}`);
} else {
  console.log(`✓ 已生成 themes.css + ${chunks.length} 个小 chunk：${report.join(' / ')}`);
}
