#!/usr/bin/env node
/**
 * R-PORT-04 换挡 diff 归零门禁（G6→G2）。
 * 同一项目切换交付档时，modules/ 与 shared/ui/ 的内容摘要必须一致；
 * 只允许 deliveries/、适配器绑定与生成产物变化。
 * 用法：node 检查换挡diff.mjs [--self-test] [--project <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const FORBIDDEN = [
  [/from\s+['"]node:/, '业务/界面不得 import node:*'],
  [/require\(\s*['"]node:/, '业务/界面不得 require node:*'],
  [/process\.env/, '禁止读取 process.env'],
  [/NODE_ENV/, '禁止形态/环境分支'],
  [/deliveries\//, '业务/界面不得引用交付档目录'],
  [/\bdeliveryTier\b/, '业务/界面不得感知交付档位'],
  [/\btargetProfile\b/, '业务/界面不得感知目标画像'],
];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(abs, out);
    else if (ent.isFile()) out.push(abs);
  }
  return out;
}

export function hashTree(dir) {
  const h = crypto.createHash('sha256');
  for (const abs of walk(dir).sort()) {
    const rel = path.relative(dir, abs).split(path.sep).join('/');
    h.update(rel + '\0');
    h.update(fs.readFileSync(abs));
    h.update('\0');
  }
  return h.digest('hex');
}

export function checkProject(projectDir) {
  const errors = [];
  const delivDir = path.join(projectDir, 'deliveries');
  if (!fs.existsSync(delivDir)) return { errors, skipped: true, profiles: 0 };
  const profiles = fs.readdirSync(delivDir).filter((f) => /^g\d+\.json$/.test(f)).sort();
  if (!profiles.length) return { errors, skipped: true, profiles: 0 };
  const modulesDigest = hashTree(path.join(projectDir, 'modules'));
  const uiDigest = hashTree(path.join(projectDir, 'shared/ui'));
  const seenModules = new Set();
  const seenUi = new Set();
  for (const file of profiles) {
    const abs = path.join(delivDir, file);
    let profile;
    try {
      profile = JSON.parse(fs.readFileSync(abs, 'utf8'));
    } catch (err) {
      errors.push(`${file}: JSON 解析失败（${err.message}）`);
      continue;
    }
    if (profile.modulesDigest && profile.modulesDigest !== modulesDigest) {
      errors.push(`${file}: modulesDigest 与当前 modules/ 不一致（业务代码发生换挡改动）`);
    }
    if (profile.uiDigest && profile.uiDigest !== uiDigest) {
      errors.push(`${file}: uiDigest 与当前 shared/ui/ 不一致（界面发生换挡改动）`);
    }
    if (profile.modulesDigest) seenModules.add(profile.modulesDigest);
    if (profile.uiDigest) seenUi.add(profile.uiDigest);
  }
  if (seenModules.size > 1) errors.push(`换挡 diff 非零：modulesDigest 有 ${seenModules.size} 个版本`);
  if (seenUi.size > 1) errors.push(`换挡 diff 非零：uiDigest 有 ${seenUi.size} 个版本`);
  for (const sub of ['modules', 'shared/ui']) {
    for (const abs of walk(path.join(projectDir, sub))) {
      const rel = path.relative(projectDir, abs);
      const text = fs.readFileSync(abs, 'utf8');
      for (const [re, msg] of FORBIDDEN) {
        if (re.test(text)) errors.push(`${rel}: ${msg}`);
      }
      if (sub === 'modules' && /adapters\//.test(text) && /\bimport\b|\brequire\(/.test(text)) {
        errors.push(`${rel}: 业务不得 import 适配器实现`);
      }
    }
  }
  return { errors, skipped: false, profiles: profiles.length, modulesDigest, uiDigest };
}

function writeFixture(root, mutate) {
  const p = (rel) => path.join(root, rel);
  fs.mkdirSync(p('modules/business/shop/usecases'), { recursive: true });
  fs.mkdirSync(p('shared/ui'), { recursive: true });
  fs.mkdirSync(p('deliveries'), { recursive: true });
  fs.writeFileSync(p('modules/business/shop/usecases/list.mjs'), 'export async function run(input, ctx){ return ctx.ports.store.list(input); }\n');
  fs.writeFileSync(p('shared/ui/button.mjs'), 'export function renderButton(label){ return { tag: "button", children: label }; }\n');
  const md = hashTree(p('modules'));
  const ud = hashTree(p('shared/ui'));
  fs.writeFileSync(p('deliveries/g6.json'), JSON.stringify({ tier: 'G6', modulesDigest: md, uiDigest: ud }));
  fs.writeFileSync(p('deliveries/g2.json'), JSON.stringify({ tier: 'G2', modulesDigest: md, uiDigest: ud }));
  if (mutate) fs.appendFileSync(p('modules/business/shop/usecases/list.mjs'), '// business changed\n');
}

function selfTest() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 's71b-diff-'));
  try {
    writeFixture(root, false);
    const ok = checkProject(root);
    if (ok.errors.length) throw new Error('正例失败：' + ok.errors.join('；'));
    const bad = path.join(root, 'bad');
    writeFixture(bad, true);
    const r = checkProject(bad);
    if (!r.errors.some((e) => e.includes('modulesDigest 与当前 modules/ 不一致'))) throw new Error('负例未拦截业务改动');
    const leak = path.join(root, 'leak');
    writeFixture(leak, false);
    fs.appendFileSync(path.join(leak, 'modules/business/shop/usecases/list.mjs'), 'const t = process.env.TIER;\n');
    const r2 = checkProject(leak);
    if (!r2.errors.some((e) => e.includes('process.env'))) throw new Error('负例未拦截环境分支');
    console.log('✓ 换挡 diff 归零门禁自测通过：正例 1 + 负例 2');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) return selfTest();
  const idx = args.indexOf('--project');
  const targets = idx >= 0 ? [path.resolve(args[idx + 1])] : fs.readdirSync(path.join(repoRoot, 'projects')).map((id) => path.join(repoRoot, 'projects', id)).filter((d) => fs.existsSync(d));
  let checked = 0;
  let failed = 0;
  for (const dir of targets) {
    const r = checkProject(dir);
    if (r.skipped) continue;
    checked += 1;
    if (r.errors.length) {
      failed += 1;
      console.error(`✗ ${path.relative(repoRoot, dir)} 换挡 diff 未归零（${r.profiles} 档）：`);
      for (const e of r.errors) console.error('  - ' + e);
    }
  }
  if (failed) process.exit(1);
  console.log(`✓ 换挡 diff 归零门禁通过：${checked} 个项目有 deliveries，业务/界面 0 改动`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
