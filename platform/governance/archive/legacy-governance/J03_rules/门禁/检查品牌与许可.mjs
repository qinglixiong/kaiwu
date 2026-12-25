#!/usr/bin/env node
// R-GOV-07 许可与品牌在位：开源许可、版权声明、贡献规则、品牌名四件套必须齐备且互相一致
//   没许可证 = 默认保留所有权利，别人连用都不能用；品牌写错 = fork 后谁都能自称官方。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../../../../..');
const errors = [];
const read = (rel) => {
  const p = path.join(repo, rel);
  if (!fs.existsSync(p)) { errors.push(`缺少 ${rel}`); return null; }
  return fs.readFileSync(p, 'utf8');
};

const license = read('LICENSE');
if (license) {
  if (!/GNU AFFERO GENERAL PUBLIC LICENSE/.test(license)) errors.push('LICENSE 不是 AGPL：抬头缺少 "GNU AFFERO GENERAL PUBLIC LICENSE"');
  if (!/Version 3, 19 November 2007/.test(license)) errors.push('LICENSE 版本不是 AGPL-3.0 原文');
  if (license.length < 30000) errors.push(`LICENSE 长度异常（${license.length} 字节）：疑似被截断`);
}

const notice = read('NOTICE');
if (notice) {
  if (!/Copyright \(C\) \d{4}/.test(notice)) errors.push('NOTICE 缺少版权行 "Copyright (C) 年份"');
  if (!/AGPL/.test(notice)) errors.push('NOTICE 未声明 AGPL 授权');
  if (!/Kaiwu/.test(notice)) errors.push('NOTICE 未写明品牌名（Kaiwu）');
}

const contribute = read('CONTRIBUTING.md');
if (contribute) {
  const need = [
    ['品牌名（Kaiwu）', /Kaiwu/],
    ['中文名（开物）', /开物/],
    ['许可证（AGPL-3.0）', /AGPL-3\.0/],
    ['贡献授权条款（CLA）', /CLA/],
    ['收益分享比例（10%）', /10%/],
    ['署名机制（Signed-off-by）', /Signed-off-by/],
  ];
  for (const [label, re] of need) if (!re.test(contribute)) errors.push(`CONTRIBUTING.md 缺少${label}`);
}

const readme = read('README.md');
if (readme) {
  if (!/开物/.test(readme)) errors.push('README 未写项目中文名（开物）');
  if (!/Kaiwu/.test(readme)) errors.push('README 未写项目英文名（Kaiwu）');
  if (!/AI-Native 软件生产底座/.test(readme)) errors.push('README 未声明当前品类定位（AI-Native 软件生产底座）');
  if (!/AGPL-3\.0/.test(readme)) errors.push('README 未声明许可证');
}

if (errors.length) {
  console.error('✗ 许可与品牌 未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log('许可与品牌：AGPL-3.0 全文完整 · NOTICE 版权与品牌在位 · CONTRIBUTING 含 CLA/10%/DCO · README 当前品类定位与品牌一致');
