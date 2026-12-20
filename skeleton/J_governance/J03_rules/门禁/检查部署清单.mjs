#!/usr/bin/env node
// R-GOV-08 部署清单可机器读、密钥位只登记不写值（I05 部署编排层的看守）
// 只校验形状与指向是否存在，不判断"配没配"——那由运行时 state 报。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..'); // skeleton/
const repo = path.resolve(root, '..');
const file = path.join(root, 'I_delivery/I05_deploy/部署清单.yaml');
const errs = [];

if (!fs.existsSync(file)) {
  console.error('✗ 部署清单缺失：I_delivery/I05_deploy/部署清单.yaml');
  process.exit(1);
}
const body = fs.readFileSync(file, 'utf8');
const kv = {};
for (const line of body.split('\n')) {
  const m = line.match(/^([a-z_]+):\s*(.+)$/);
  if (m) kv[m[1]] = m[2].trim();
}

const need = ['site', 'url', 'outdir', 'build', 'quality_gate', 'channel', 'workflow', 'workflow_template', 'strategy', 'rollback', 'access', 'runtime'];
for (const k of need) if (!kv[k]) errs.push(`缺必填键：${k}`);

if (kv.outdir && !fs.existsSync(path.join(repo, kv.outdir))) errs.push(`outdir 不存在：${kv.outdir}`);
for (const k of ['workflow', 'workflow_template']) {
  if (kv[k] && !fs.existsSync(path.join(repo, kv[k]))) errs.push(`${k} 指向的文件不存在：${kv[k]}`);
}
if (kv.access && !/401|密码/.test(kv.access)) errs.push('access 未写明访问控制方式（站点密码 / 401）');

/* 密钥位：必须有 secrets 段，每条只登记名字与去向；值不得出现 */
if (!/^secrets:/m.test(body)) errs.push('缺 secrets 段：密钥位清单是唯一事实源，不能散落在文档里');
const secBlock = body.split(/^secrets:/m)[1] || '';
const items = [...secBlock.matchAll(/^ {2}- name:\s*(\S+)/gm)].map((m) => m[1]);
if (!items.length) errs.push('secrets 段为空：至少登记一条');
for (const name of items) {
  const seg = secBlock.split(`- name: ${name}`)[1]?.split(/\n {2}- name:/)[0] || '';
  for (const k of ['where:', 'purpose:']) if (!seg.includes(k)) errs.push(`${name} 缺 ${k.replace(':', '')}`);
  if (/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.test(seg)) errs.push(`${name} 登记了疑似真实值（UUID），密钥值只能在本机与平台`);
  if (/\b(LTAI|AKIA)[0-9A-Za-z]{10,}/.test(seg)) errs.push(`${name} 登记了疑似云 AccessKey`);
}

if (errs.length) {
  console.error(`✗ 部署清单合规 未通过（${errs.length} 项）：`);
  for (const e of errs) console.error(' - ' + e);
  process.exit(1);
}
console.log(`部署清单合规：${need.length} 个必填键齐全，${items.length} 条密钥位只登记去向、未写值`);
