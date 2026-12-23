#!/usr/bin/env node
// I04 事实型 SPDX 3.0.1 JSON-LD SBOM 生成器（零第三方依赖）
// 口径：SPDX 3.0.1（ISO/IEC 5962:2021）/ SPDX License List 3.29.0；只转录仓库声明事实，不作法律解释或合规结论。
// 法务正本：LICENSE / NOTICE / CONTRIBUTING.md；许可策略指针：platform/governance/J08_legal/许可策略.yaml。
// 用法：node platform/delivery/I04_artifact/src/sbom.mjs [--out <file>] [--root <dir>] [--created <iso>]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const SPDX_CONTEXT_URL = 'https://spdx.org/rdf/3.0.1/spdx-context.jsonld';
export const SPDX_SPEC_VERSION = '3.0.1';
export const SPDX_LICENSE_LIST_VERSION = '3.29.0';
export const SPDX_DATA_LICENSE = 'CC0-1.0';
export const NOASSERTION = 'NOASSERTION';

/** SPDX License List 3.29.0 标识符归一化（只映射 ID，不改变许可文本与法务口径）。 */
export const SPDX_LICENSE_ID_MAP = {
  'AGPL-3.0': 'AGPL-3.0-only',
  'AGPL-3.0-only': 'AGPL-3.0-only',
  'AGPL-3.0-or-later': 'AGPL-3.0-or-later',
};

/** 事实性 SBOM 的证据文件（与 许可策略.yaml 的 license.file/notice/contribution 对齐）。 */
export const EVIDENCE_FILES = [
  'package.json',
  'LICENSE',
  'NOTICE',
  'CONTRIBUTING.md',
  'platform/governance/J08_legal/许可策略.yaml',
];

const FACT_COMMENT = '事实型 SBOM：仅转录 LICENSE / NOTICE / 许可策略.yaml 中的声明事实，不作法律解释、义务判断或合规结论；licenseConcluded 固定 NOASSERTION。';

/** 零依赖读取 许可策略.yaml 的 license 顶层块（只取标量键，不解析嵌套/列表）。 */
export function parseLicensePolicy(text) {
  const out = {};
  let inLicense = false;
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trimEnd();
    if (!line.trim()) continue;
    const top = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (top) { inLicense = top[1] === 'license'; continue; }
    if (!inLicense) continue;
    const sub = /^\s{2}([a-z_]+):\s*(.+?)\s*$/.exec(line);
    if (sub) out[sub[1]] = sub[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

const readRequired = (rootDir, rel) => {
  const abs = path.join(rootDir, rel);
  if (!fs.existsSync(abs)) throw new Error(`SBOM 证据文件缺失：${rel}`);
  return fs.readFileSync(abs, 'utf8');
};

const safeSpdxRef = (s) => String(s).replace(/[^A-Za-z0-9.\-_]/g, '_');

/** 读取并交叉核对许可事实；任一证据与策略不一致即拒绝产出（不做推断） */
function readFacts(rootDir) {
  const pkg = JSON.parse(readRequired(rootDir, 'package.json'));
  const licenseText = readRequired(rootDir, 'LICENSE');
  const noticeText = readRequired(rootDir, 'NOTICE');
  const contributeText = readRequired(rootDir, 'CONTRIBUTING.md');
  const policy = parseLicensePolicy(readRequired(rootDir, 'platform/governance/J08_legal/许可策略.yaml'));

  if (!/GNU AFFERO GENERAL PUBLIC LICENSE/.test(licenseText) || !/Version 3, 19 November 2007/.test(licenseText)) {
    throw new Error('LICENSE 与 AGPL-3.0 文本抬头不符，拒绝生成 SBOM');
  }
  if (!/AGPL/.test(noticeText) || !/Kaiwu/.test(noticeText)) throw new Error('NOTICE 缺少 AGPL 或 Kaiwu 声明，拒绝生成 SBOM');
  if (!/AGPL-3\.0/.test(contributeText)) throw new Error('CONTRIBUTING.md 缺少 AGPL-3.0 声明，拒绝生成 SBOM');
  if (policy.file !== 'LICENSE' || policy.notice !== 'NOTICE' || policy.contribution !== 'CONTRIBUTING.md') {
    throw new Error('许可策略.yaml 的 license 正本指针与仓库文件不一致，拒绝生成 SBOM');
  }
  const declaredId = SPDX_LICENSE_ID_MAP[policy.spdx];
  if (!declaredId || declaredId !== 'AGPL-3.0-only') throw new Error(`许可策略 spdx 非预期值：${policy.spdx}`);

  const copyrightLine = noticeText.split(/\r?\n/).find((l) => /^Copyright \(C\) \d{4}/.test(l));
  if (!copyrightLine) throw new Error('NOTICE 缺少 Copyright (C) 年份行，拒绝生成 SBOM');
  return { name: pkg.name || 'kaiwu', version: pkg.version || '0.0.0', copyrightLine, declaredId, policy };
}

/** 证据文件哈希决定 namespace，保证同输入可复现 */
function documentNamespace(rootDir, name, version) {
  const digest = crypto.createHash('sha256');
  for (const rel of EVIDENCE_FILES) digest.update(rel).update('\0').update(readRequired(rootDir, rel)).update('\0');
  return `https://spdx.org/spdxdocs/${safeSpdxRef(name)}-${safeSpdxRef(version)}-${digest.digest('hex').slice(0, 16)}`;
}

/** 组装 SPDX 3.0.1 JSON-LD 图谱元素 */
function buildGraph(rootDir, facts, created) {
  const { name, version, copyrightLine, declaredId, policy } = facts;
  const namespace = documentNamespace(rootDir, name, version);
  const packageSpdxId = `${namespace}/Package/${safeSpdxRef(name)}`;
  const holder = copyrightLine.replace(/^Copyright \(C\) \d{4}\s*/, '');
  const agentSpdxId = `${namespace}/Agent/${safeSpdxRef(holder)}`;
  const creationInfo = '_:creationinfo';

  const graph = [
    {
      type: 'CreationInfo', '@id': creationInfo,
      specVersion: SPDX_SPEC_VERSION, licenseListVersion: SPDX_LICENSE_LIST_VERSION,
      created, createdBy: [agentSpdxId], comment: FACT_COMMENT,
    },
    { type: 'Organization', spdxId: agentSpdxId, name: holder, creationInfo },
    {
      type: 'SpdxDocument', spdxId: namespace, SPDXID: 'SPDXRef-DOCUMENT', creationInfo,
      specVersion: SPDX_SPEC_VERSION, spdxVersion: SPDX_SPEC_VERSION,
      dataLicense: SPDX_DATA_LICENSE, licenseListVersion: SPDX_LICENSE_LIST_VERSION,
      name: `${name}-${version}-sbom`, documentNamespace: namespace,
      profileConformance: ['core', 'software'], rootElement: [packageSpdxId], comment: FACT_COMMENT,
    },
    {
      type: 'software_Package', spdxId: packageSpdxId, SPDXID: `SPDXRef-Package-${safeSpdxRef(name)}`, creationInfo,
      name, software_packageVersion: version, software_copyrightText: copyrightLine,
      licenseDeclared: declaredId, licenseConcluded: NOASSERTION,
      comment: `licenseDeclared 转录自 LICENSE / NOTICE / platform/governance/J08_legal/许可策略.yaml（原值 ${policy.spdx} → SPDX License List ${SPDX_LICENSE_LIST_VERSION} 标识符）；licenseConcluded 为 NOASSERTION，不输出法律结论。`,
    },
  ];
  for (const rel of EVIDENCE_FILES) {
    graph.push({
      type: 'software_File',
      spdxId: `${namespace}/File/${safeSpdxRef(rel)}`,
      SPDXID: `SPDXRef-File-${safeSpdxRef(rel)}`,
      creationInfo,
      fileName: `./${rel}`,
      licenseDeclared: rel === 'LICENSE' ? declaredId : NOASSERTION,
      licenseConcluded: NOASSERTION,
      ...(rel === 'NOTICE' ? { software_copyrightText: copyrightLine } : {}),
      comment: '文件级事实清单：仅标注证据来源，不作法律解释。',
    });
  }
  return graph;
}

/**
 * 生成 SPDX 3.0.1 JSON-LD 事实 SBOM。
 * @param {{rootDir?: string, created?: string}} [opts]
 * @returns {{'@context': string, '@graph': object[]}}
 */
export function generateSpdxSbom(opts = {}) {
  const rootDir = opts.rootDir ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
  const created = opts.created ?? new Date().toISOString();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(created)) throw new Error(`created 须为 UTC ISO 时间戳：${created}`);
  return { '@context': SPDX_CONTEXT_URL, '@graph': buildGraph(rootDir, readFacts(rootDir), created) };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  let out = null, rootDir = undefined, created = undefined;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) out = path.resolve(process.cwd(), argv[++i]);
    else if (argv[i] === '--root' && argv[i + 1]) rootDir = path.resolve(process.cwd(), argv[++i]);
    else if (argv[i] === '--created' && argv[i + 1]) created = argv[++i];
    else if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('用法：node platform/delivery/I04_artifact/src/sbom.mjs [--out <file>] [--root <dir>] [--created <iso>]');
      process.exit(0);
    } else { console.error(`未知参数：${argv[i]}`); process.exit(1); }
  }
  const sbom = generateSpdxSbom({ rootDir, created });
  const text = JSON.stringify(sbom, null, 2) + '\n';
  if (out) { fs.writeFileSync(out, text); console.log(`SPDX ${SPDX_SPEC_VERSION} 事实 SBOM 已写入 ${out}（${sbom['@graph'].length} 个元素，License List ${SPDX_LICENSE_LIST_VERSION}）`); }
  else process.stdout.write(text);
}
