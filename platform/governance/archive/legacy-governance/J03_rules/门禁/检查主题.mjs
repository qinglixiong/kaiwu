#!/usr/bin/env node
/**
 * 检查主题包（A10 层内）
 * 用法：node 检查主题.mjs [--strict]
 *
 * 规则（R-DS-21/22 + 规范 §3）：
 *   - resolver.json：只设一个 modifier `theme-mode`；contexts 为 `<theme>-<mode>` 组合键；
 *     resolutionOrder 只含该 modifier；不得 theme/mode 双 modifier 同时覆盖同批令牌
 *   - theme.json 只允许小清单字段（$schema/name/description/modes/files/extends），
 *     禁止 overrides/overridesDark 或任何角色值；文件体积超限即红
 *   - 分片只填可主题化组（color/text/radius/elevation/space/size）；解析后 6 个 context
 *     角色集合严格同构（resolver 校验）；叶子只允许引用 primitives / 本主题 palette
 *   - 每个 context 按 contrast.json 全部配对过 WCAG AA（正文 4.5:1、焦点环 3:1），含 shell 侧栏配对
 *   - themes.css 与契约同步（build-themes --check）
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  THEMES_DIR,
  listThemes,
  loadThemePackage,
  resolveContext,
  SHARD_CATEGORIES,
} from '../../../delivery/I01_build/generators/tokens/resolver.mjs';
import { parseColor, composite, contrastRatio } from '../../../delivery/I01_build/generators/tokens/contrast.mjs';

const strict = process.argv.includes('--strict');
/* CP1 迁移期：B 包尚未删除 _shell-legacy.json 前，以 --migration 放行并告警；默认不传参必须报错 */
const migration = process.argv.includes('--migration');
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const A10 = path.join(rootDir, 'design-system/A10_design_system');
const errors = [];
const warnings = [];
const rows = [];

/* §3.1 体量预算（实测锁定值；raw 用 fs.statSync().size，gzip 用 zlib.gzipSync 字节数） */
const BUDGET = {
  themeJson: 4096,        // 4 KB，仅 manifest 字段
  paletteBytes: 8192,     // 8 KB
  paletteItems: 64,       // 色项上限
  shardBytes: 16384,      // 单 light|dark/<category>.json 16 KB
  resolverBytes: 16384,   // resolver.json 16 KB
  chunkBytes: 32768,      // 单 chunk 32 KB raw
  chunkGzip: 8192,        // 单 chunk 8 KB gzip
  themesCssBytes: 131072, // 聚合 themes.css 128 KB
  manifestBytes: 65536,   // manifest.json 64 KB，禁运行时加载
};
const ALLOWED_MANIFEST_KEYS = new Set(['$schema', 'name', 'description', 'modes', 'files', 'extends']);
const VENDOR_WORDS = ['qoder', 'vscode', 'cursor', 'github', 'ant', 'aliyun', 'vercel', 'linear', 'notion', 'figma'];

const rawSize = (f) => (fs.existsSync(f) ? fs.statSync(f).size : 0);
const gzipSize = (f) => (fs.existsSync(f) ? zlib.gzipSync(fs.readFileSync(f)).length : 0);
const budgetMsg = (label, raw, maxRaw, maxGzip = 0) =>
  maxGzip ? `${label} 实测 ${raw}B / gzip ${gzipSize(path.join(A10, label))}B，超上限 raw ${maxRaw}B / gzip ${maxGzip}B` : `${label} 实测 ${raw}B，超上限 ${maxRaw}B`;

/* ---------- resolver.json 结构校验 ---------- */
const resolverFile = path.join(THEMES_DIR, 'resolver.json');
if (!fs.existsSync(resolverFile)) {
  errors.push('缺少 themes/resolver.json');
} else {
  const resolver = JSON.parse(fs.readFileSync(resolverFile, 'utf8'));
  if (!Array.isArray(resolver.modifiers) || resolver.modifiers.length !== 1) {
    errors.push('resolver.json 必须只设一个 modifier（theme-mode）');
  } else {
    const mod = resolver.modifiers[0];
    if (mod.name !== 'theme-mode') errors.push(`resolver.json modifier 名须为 theme-mode（命中 ${mod.name}）`);
    const contexts = mod.contexts || {};
    const expected = listThemes().flatMap((t) => [`${t}-light`, `${t}-dark`]);
    const got = Object.keys(contexts).sort();
    const want = [...expected].sort();
    if (got.join(',') !== want.join(',')) errors.push(`resolver contexts 须为 ${want.join(' / ')}（实际 ${got.join(' / ')}）`);
    for (const [ctx, sets] of Object.entries(contexts)) {
      const theme = listThemes().find((t) => ctx.startsWith(`${t}-`));
      const mode = theme ? ctx.slice(theme.length + 1) : '';
      if (!Array.isArray(sets) || sets[0] !== 'semantic') errors.push(`${ctx}: sets 须以 semantic 开头`);
      if (!theme) errors.push(`${ctx}: 无法对应主题 id`);
      if (theme && !sets.includes(`${theme}-palette`)) errors.push(`${ctx}: 缺 ${theme}-palette 集合`);
      if (theme && !sets.includes(`${theme}-${mode}`)) errors.push(`${ctx}: 缺 ${theme}-${mode} 分片集合`);
    }
  }
  const order = resolver.resolutionOrder || [];
  if (order.join(',') !== 'theme-mode') errors.push(`resolutionOrder 只含 theme-mode（实际 ${order.join(',')}）`);
  if (rawSize(resolverFile) > BUDGET.resolverBytes) errors.push(budgetMsg('themes/resolver.json', rawSize(resolverFile), BUDGET.resolverBytes));
}

/* ---------- 对比度配对 ---------- */
const spec = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/contrast.json'), 'utf8'));
const cssVar = (role) => '--' + role.replaceAll('.', '-');

function checkContrast(theme, mode, roles) {
  const byVar = new Map([...roles.keys()].map((role) => [cssVar(role), role]));
  for (const pair of spec.pairs) {
    const fgRole = byVar.get(pair.fg);
    const bgRole = byVar.get(pair.bg);
    if (!fgRole || !bgRole) {
      errors.push(`${theme}·${mode}: 对比度配对缺角色（${pair.fg} / ${pair.bg}）`);
      continue;
    }
    const fg = parseColor(roles.get(fgRole).resolved);
    let bg = parseColor(roles.get(bgRole).resolved);
    if (!fg || !bg) {
      errors.push(`${theme}·${mode}: 配对颜色无法解析（${pair.name}）`);
      continue;
    }
    // 透明悬停底合成到侧栏底色上（同 chrome 层级）
    if (bgRole.endsWith('.sidebar-hover')) {
      const underlay = parseColor(roles.get('color.shell.sidebar-bg').resolved);
      if (underlay) bg = composite(underlay, bg);
    }
    const r = contrastRatio(fg, bg);
    rows.push(`${theme}·${mode}: ${pair.name} ${r.toFixed(2)}:1`);
    if (r + 1e-9 < pair.min) errors.push(`${theme}·${mode}: ${pair.name} 对比度 ${r.toFixed(2)} 低于 ${pair.min}`);
  }
}

/* ---------- 逐主题校验 ---------- */
const themes = listThemes();
if (!themes.length) errors.push('没有任何主题包（themes/*/theme.json）');

for (const name of themes) {
  const themeDir = path.join(THEMES_DIR, name);
  const raw = fs.readFileSync(path.join(themeDir, 'theme.json'), 'utf8');
  const doc = JSON.parse(raw);

  if (Buffer.byteLength(raw) > BUDGET.themeJson) {
    errors.push(`${name}: theme.json 体积 ${Buffer.byteLength(raw)}B 超过上限 ${BUDGET.themeJson}B（角色值须放分片）`);
  }
  for (const key of Object.keys(doc)) {
    if (!ALLOWED_MANIFEST_KEYS.has(key)) errors.push(`${name}: theme.json 非法字段 ${key}（小清单只允许 $schema/name/description/modes/files/extends）`);
  }
  for (const banned of ['overrides', 'overridesDark', 'palette', '$value']) {
    if (doc[banned] !== undefined) errors.push(`${name}: theme.json 禁止内联 ${banned}（角色值放 light/dark 分片）`);
  }
  if (doc.name !== name) errors.push(`${name}: name 与目录不一致（${doc.name}）`);
  if (!/^[a-z][a-z0-9-]{1,23}$/.test(name)) errors.push(`${name}: 主题 id 须为 2-24 位小写字母/数字/连字符`);
  const hit = VENDOR_WORDS.find((w) => name.includes(w));
  if (hit) errors.push(`${name}: 主题 id 不得使用外部产品名/厂商名（命中 ${hit}）`);

  const files = doc.files || {};
  const paletteFile = path.join(themeDir, files.palette || 'palette.json');
  if (!fs.existsSync(paletteFile)) {
    errors.push(`${name}: palette 文件不存在（${files.palette}）`);
  } else {
    const paletteDoc = JSON.parse(fs.readFileSync(paletteFile, 'utf8'));
    const paletteItems = Object.keys(paletteDoc).filter((k) => !k.startsWith('$')).length;
    if (paletteItems > BUDGET.paletteItems) errors.push(`${name}: palette.json 色项 ${paletteItems} 个，超上限 ${BUDGET.paletteItems} 个（合并相近色阶）`);
    if (rawSize(paletteFile) > BUDGET.paletteBytes) errors.push(budgetMsg(`${name}/palette.json`, rawSize(paletteFile), BUDGET.paletteBytes));
  }
  for (const mode of ['light', 'dark']) {
    for (const shard of files[mode] || []) {
      if (!SHARD_CATEGORIES.includes(shard.replace('.json', ''))) errors.push(`${name}·${mode}: 未知分片类别 ${shard}`);
      const shardFile = path.join(themeDir, mode, shard);
      if (!fs.existsSync(shardFile)) errors.push(`${name}·${mode}: 分片文件不存在 ${shard}`);
      else if (rawSize(shardFile) > BUDGET.shardBytes) errors.push(budgetMsg(`${name}/${mode}/${shard}`, rawSize(shardFile), BUDGET.shardBytes));
    }
  }

  let pkg;
  try {
    pkg = loadThemePackage(name);
  } catch (e) {
    errors.push(`${name}: ${e.message}`);
    continue;
  }

  // 分片叶子不得裸值
  for (const mode of ['light', 'dark']) {
    for (const [role, rawValue] of pkg.shards[mode]) {
      const walk = (v, p) => {
        if (typeof v === 'string') {
          if (!/^\{[^}]+\}$/.test(v.trim())) errors.push(`${name}·${mode}: ${p} 分片禁止裸字面量 ${v}`);
        } else if (v && typeof v === 'object' && !Array.isArray(v)) {
          for (const [k, child] of Object.entries(v)) walk(child, `${p}.${k}`);
        }
      };
      walk(rawValue, role);
    }
  }

  for (const mode of ['light', 'dark']) {
    try {
      const ctx = resolveContext(name, mode);
      checkContrast(name, mode, ctx.roles);
    } catch (e) {
      errors.push(`${name}·${mode}: ${e.message}`);
    }
  }

  /* 主题视觉基线锁定：改色板/字体/边框/圆角须治理评审并同批更新 baseline.json */
  const baselineFile = path.join(themeDir, 'baseline.json');
  if (fs.existsSync(baselineFile)) {
    const baselineRaw = fs.readFileSync(baselineFile, 'utf8');
    if (Buffer.byteLength(baselineRaw) > 32768) errors.push(`${name}: baseline.json 超过 32KB 预算`);
    const baseline = JSON.parse(baselineRaw);
    if (baseline.theme !== name) errors.push(`${name}: baseline.theme 与目录不一致（${baseline.theme}）`);
    for (const [key, want] of Object.entries(baseline.palette || {})) {
      const got = JSON.parse(fs.readFileSync(paletteFile, 'utf8'))[key];
      if (got !== want) errors.push(`${name}: 主题视觉基线漂移 palette.${key}（期望 ${want}，实际 ${got ?? '缺失'}）`);
    }
    for (const mode of ['light', 'dark']) {
      const ctx = resolveContext(name, mode);
      for (const [role, want] of Object.entries(baseline.roles?.[mode] || {})) {
        const entry = ctx.roles.get(role);
        const got = entry?.resolved;
        if (JSON.stringify(got) !== JSON.stringify(want)) {
          errors.push(`${name}·${mode}: 主题视觉基线漂移 ${role}（期望 ${JSON.stringify(want)}，实际 ${JSON.stringify(got)}）`);
        }
      }
    }
  }
}

/* ---------- 生成物同步与体量预算 ---------- */
const build = spawnSync(process.execPath, [path.join(rootDir, 'delivery/I01_build/generators/themes/build.mjs'), '--check'], { encoding: 'utf8' });
if (build.status !== 0) errors.push('themes.css / 小 chunk 与主题分片不一致（跑 build-themes.mjs）');

const genDir = path.join(A10, 'tokens/generated');
const chunkDir = path.join(genDir, 'themes');
if (fs.existsSync(chunkDir)) {
  for (const f of fs.readdirSync(chunkDir)) {
    const cf = path.join(chunkDir, f);
    if (rawSize(cf) > BUDGET.chunkBytes) errors.push(budgetMsg(`themes/${f}`, rawSize(cf), BUDGET.chunkBytes));
    if (gzipSize(cf) > BUDGET.chunkGzip) errors.push(budgetMsg(`themes/${f}`, rawSize(cf), BUDGET.chunkBytes, BUDGET.chunkGzip));
  }
}
const themesCss = path.join(genDir, 'themes.css');
if (fs.existsSync(themesCss) && rawSize(themesCss) > BUDGET.themesCssBytes) {
  errors.push(budgetMsg('themes.css', rawSize(themesCss), BUDGET.themesCssBytes));
}
const manifest = path.join(genDir, 'manifest.json');
if (fs.existsSync(manifest) && rawSize(manifest) > BUDGET.manifestBytes) {
  errors.push(budgetMsg('manifest.json', rawSize(manifest), BUDGET.manifestBytes));
}

/* ---------- §3.2 旧结构退役检查 ---------- */
const tokensDir = path.join(A10, 'tokens');
for (const retired of ['semantic.json', 'semantic.dark.json']) {
  if (fs.existsSync(path.join(tokensDir, retired))) errors.push(`旧结构退役：tokens/${retired} 不得存在（单暗色路径 + 语义分片）`);
}
const legacyFile = path.join(tokensDir, 'semantic/_shell-legacy.json');
if (fs.existsSync(legacyFile)) {
  if (migration) warnings.push('_shell-legacy.json 迁移期暂存（--migration 放行），B 包合并同批删除');
  else errors.push('旧结构退役：tokens/semantic/_shell-legacy.json 必须不存在（B 包删除后转最终绿；迁移期可显式 --migration 放行）');
}
const tokensCss = path.join(genDir, 'tokens.css');
if (fs.existsSync(tokensCss) && /:where\(\[data-theme="dark"\]\)|data-theme="dark"/.test(fs.readFileSync(tokensCss, 'utf8'))) {
  errors.push('单暗色路径：tokens.css 不得含 [data-theme="dark"] 暗色块（暗色只走主题 chunk）');
}

console.log(`主题检查：${themes.length} 个主题包（${themes.join(' / ')}）`);
rows.forEach((r) => console.log(`- ${r}`));
warnings.forEach((w) => console.log(`- 告警：${w}`));
if (errors.length) {
  console.log(`\n不合规 ${errors.length} 项：`);
  errors.forEach((e) => console.log(`- ${e}`));
  process.exit(1);
} else {
  console.log('✓ 契约完整、小清单无角色值、分片只覆语义层、6 context 同构、对比度达标、体量预算内、生成物一致');
}
