import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../check-projects.ts', import.meta.url));

function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'kaiwu-check-projects-'));
  const config = path.join(root, 'workspace.json');
  const project = path.join(root, 'product');
  mkdirSync(project, { recursive: true });
  const writeConfig = (repositories: unknown[]) => writeFileSync(config, JSON.stringify({
    schema: 'kaiwu.workspace-config/1',
    repositories,
  }), 'utf8');
  const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: { ...process.env, KAIWU_WORKSPACE_CONFIG: config },
  });
  return { root, config, project, writeConfig, run };
}

test('listing without a local workspace config is informational, not a false project pass', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'kaiwu-check-projects-empty-'));
  try {
    const result = spawnSync(process.execPath, [script], {
      encoding: 'utf8',
      env: { ...process.env, KAIWU_WORKSPACE_CONFIG: path.join(root, 'missing.json') },
    });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /未登记独立项目/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('explicit --all fails when the local workspace config is missing', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'kaiwu-check-projects-missing-'));
  try {
    const result = spawnSync(process.execPath, [script, '--all'], {
      encoding: 'utf8',
      env: { ...process.env, KAIWU_WORKSPACE_CONFIG: path.join(root, 'missing.json') },
    });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /需要工作区配置/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('explicit --all fails when no independent product is registered', () => {
  const f = fixture();
  try {
    f.writeConfig([{ id: 'platform/kaiwu', kind: 'platform', path: f.root }]);
    const result = f.run('--all');
    assert.equal(result.status, 2);
    assert.match(result.stderr, /没有登记任何 kind=product/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('explicit --all fails instead of silently omitting a product without check.ts', () => {
  const f = fixture();
  try {
    f.writeConfig([{ id: 'product/example', kind: 'product', path: f.project }]);
    const result = f.run('--all');
    assert.equal(result.status, 2);
    assert.match(result.stderr, /缺少自有 check.ts/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('explicit --all runs the registered product check', () => {
  const f = fixture();
  try {
    writeFileSync(path.join(f.project, 'check.ts'), "console.log('fixture product check passed');\n", 'utf8');
    f.writeConfig([{ id: 'product/example', kind: 'product', path: f.project }]);
    const result = f.run('--all');
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout, /✓ product \[reference\]/);
    assert.match(result.stdout, /1\/1 个项目/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('a failing product check propagates as a project-gate failure', () => {
  const f = fixture();
  try {
    writeFileSync(path.join(f.project, 'check.ts'), "console.error('intentional fixture failure');\nprocess.exit(7);\n", 'utf8');
    f.writeConfig([{ id: 'product/example', kind: 'product', path: f.project }]);
    const result = f.run('--all');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /自有质量门退出码 7/);
    assert.match(result.stderr, /intentional fixture failure/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});


test('成熟度优先读取 kaiwu.project.json 的 metadata[kaiwu.product]，旧 project.config.json 不再覆盖', () => {
  const f = fixture();
  try {
    writeFileSync(path.join(f.project, 'check.ts'), "console.log('fixture product check passed');\n", 'utf8');
    writeFileSync(path.join(f.project, 'kaiwu.project.json'), JSON.stringify({
      schema: 'kaiwu.project/1',
      metadata: { 'kaiwu.product': { maturity: 'prototype', role: '新声明角色' } },
    }), 'utf8');
    writeFileSync(path.join(f.project, 'project.config.json'), JSON.stringify({ maturity: 'release', role: '旧声明角色' }), 'utf8');
    f.writeConfig([{ id: 'product/example', kind: 'product', path: f.project }]);
    const listed = f.run();
    assert.equal(listed.status, 0, listed.stderr || listed.stdout);
    assert.match(listed.stdout, /product\s+prototype\s+新声明角色/);
    assert.doesNotMatch(listed.stdout, /release/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('仅有旧 project.config.json 时只读回退并给出 legacy 提示', () => {
  const f = fixture();
  try {
    writeFileSync(path.join(f.project, 'project.config.json'), JSON.stringify({ maturity: 'prototype', role: '旧角色' }), 'utf8');
    f.writeConfig([{ id: 'product/example', kind: 'product', path: f.project }]);
    const listed = f.run();
    assert.equal(listed.status, 0, listed.stderr || listed.stdout);
    assert.match(listed.stdout, /prototype\s+旧角色/);
    assert.match(listed.stdout, /旧 project\.config\.json（只读兼容诊断）/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});
