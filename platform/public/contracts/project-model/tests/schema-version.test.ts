import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CURRENT_PROJECT_SCHEMA,
  PROJECT_SCHEMA_VERSIONS,
  negotiateProjectSchema,
  supportedProjectSchemas,
} from '../src/core/schema-versions.ts';
import type { ProjectSchemaVersionEntry } from '../src/core/schema-versions.ts';
import { validateProjectManifest, validatorForProjectSchema } from '../src/core/validate.ts';
import { readContractFixture } from '../../test-utils/registry.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');
const readJson = (rel: string) => JSON.parse(fs.readFileSync(path.join(HERE, '..', rel), 'utf8'));
// fixture 中的 __KAIWU_FIXTURE_UUID_*__ 占位符由 test-utils 替换为真实 UUIDv7，裸读文件会被 format/pattern 正确拒绝。
const validFixture = () => readContractFixture(REPO, 'platform/public/contracts/project-model/fixtures/valid/project-minimal.json') as Record<string, unknown>;

describe('Project Manifest 版本协商', () => {
  it('注册表与 schemas/versions.json 零漂移，且每条 schemaFile 真实存在', () => {
    const registry = readJson('schemas/versions.json');
    assert.deepEqual(
      registry.manifests.map((item: { id: string }) => item.id),
      PROJECT_SCHEMA_VERSIONS.map((item) => item.id),
    );
    for (const entry of PROJECT_SCHEMA_VERSIONS) {
      assert.ok(fs.existsSync(path.join(HERE, '..', 'schemas', entry.schemaFile)), `${entry.id} 缺 schema 文件`);
      assert.ok(['current', 'deprecated', 'removed'].includes(entry.status));
      if (entry.status === 'current') assert.equal(entry.replacement, undefined, 'current 不得声明 replacement');
      else assert.ok(entry.replacement, '非 current 必须给出后继版本');
    }
    assert.equal(CURRENT_PROJECT_SCHEMA, PROJECT_SCHEMA_VERSIONS.find((e) => e.status === 'current')?.id);
  });

  it('不认识的版本报 SCHEMA_VERSION_UNSUPPORTED，而不是字段错误', () => {
    const manifest = { ...validFixture(), schema: 'kaiwu.project/9' };
    const result = validateProjectManifest(manifest);
    assert.equal(result.ok, false);
    assert.equal(result.diagnostics.length, 1);
    assert.equal(result.diagnostics[0]?.code, 'SCHEMA_VERSION_UNSUPPORTED');
    assert.equal(result.diagnostics[0]?.pointer, '/schema');
    assert.match(result.diagnostics[0]?.message, /kaiwu\.project\/9/);
    assert.match(result.diagnostics[0]?.message, /kaiwu\.project\/1/, '必须告知支持哪些版本');
    assert.ok(result.diagnostics[0]?.remediation);
    assert.ok(!result.diagnostics.some((d) => d.code === 'INVALID_SCHEMA'), '不得退化成字段错误');
  });

  it('缺 schema 字段仍交给 Schema 报必填，协商层不抢话', () => {
    const rest: Record<string, unknown> = { ...validFixture() };
    delete rest.schema;
    const result = validateProjectManifest(rest);
    assert.equal(result.ok, false);
    assert.equal(result.diagnostics[0]?.code, 'INVALID_SCHEMA');
    assert.ok(!result.diagnostics.some((d) => d.code.startsWith('SCHEMA_VERSION_')), '版本协商不得插手');
    assert.equal(negotiateProjectSchema(undefined).kind, 'undeclared');
  });

  it('当前版本照常通过且无额外诊断', () => {
    const result = validateProjectManifest(validFixture());
    assert.equal(result.ok, true);
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(supportedProjectSchemas(), [CURRENT_PROJECT_SCHEMA]);
    assert.equal(negotiateProjectSchema(CURRENT_PROJECT_SCHEMA).kind, 'current');
  });

  it('deprecated 只警告、removed 直接拒绝（用注入条目验证分支，不污染真实注册表）', () => {
    const deprecated: ProjectSchemaVersionEntry = {
      id: 'kaiwu.project/0', status: 'deprecated', schemaFile: 'project.schema.json',
      since: '2026-01-01', replacement: 'kaiwu.project/1',
    };
    const removed: ProjectSchemaVersionEntry = {
      id: 'kaiwu.project/-1', status: 'removed', schemaFile: 'project.schema.json',
      since: '2025-01-01', replacement: 'kaiwu.project/1',
    };
    const entries = [...PROJECT_SCHEMA_VERSIONS, deprecated, removed];
    const dep = negotiateProjectSchema('kaiwu.project/0', entries);
    assert.equal(dep.kind, 'deprecated');
    if (dep.kind === 'deprecated') assert.equal(dep.diagnostic.severity, 'warning');
    const rm = negotiateProjectSchema('kaiwu.project/-1', entries);
    assert.equal(rm.kind, 'unsupported');
    if (rm.kind === 'unsupported') assert.match(rm.diagnostic.message, /停止支持/);
    assert.deepEqual(supportedProjectSchemas(entries), ['kaiwu.project/1', 'kaiwu.project/0']);
  });

  it('分为两个版本的校验器：current 与 deprecated 各用自己 schemaFile，未随包提供则显式报错', () => {
    const current = PROJECT_SCHEMA_VERSIONS.find((e) => e.status === 'current');
    assert.equal(current?.schemaFile, 'project.schema.json');
    // 注册表登记了未随包的 Schema 时，取校验器必须显式报错，不能静默回退到 current
    assert.throws(() => validatorForProjectSchema('project.schema.9.json'), /未随包提供/);
    // 同一文件名重复取校验器使用缓存实例（多版本不会重复编译）
    assert.equal(validatorForProjectSchema('project.schema.json'), validatorForProjectSchema('project.schema.json'));
  });

  it('分派后语义不变：合法 fixtures 全通过、非法 fixtures 全拒绝', () => {
    for (const file of ['project-minimal', 'project-multilingual', 'project-web-app-layout']) {
      const manifest = readContractFixture(REPO, `platform/public/contracts/project-model/fixtures/valid/${file}.json`);
      assert.equal(validateProjectManifest(manifest).ok, true, file);
    }
    for (const file of ['project-missing-id', 'project-invalid-kind', 'project-unknown-property', 'project-invalid-source-policy']) {
      const manifest = readContractFixture(REPO, `platform/public/contracts/project-model/fixtures/invalid/${file}.json`);
      const result = validateProjectManifest(manifest);
      assert.equal(result.ok, false, file);
      assert.ok(result.diagnostics.every((d) => d.code === 'INVALID_SCHEMA' || (d.code ?? '').startsWith('SCHEMA_VERSION_')), file);
    }
  });
});
