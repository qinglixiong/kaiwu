import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildAssetCatalog, checkCatalog, renderCatalog, REPO_ROOT, CATALOG_REL } from '../asset-catalog.ts';

test('能力资产目录由清单生成且当前文件一致', () => {
  const result = checkCatalog({ repoRoot: REPO_ROOT });
  assert.equal(result.ok, true, `${CATALOG_REL} 已漂移，请重新运行 asset-catalog.ts`);
  assert.ok(result.catalog.summary.total >= 14);
  assert.equal(result.catalog.summary.issues.length, 0);
  const gate = result.catalog.entries.find((entry) => entry.asset === 'project-gate');
  assert.ok(gate);
  assert.equal(gate.side, 'public');
  assert.equal(gate.contractSurface, true);
  assert.equal(gate.removable, true);
  // project-gate 按依赖投放：口令落到锁文件重装，不再走副本命令
  assert.match(gate.install, /deps install/);
  assert.match(gate.uninstall, /deps\/tooling\/project-gate/);
  assert.doesNotMatch(gate.install, /copy-asset\.ts/);
});

test('目录包含消费侧/种类统计；平台仓库不再内嵌项目副本', () => {
  const catalog = buildAssetCatalog({ repoRoot: REPO_ROOT });
  assert.equal(catalog.summary.bySide.frontend + catalog.summary.bySide.backend + catalog.summary.bySide.public, catalog.summary.total);
  assert.ok(catalog.entries.some((entry) => entry.asset === 'button'));
  assert.ok(catalog.entries.every((entry) => entry.installedIn === null));
  assert.equal(catalog.summary.installedCopies, null);
  assert.equal(catalog.summary.installationTracking, 'not-collected');
  const parsed = JSON.parse(renderCatalog(catalog));
  assert.equal(parsed.schema, 'kaiwu.capability-catalog/2');
});

test('源版本不一致会进入 issues', () => {
  const tmp = fs.mkdtempSync(path.join(REPO_ROOT, '.tmp-catalog-'));
  try {
    const src = path.join(tmp, 'platform/frontend/tokens/design-tokens');
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'version.json'), JSON.stringify({ version: '9.9.9' }));
    fs.mkdirSync(path.join(tmp, 'platform/governance/standards'), { recursive: true });
    const manifest = { entries: [{ asset: 'design-tokens', version: '0.1.0', semver: '0.1.0', source: 'platform/frontend/tokens/design-tokens', side: 'frontend', contractSurface: true, removable: true }] };
    fs.writeFileSync(path.join(tmp, 'platform/governance/standards/资产版本清单.json'), JSON.stringify(manifest));
    const catalog = buildAssetCatalog({ repoRoot: tmp });
    assert.equal(catalog.summary.issues.length, 1);
    assert.match(catalog.summary.issues[0]!.reason, /不一致/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});