import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkProjectDir, gateProfile, loadGateDefinition, loadGateManifest } from '../src/admission.ts';

function makeProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-project-gate-test-'));
  for (const dir of ['frontend', 'backend', 'contracts']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"demo"}\n');
  fs.writeFileSync(path.join(root, 'project.config.json'), '{"consumerSide":"frontend"}\n');
  fs.writeFileSync(path.join(root, 'contracts/types.d.ts'), 'export interface Row { id: string }\n');
  fs.writeFileSync(path.join(root, 'frontend/app.ts'), 'export const app = true;\n');
  fs.writeFileSync(path.join(root, 'backend/app.ts'), 'export const app = true;\n');
  return root;
}

test('正例：自包含检查器通过最小合规项目', () => {
  const root = makeProject();
  try {
    const result = checkProjectDir(root);
    assert.equal(result.ok, true, result.errors.join('；'));
    assert.equal(result.projectSide, 'frontend');
    assert.equal(result.assets.length, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('反例：禁止顶层目录、缺失必需目录、声明集外文件均判红', () => {
  const root = makeProject();
  try {
    fs.mkdirSync(path.join(root, 'shared'), { recursive: true });
    fs.rmSync(path.join(root, 'backend'), { recursive: true, force: true });
    fs.writeFileSync(path.join(root, 'contracts/runtime.mjs'), 'export const x = 1;\n');
    const result = checkProjectDir(root);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('禁止顶层目录：shared/')));
    assert.ok(result.errors.some((e) => e.includes('缺少必需顶层目录：backend/')));
    assert.ok(result.errors.some((e) => e.includes('项目声明集外文件：contracts/runtime.mjs')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('反例：无凭证资产与跨消费侧资产均判红', () => {
  const root = makeProject();
  try {
    const rogue = path.join(root, 'assets/rogue');
    fs.mkdirSync(rogue, { recursive: true });
    fs.writeFileSync(path.join(rogue, 'README.md'), '# rogue\n');
    let result = checkProjectDir(root);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('缺少 .provenance.json')));

    fs.rmSync(path.join(root, 'assets'), { recursive: true, force: true });
    const backend = path.join(root, 'assets/backend-only');
    fs.mkdirSync(backend, { recursive: true });
    fs.writeFileSync(path.join(backend, 'contract.d.ts'), 'export type X = string;\n');
    fs.writeFileSync(path.join(backend, '.provenance.json'), JSON.stringify({
      provenanceFormat: 'kaiwu-copy-asset/1', asset: 'backend-only', version: '1.0.0', date: '2026-12-25',
      source: 'platform/backend/adapters/backend-only', sha256: 'a'.repeat(64), side: 'backend',
      admission: { versioned: true, contractSurface: true, removable: true },
    }, null, 2));
    result = checkProjectDir(root);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('跨消费侧误装')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('允许 GitHub 自动化元数据目录，但不放行其他隐藏目录', () => {
  const root = makeProject();
  try {
    fs.mkdirSync(path.join(root, '.github/workflows'), { recursive: true });
    fs.writeFileSync(path.join(root, '.github/workflows/ci.yml'), 'name: CI\n');
    let result = checkProjectDir(root);
    assert.equal(result.ok, true, result.errors.join('；'));

    fs.mkdirSync(path.join(root, '.vscode'), { recursive: true });
    result = checkProjectDir(root);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('未登记顶层目录：.vscode/')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('反例：未知普通顶层目录仍被拒绝（.github 之外不放行）', () => {
  const root = makeProject();
  try {
    fs.mkdirSync(path.join(root, '.github/workflows'), { recursive: true });
    fs.writeFileSync(path.join(root, '.github/workflows/ci.yml'), 'name: CI\n');
    fs.mkdirSync(path.join(root, 'rogue'), { recursive: true });
    const result = checkProjectDir(root);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('未登记顶层目录：rogue/')));
    assert.ok(!result.errors.some((e) => e.includes('.github/')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('随包数据可读且与 gateProfile 一致', () => {
  const def = loadGateDefinition();
  const manifest = loadGateManifest();
  assert.ok(Array.isArray(def.definitions) && def.definitions.length === def.invariants.directoryCount);
  assert.ok(manifest.entries.some((e) => e.asset === 'project-gate'));
  const profile = gateProfile();
  assert.ok(profile.requiredDirs.includes('frontend'));
  assert.equal(profile.limits.maxSourceLines, 400);
});