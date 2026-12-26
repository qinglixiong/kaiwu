import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 快照漂移守护：随包冻结的 S03 校验核心必须与平台契约逐字节一致。
 * gate 是“项目自带、零平台路径”的资产，平台契约改了而资产快照没跟，就会出现两套 S03 语义；
 * 该测试只在平台仓库内可运行（产品侧没有 platform/ 目录时自动跳过）。
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const REPO = path.resolve(PKG, '..', '..', '..', '..');
const CONTRACT_SCHEMAS = path.join(REPO, 'platform/public/contracts/project-model/schemas');

const FILES = ['project.schema.json', 'common.schema.json'] as const;

test('S03 校验核心快照与平台契约逐字节一致', (t) => {
  if (!fs.existsSync(CONTRACT_SCHEMAS)) {
    t.skip('不在平台仓库内（产品侧副本没有 platform/contracts），跳过快照比对');
    return;
  }
  for (const file of FILES) {
    const bundled = path.join(PKG, 'data/schemas', file);
    const canonical = path.join(CONTRACT_SCHEMAS, file);
    assert.ok(fs.existsSync(bundled), `随包快照缺失：data/schemas/${file}`);
    assert.ok(fs.existsSync(canonical), `平台契约缺失：platform/public/contracts/project-model/schemas/${file}`);
    const a = fs.readFileSync(bundled);
    const b = fs.readFileSync(canonical);
    assert.equal(
      a.equals(b),
      true,
      `快照漂移：data/schemas/${file} 与平台契约不一致；请复制 platform/public/contracts/project-model/schemas/${file} 覆盖后重新升版`,
    );
  }
});

test('随包快照可被 gate 自身加载并声明其 $id', async () => {
  const { loadProjectManifestSchema, loadProjectModelRegistry } = await import('../src/admission.ts');
  const { schema, registry } = loadProjectManifestSchema();
  assert.equal((schema as { $id?: string }).$id, 'urn:kaiwu:schema:project:1');
  const loaded = loadProjectModelRegistry();
  assert.equal(loaded['urn:kaiwu:schema:project-model-common:1'] !== undefined, true);
  assert.equal(registry['urn:kaiwu:schema:project-model-common:1'] !== undefined, true);
});
