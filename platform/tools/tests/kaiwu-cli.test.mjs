import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createKaiwuCore } from '../kaiwu-core.mjs';
import { REPO_ROOT } from '../asset-catalog.mjs';

test('CLI core：从独立模板新建项目并通过 check/test/contract/capability', { timeout: 60000 }, () => {
  const core = createKaiwuCore({ repoRoot: REPO_ROOT });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-cli-create-'));
  try {
    const created = core.createProject({ id: 'demo-cli', title: 'CLI 演示', root: tmp });
    const dir = created.dir;
    assert.equal(path.dirname(dir), tmp);
    for (const rel of ['package.json', 'AGENTS.md', 'frontend/app.ts', 'backend/http.ts', 'contracts/constants.json', 'assets/project-gate/.provenance.json']) {
      assert.ok(fs.existsSync(path.join(dir, rel)), `缺少 ${rel}`);
    }
    assert.equal(created.files.length, 15);

    const check = core.checkProject(dir);
    assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
    const tests = core.testProject(dir);
    assert.equal(tests.status, 0, `${tests.stdout}\n${tests.stderr}`);
    const contracts = core.checkContracts(dir);
    assert.equal(contracts.ok, true, contracts.problems.join('；'));
    const context = core.getContext(dir);
    assert.match(context, /项目上下文 · demo-cli/);
    assert.match(context, /项目入口（AGENTS\.md）/);
    const status = core.capabilityStatus(dir);
    assert.equal(status.violations.length, 0);
    assert.equal(status.entries[0].asset, 'project-gate');
    assert.throws(() => core.createProject({ id: 'demo-cli', title: '重复', root: tmp }), /已存在/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI core：能力目录可枚举，契约缺失会判红', () => {
  const core = createKaiwuCore({ repoRoot: REPO_ROOT });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-cli-contract-'));
  try {
    fs.mkdirSync(path.join(tmp, 'contracts'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'contracts/constants.json'), '{bad json');
    const result = core.checkContracts(tmp);
    assert.equal(result.ok, false);
    assert.ok(result.problems.some((p) => p.includes('JSON 解析失败')));
    const catalog = core.listCapabilities();
    assert.ok(catalog.entries.some((entry) => entry.asset === 'project-gate'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});