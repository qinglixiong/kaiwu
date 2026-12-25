// I04 事实型 SPDX 3.0.1 SBOM 测试：固定上下文与 License List、事实字段、法务正本一致性、CLI 输出。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  SPDX_CONTEXT_URL, SPDX_SPEC_VERSION, SPDX_LICENSE_LIST_VERSION, SPDX_DATA_LICENSE, NOASSERTION,
  EVIDENCE_FILES, parseLicensePolicy, generateSpdxSbom,
} from '../src/sbom.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const SBOM_CLI = path.join(ROOT, 'platform/delivery/I04_artifact/src/sbom.mjs');
const CREATED = '2026-12-24T00:00:00Z';

const byType = (sbom, type) => sbom['@graph'].filter((e) => e.type === type);

test('SPDX 3.0.1 上下文与 License List 版本固定，文档与包均含事实字段', () => {
  assert.equal(SPDX_CONTEXT_URL, 'https://spdx.org/rdf/3.0.1/spdx-context.jsonld');
  assert.equal(SPDX_SPEC_VERSION, '3.0.1');
  assert.equal(SPDX_LICENSE_LIST_VERSION, '3.29.0');
  assert.equal(SPDX_DATA_LICENSE, 'CC0-1.0');

  const sbom = generateSpdxSbom({ rootDir: ROOT, created: CREATED });
  assert.equal(sbom['@context'], SPDX_CONTEXT_URL);
  const doc = byType(sbom, 'SpdxDocument')[0];
  const creation = byType(sbom, 'CreationInfo')[0];
  const pkg = byType(sbom, 'software_Package')[0];
  const files = byType(sbom, 'software_File');

  assert.equal(doc.SPDXID, 'SPDXRef-DOCUMENT');
  assert.equal(doc.specVersion, '3.0.1');
  assert.equal(doc.dataLicense, 'CC0-1.0');
  assert.equal(doc.licenseListVersion, '3.29.0');
  assert.equal(creation.licenseListVersion, '3.29.0');
  assert.equal(creation.created, CREATED);
  assert.deepEqual(doc.rootElement, [pkg.spdxId]);
  assert.equal(pkg.name, 'kaiwu');
  assert.equal(pkg.software_packageVersion, JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '0.0.0');
  assert.equal(pkg.SPDXID, 'SPDXRef-Package-kaiwu');
  assert.equal(pkg.licenseDeclared, 'AGPL-3.0-only');
  assert.equal(pkg.licenseConcluded, NOASSERTION);
  assert.match(pkg.software_copyrightText, /^Copyright \(C\) \d{4} /);
  assert.deepEqual(files.map((f) => f.fileName), EVIDENCE_FILES.map((r) => `./${r}`));
  for (const f of files) {
    assert.match(f.SPDXID, /^SPDXRef-File-/);
    assert.equal(f.licenseConcluded, NOASSERTION);
    assert.ok(f.licenseDeclared === NOASSERTION || f.licenseDeclared === 'AGPL-3.0-only');
  }
  // 只表达事实：文档显式声明不作法律解释，且不包含法律义务/授权建议措辞
  assert.match(doc.comment, /不作法律解释/);
  assert.doesNotMatch(JSON.stringify(sbom), /法律意见|须按第\s*13\s*条|闭源商用需另行/);

  // J08 仅放 SBOM 口径指针（不复制法务正文）
  const policy = fs.readFileSync(path.join(ROOT, 'platform/governance/J08_legal/许可策略.yaml'), 'utf8');
  assert.match(policy, /^sbom:/m);
  assert.ok(policy.includes(SPDX_CONTEXT_URL) && policy.includes(SPDX_LICENSE_LIST_VERSION));
  assert.ok(policy.includes('platform/delivery/I04_artifact/src/sbom.mjs'));
  assert.ok(policy.includes('SPDXID / licenseConcluded / licenseDeclared'));
  assert.doesNotMatch(policy, /须按第\s*13\s*条|闭源商用需另行/);
});

test('许可策略解析器与事实不一致拦截（缺失文件、篡改许可文本、篡改策略 spdx）', () => {
  assert.equal(parseLicensePolicy('# 注释\nschema: j08/license-policy@1\nlicense:\n  spdx: AGPL-3.0\n  file: LICENSE\n').spdx, 'AGPL-3.0');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-sbom-'));
  try {
    for (const rel of EVIDENCE_FILES) {
      const dest = path.join(tmp, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(ROOT, rel), dest);
    }
    assert.equal(generateSpdxSbom({ rootDir: tmp, created: CREATED })['@context'], SPDX_CONTEXT_URL);
    fs.writeFileSync(path.join(tmp, 'LICENSE'), 'Not AGPL\n');
    assert.throws(() => generateSpdxSbom({ rootDir: tmp, created: CREATED }), /LICENSE 与 AGPL-3.0 文本抬头不符/);
    fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(tmp, 'LICENSE'));
    fs.writeFileSync(path.join(tmp, 'platform/governance/J08_legal/许可策略.yaml'), 'license:\n  spdx: MIT\n  file: LICENSE\n  notice: NOTICE\n  contribution: CONTRIBUTING.md\n');
    assert.throws(() => generateSpdxSbom({ rootDir: tmp, created: CREATED }), /非预期值/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI --out 写出可复现的 SPDX 3.0.1 JSON-LD', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-sbom-cli-'));
  try {
    const out = path.join(tmp, 'sbom.spdx.json');
    const r = spawnSync(process.execPath, [SBOM_CLI, '--root', ROOT, '--created', CREATED, '--out', out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const generated = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.deepEqual(generated, generateSpdxSbom({ rootDir: ROOT, created: CREATED }));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
