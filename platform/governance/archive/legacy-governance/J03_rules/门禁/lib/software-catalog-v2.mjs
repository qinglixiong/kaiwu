/**
 * 软件目录 schema=software-catalog/2 的 System spec 校验（R-ARCH-11 能力目录 v2、R-ARCH-10 系统门面策略）。
 * 零依赖、离线可跑；被 门禁/检查软件目录.mjs 调用，校验失败直接 push 到传入的 errors（带 System 标签）。
 * 口径：governance/J02_docs/software-catalog/catalog.json；ADR-0048。
 */
import fs from 'node:fs';
import path from 'node:path';

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CONSUMPTIONS = new Set(['runtime', 'tooling']);

export function isSemVer(v) {
  return typeof v === 'string' && SEMVER_RE.test(v);
}

function majorOf(v) {
  return Number(String(v).split('.')[0]);
}

function nonEmptyStringArray(v) {
  return Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' && x.trim().length > 0);
}

/* 门面策略：注解存在当且仅当 consumption=runtime 且 lifecycle=production；
   注解值固定 platform/<name>/index.mjs 且文件存在；注解缺省则门面文件也必须缺省（防影子入口）。 */
function checkFacade(system, repoRoot, errors) {
  const name = system.metadata?.name;
  const tag = `System ${name}`;
  const spec = system.spec || {};
  const expectedFacade = spec.consumption === 'runtime' && spec.lifecycle === 'production';
  const entry = system.metadata?.annotations?.['kaiwu.dev/system-entry'];
  const expectedEntry = `platform/${name}/index.mjs`;
  const facadeAbs = path.join(repoRoot, expectedEntry);
  if (expectedFacade) {
    if (entry === undefined) errors.push(`${tag}：runtime+production 系统必须登记 kaiwu.dev/system-entry=${expectedEntry}`);
    else if (entry !== expectedEntry) errors.push(`${tag}：kaiwu.dev/system-entry 必须是 "${expectedEntry}"（现为 ${JSON.stringify(entry)}）`);
    else if (!fs.existsSync(facadeAbs)) errors.push(`${tag}：系统门面文件不存在 ${expectedEntry}`);
  } else {
    if (entry !== undefined) errors.push(`${tag}：仅 runtime+production 系统允许 kaiwu.dev/system-entry 注解（现为 ${JSON.stringify(entry)}）`);
    if (fs.existsSync(facadeAbs)) errors.push(`${tag}：存在 ${expectedEntry} 但不满足门面策略（consumption=runtime 且 lifecycle=production），不得保留门面文件`);
  }
}

/* 单个 System 的 v2 spec 全量校验；lifecycle 枚举与基础字段由主门禁负责，这里只补 v2 规则。 */
export function checkSystemV2(system, repoRoot, errors) {
  const name = system.metadata?.name;
  const tag = `System ${name}`;
  const spec = system.spec || {};

  if (!isSemVer(spec.version)) {
    errors.push(`${tag}：spec.version 必须是合法 SemVer（现为 ${JSON.stringify(spec.version)}）`);
  } else if (spec.lifecycle === 'production' && majorOf(spec.version) < 1) {
    errors.push(`${tag}：production 系统版本必须 ≥1.0.0（现为 ${spec.version}）`);
  } else if (spec.lifecycle === 'experimental' && majorOf(spec.version) >= 1) {
    errors.push(`${tag}：experimental 系统版本必须 <1.0.0（现为 ${spec.version}）`);
  }

  if (!CONSUMPTIONS.has(spec.consumption)) errors.push(`${tag}：spec.consumption 须为 runtime / tooling`);
  if (spec.compatibility !== 'semver') errors.push(`${tag}：spec.compatibility 固定为 "semver"（现为 ${JSON.stringify(spec.compatibility)}）`);

  const support = spec.support;
  if (!support || typeof support !== 'object' || typeof support.channel !== 'string' || !support.channel.trim()) {
    errors.push(`${tag}：spec.support.channel 必须是非空字符串`);
  }
  if (!support || typeof support !== 'object' || typeof support.response !== 'string' || !support.response.trim()) {
    errors.push(`${tag}：spec.support.response 必须是非空字符串`);
  }

  if (!nonEmptyStringArray(spec.whenToUse)) errors.push(`${tag}：spec.whenToUse 必须是非空字符串数组`);
  if (!nonEmptyStringArray(spec.whenNotToUse)) errors.push(`${tag}：spec.whenNotToUse 必须是非空字符串数组`);

  if (!nonEmptyStringArray(spec.examples)) {
    errors.push(`${tag}：spec.examples 必须是非空字符串数组`);
  } else {
    for (const ex of spec.examples) {
      if (!fs.existsSync(path.join(repoRoot, ex))) errors.push(`${tag}：spec.examples 路径不存在（${ex}）`);
    }
  }

  if (!Array.isArray(spec.releases) || spec.releases.length === 0) {
    errors.push(`${tag}：spec.releases 必须是非空数组`);
  } else {
    spec.releases.forEach((r, i) => {
      const rt = `${tag}：spec.releases[${i}]`;
      if (!r || typeof r !== 'object') { errors.push(`${rt} 必须是对象 {version,date,summary}`); return; }
      if (!isSemVer(r.version)) errors.push(`${rt}.version 必须是合法 SemVer`);
      if (typeof r.date !== 'string' || !DATE_RE.test(r.date)) errors.push(`${rt}.date 必须是 YYYY-MM-DD 日期字符串`);
      if (typeof r.summary !== 'string' || !r.summary.trim()) errors.push(`${rt}.summary 必须是非空字符串`);
    });
    // catalog 约定 releases 按最新在前排列，首条即最新发布记录。
    const latest = spec.releases[0];
    if (latest && isSemVer(latest.version) && isSemVer(spec.version) && latest.version !== spec.version) {
      errors.push(`${tag}：最新发布记录 releases[0].version（${latest.version}）必须等于 spec.version（${spec.version}）`);
    }
  }

  if (spec.lifecycle === 'deprecated') {
    const d = spec.deprecation;
    if (!d || typeof d !== 'object') {
      errors.push(`${tag}：deprecated 系统必须提供 spec.deprecation{since,successor,guide}`);
    } else {
      if (typeof d.since !== 'string' || !d.since.trim()) errors.push(`${tag}：deprecation.since 必须是非空字符串`);
      if (typeof d.successor !== 'string' || !d.successor.trim()) errors.push(`${tag}：deprecation.successor 必须是非空字符串`);
      if (typeof d.guide !== 'string' || !d.guide.trim()) errors.push(`${tag}：deprecation.guide 必须是非空字符串路径`);
      else if (!fs.existsSync(path.join(repoRoot, d.guide))) errors.push(`${tag}：deprecation.guide 路径不存在（${d.guide}）`);
    }
  } else if (spec.deprecation !== undefined) {
    errors.push(`${tag}：非 deprecated 系统不得声明 spec.deprecation（弃用信息仅 lifecycle=deprecated 时存在）`);
  }

  checkFacade(system, repoRoot, errors);
}
