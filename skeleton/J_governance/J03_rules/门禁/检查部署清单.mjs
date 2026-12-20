#!/usr/bin/env node
// R-GOV-08 部署编排：base 只放公有参数，targets/<形态>/清单.yaml 只放差异；
// 启用的形态必须真能发；密钥位只登记去向、永不写值。
// 结构口径见 J02_docs/层内结构/I05_部署编排层层内结构标准.md。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..'); // skeleton/
const repo = path.resolve(root, '..');
const dir = path.join(root, 'I_delivery/I05_deploy');
const baseFile = path.join(dir, '部署清单.yaml');
const errs = [];
const warns = [];

const parse = (text) => {
  const kv = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^([a-z_]+):\s*(.+)$/);
    if (m) kv[m[1]] = m[2].trim();
  }
  return kv;
};

if (!fs.existsSync(baseFile)) {
  console.error('✗ 部署编排 未通过：缺 base I_delivery/I05_deploy/部署清单.yaml');
  process.exit(1);
}
const base = fs.readFileSync(baseFile, 'utf8');
const kv = parse(base);

const BASE_KEYS = ['site', 'outdir', 'build', 'quality_gate', 'channel', 'workflow', 'workflow_template', 'forms'];
const OVERLAY_KEYS = ['enabled', 'hosting', 'url', 'access', 'strategy', 'rollback', 'runtime', 'notes'];
const MUST_FOR_ENABLED = ['hosting', 'url', 'access', 'strategy', 'rollback'];

for (const k of BASE_KEYS) if (!kv[k]) errs.push(`base 缺必填键：${k}`);
for (const k of OVERLAY_KEYS) if (kv[k]) errs.push(`base 不该写 ${k}：它是各形态的差异，只能写在 targets/<形态>/清单.yaml`);

if (kv.outdir && !fs.existsSync(path.join(repo, kv.outdir))) errs.push(`outdir 不存在：${kv.outdir}`);
for (const k of ['workflow', 'workflow_template']) {
  if (kv[k] && !fs.existsSync(path.join(repo, kv[k]))) errs.push(`${k} 指向的文件不存在：${kv[k]}`);
}

/* 形态清单：forms 是"规划过哪些形态"，targets/ 下只放真接了的 */
const forms = (kv.forms || '').replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean);
if (!forms.length) errs.push('base.forms 为空：至少要写规划过的形态名');

const tDir = path.join(dir, 'targets');
const present = fs.existsSync(tDir) ? fs.readdirSync(tDir).filter((n) => fs.statSync(path.join(tDir, n)).isDirectory()) : [];
for (const name of present) if (!forms.includes(name)) errs.push(`targets/${name} 已存在但没写进 base.forms：建了就得登记，否则没人知道它在发`);

const joined = [];
for (const form of forms) {
  const f = path.join(tDir, form, '清单.yaml');
  if (!fs.existsSync(f)) continue; // 未接：只在 forms 留名，不建空目录
  const text = fs.readFileSync(f, 'utf8');
  const o = parse(text);
  joined.push(form);
  for (const k of Object.keys(o)) {
    if (!OVERLAY_KEYS.includes(k)) errs.push(`${form}：overlay 出现未登记键 ${k}（白名单：${OVERLAY_KEYS.join(' / ')}）`);
  }
  const enabled = o.enabled === 'true' ? true : o.enabled === 'false' ? false : null;
  if (enabled === null) warns.push(`${form}：缺 enabled，按"未启用"处理（不默认启用，避免以为没发其实发了）`);
  if (enabled) {
    for (const k of MUST_FOR_ENABLED) if (!o[k]) errs.push(`${form}：已启用但缺 ${k}`);
    if (o.url && !/^https?:\/\//.test(o.url)) errs.push(`${form}：url 不是 http(s) 地址：${o.url}`);
    if (o.access && !/401|密码/.test(o.access)) errs.push(`${form}：access 未写明访问控制方式（站点密码 / 401）`);
  }
}

/* 密钥位：必须登记，且不得出现值 */
if (!/^secrets:/m.test(base)) errs.push('base 缺 secrets 段：密钥位清单是唯一事实源，不能散落在文档里');
const secBlock = base.split(/^secrets:/m)[1] || '';
const items = [...secBlock.matchAll(/^ {2}- name:\s*(\S+)/gm)].map((m) => m[1]);
if (!items.length) errs.push('secrets 段为空：至少登记一条');
for (const name of items) {
  const seg = secBlock.split(`- name: ${name}`)[1]?.split(/\n {2}- name:/)[0] || '';
  for (const k of ['where:', 'purpose:']) if (!seg.includes(k)) errs.push(`${name} 缺 ${k.replace(':', '')}`);
  if (/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.test(seg)) errs.push(`${name} 登记了疑似真实值（UUID），密钥值只能在本机与平台`);
  if (/\b(LTAI|AKIA)[0-9A-Za-z]{10,}/.test(seg)) errs.push(`${name} 登记了疑似云 AccessKey`);
}

for (const w of warns) console.error('! ' + w);
if (errs.length) {
  console.error(`✗ 部署编排 未通过（${errs.length} 项）：`);
  for (const e of errs) console.error(' - ' + e);
  process.exit(1);
}
const pending = forms.filter((f) => !joined.includes(f));
const on = joined.filter((f) => {
  const t = fs.readFileSync(path.join(tDir, f, '清单.yaml'), 'utf8');
  return /^enabled:\s*true\s*$/m.test(t);
});
const off = joined.filter((f) => !on.includes(f));
console.log(`部署编排：base ${BASE_KEYS.length} 键齐全；启用 ${on.join('、') || '无'}；已接停用 ${off.join('、') || '无'}；规划未接 ${pending.join('、') || '无'}；密钥位 ${items.length} 条只登记去向`);
