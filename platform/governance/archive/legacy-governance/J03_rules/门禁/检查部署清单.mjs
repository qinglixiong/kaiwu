#!/usr/bin/env node
// R-GOV-08 部署编排：base（公有） + kinds（形态模板） + targets/<形态>/<实例>（差异）。
// 一个形态可以有多个实例；启用就必须真能发；密钥位只登记去向、永不写值。
// 结构口径见 J02_docs/层内结构/I05_部署编排层层内结构标准.md。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..'); // platform/
const repo = path.resolve(root, '..');
const dir = path.join(root, 'delivery/I05_deploy');
const baseFile = path.join(dir, '部署清单.yaml');
const retiredFile = path.join(here, '基线/退役产物登记.json');
const retired = new Map();
if (fs.existsSync(retiredFile)) {
  const data = JSON.parse(fs.readFileSync(retiredFile, 'utf8'));
  for (const e of data.entries ?? []) {
    if (e.path && e.reason && e.retire) retired.set(e.path, e);
  }
}
const errs = [];
const warns = [];
const retiredNotes = [];

const kvOf = (text) => {
  const kv = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^([a-z_]+):\s*(.+)$/);
    if (m) kv[m[1]] = m[2].trim();
  }
  return kv;
};
const listOf = (v) => (v || '').replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean);

if (!fs.existsSync(baseFile)) {
  console.error('✗ 部署编排 未通过：缺 base delivery/I05_deploy/部署清单.yaml');
  process.exit(1);
}
const baseText = fs.readFileSync(baseFile, 'utf8');
const base = kvOf(baseText);

const BASE_KEYS = ['site', 'outdir', 'build', 'quality_gate', 'channel', 'workflow', 'workflow_template', 'kinds', 'publish_status', 'superseded_by'];
const INSTANCE_KEYS = ['enabled', 'hosting', 'project', 'host', 'service', 'port', 'migrate', 'image', 'replicas',
  'probe', 'route', 'function', 'trigger', 'env', 'url', 'access', 'strategy', 'rollback', 'runtime', 'notes'];

for (const k of BASE_KEYS) if (!base[k]) errs.push(`base 缺必填键：${k}`);
for (const k of INSTANCE_KEYS) if (base[k]) errs.push(`base 不该写 ${k}：它是形态/实例的差异，只能写在 kinds/ 或 targets/`);

if (base.outdir && !fs.existsSync(path.join(repo, base.outdir))) {
  const rec = retired.get(base.outdir);
  if (rec) retiredNotes.push(`outdir ${base.outdir}：${rec.reason}；退役条件：${rec.retire}`);
  else errs.push(`outdir 不存在：${base.outdir}`);
}
for (const k of ['workflow', 'workflow_template']) {
  if (base[k] && !fs.existsSync(path.join(repo, base[k]))) errs.push(`${k} 指向的文件不存在：${base[k]}`);
}

/* 形态模板：kinds/<形态>.yaml 必须存在，且声明了 required 与 verify */
const kindsDir = path.join(dir, 'kinds');
const kinds = listOf(base.kinds);
if (!kinds.length) errs.push('base.kinds 为空：至少写一种部署形态');
const kindSpec = new Map();
for (const k of kinds) {
  const f = path.join(kindsDir, `${k}.yaml`);
  if (!fs.existsSync(f)) { errs.push(`形态 ${k} 没有模板 kinds/${k}.yaml（形态规则不能只活在文档里）`); continue; }
  const o = kvOf(fs.readFileSync(f, 'utf8'));
  if (o.name !== k) errs.push(`kinds/${k}.yaml 的 name 必须是 ${k}（现为 ${o.name}）`);
  if (!listOf(o.required).length) errs.push(`kinds/${k}.yaml 缺 required：不知道这一形态必须写清什么`);
  if (!o.verify) errs.push(`kinds/${k}.yaml 缺 verify：发完怎么算成功没定义`);
  kindSpec.set(k, { required: listOf(o.required), label: o.label || k });
}
const kindFiles = fs.existsSync(kindsDir) ? fs.readdirSync(kindsDir).filter((n) => n.endsWith('.yaml')) : [];
for (const f of kindFiles) {
  const k = f.replace(/\.yaml$/, '');
  if (!kinds.includes(k)) errs.push(`kinds/${f} 没写进 base.kinds：建了就得登记，否则没人知道它算不算数`);
}

/* 实例：targets/<形态>/<实例>/清单.yaml */
const tDir = path.join(dir, 'targets');
const instances = [];
if (fs.existsSync(tDir)) {
  for (const kind of fs.readdirSync(tDir)) {
    const kd = path.join(tDir, kind);
    if (!fs.statSync(kd).isDirectory()) continue;
    if (!kinds.includes(kind)) { errs.push(`targets/${kind}/ 不是已登记形态（base.kinds 里没有）`); continue; }
    for (const name of fs.readdirSync(kd)) {
      const f = path.join(kd, name, '清单.yaml');
      if (!fs.existsSync(f)) { errs.push(`targets/${kind}/${name} 缺 清单.yaml`); continue; }
      const text = fs.readFileSync(f, 'utf8');
      const o = kvOf(text);
      instances.push({ kind, name, o });
      for (const key of Object.keys(o)) {
        if (!INSTANCE_KEYS.includes(key)) errs.push(`${kind}/${name}：出现未登记键 ${key}`);
      }
      for (const key of BASE_KEYS) {
        if (o[key]) errs.push(`${kind}/${name}：不许重复 base 的 ${key}（参数只写一处）`);
      }
      const spec = kindSpec.get(kind);
      const enabled = o.enabled === 'true' ? true : o.enabled === 'false' ? false : null;
      if (enabled === null) warns.push(`${kind}/${name}：缺 enabled，按"未启用"处理`);
      if (enabled && spec) {
        for (const key of spec.required) if (!o[key]) errs.push(`${kind}/${name}：已启用但缺 ${key}（形态 ${kind} 必填）`);
        if (o.url && !/^https?:\/\//.test(o.url)) errs.push(`${kind}/${name}：url 不是 http(s) 地址：${o.url}`);
        if (o.access && !/401|密码|令牌|IAM|权限/.test(o.access)) errs.push(`${kind}/${name}：access 未写明访问控制方式`);
      }
    }
  }
}
const enabled = instances.filter((i) => i.o.enabled === 'true');
if (!enabled.length) warns.push('没有任何启用的实例：这套骨架现在发不出去');

/* 密钥位 */
if (!/^secrets:/m.test(baseText)) errs.push('base 缺 secrets 段：密钥位清单是唯一事实源');
const secBlock = baseText.split(/^secrets:/m)[1] || '';
const items = [...secBlock.matchAll(/^ {2}- name:\s*(\S+)/gm)].map((m) => m[1]);
if (!items.length) errs.push('secrets 段为空：至少登记一条');
for (const name of items) {
  const seg = secBlock.split(`- name: ${name}`)[1]?.split(/\n {2}- name:/)[0] || '';
  for (const k of ['where:', 'purpose:']) if (!seg.includes(k)) errs.push(`${name} 缺 ${k.replace(':', '')}`);
  if (/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.test(seg)) errs.push(`${name} 登记了疑似真实值（UUID）`);
  if (/\b(LTAI|AKIA)[0-9A-Za-z]{10,}/.test(seg)) errs.push(`${name} 登记了疑似云 AccessKey`);
}

for (const w of warns) console.error('! ' + w);
for (const n of retiredNotes) console.log('  · 已登记退役产物：' + n);
if (errs.length) {
  console.error(`✗ 部署编排 未通过（${errs.length} 项）：`);
  for (const e of errs) console.error(' - ' + e);
  process.exit(1);
}
const byKind = kinds.map((k) => `${k} ${instances.filter((i) => i.kind === k).length} 实例`).join(' / ');
console.log(`部署编排：base ${BASE_KEYS.length} 键齐全；形态 ${kinds.length} 种（${byKind}）；启用 ${enabled.map((i) => i.kind + '/' + i.name).join('、') || '无'}；密钥位 ${items.length} 条只登记去向`);
