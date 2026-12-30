import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEPENDENCY_ROOT,
  LOCK_FILE,
  dependencyPath,
  installDependency,
  listDependencies,
  verifyDependencies,
} from '../platform-deps.ts';

function workspace(): string {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kw-deps-')));
}

test('平台依赖落在 deps/ 固定位置，锁文件记版本与逐文件摘要', () => {
  const project = workspace();
  const source = workspace();
  try {
    fs.mkdirSync(path.join(source, 'exec'), { recursive: true });
    fs.writeFileSync(path.join(source, 'exec', 'host.js'), 'export const host = 1;\n');
    fs.writeFileSync(path.join(source, 'runtime-manifest.json'), '{}\n');

    const entry = installDependency({
      projectDir: project,
      name: 'app-runtime',
      kind: 'app-runtime',
      version: '1.2.0',
      sourceDir: source,
    });

    // 位置只由类别 + 版本决定，与分发渠道无关。
    assert.equal(entry.path, `${DEPENDENCY_ROOT}/app-runtime/1.2.0`);
    assert.ok(fs.existsSync(path.join(project, DEPENDENCY_ROOT, 'app-runtime', '1.2.0', 'exec', 'host.js')));

    const lock = JSON.parse(fs.readFileSync(path.join(project, LOCK_FILE), 'utf8')) as {
      schema: string;
      dependencies: Array<{ name: string; version: string; files: Array<{ path: string; sha256: string }> }>;
    };
    assert.equal(lock.schema, 'kaiwu.platform-deps/1');
    assert.equal(lock.dependencies.length, 1);
    const first = lock.dependencies[0]!;
    assert.equal(first.version, '1.2.0');
    assert.equal(first.files.length, 2);
    assert.match(first.files[0]!.sha256, /^[0-9a-f]{64}$/);

    assert.deepEqual(verifyDependencies(project), { ok: true, problems: [] });
    const listed = listDependencies(project);
    assert.equal(listed.length, 1);
    const only = listed[0]!;
    assert.equal(only.kind, 'app-runtime');
    assert.equal(only.files, 2);
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
    fs.rmSync(source, { recursive: true, force: true });
  }
});

test('资产依赖按资产 id 分层，篡改与夹带都被指出来', () => {
  const project = workspace();
  const source = workspace();
  try {
    fs.writeFileSync(path.join(source, 'button.js'), 'x\n');
    installDependency({ projectDir: project, name: 'button', kind: 'assets', version: '0.5.0', sourceDir: source });
    assert.equal(dependencyPath('assets', 'button', '0.5.0'), `${DEPENDENCY_ROOT}/assets/button/0.5.0`);

    const target = path.join(project, DEPENDENCY_ROOT, 'assets', 'button', '0.5.0', 'button.js');
    fs.writeFileSync(target, 'tampered\n');
    assert.deepEqual(verifyDependencies(project).problems, [`摘要不一致：${DEPENDENCY_ROOT}/assets/button/0.5.0/button.js`]);

    fs.writeFileSync(target, 'x\n');
    fs.writeFileSync(path.join(path.dirname(target), 'stray.js'), 'y\n');
    assert.deepEqual(verifyDependencies(project).problems, [`多出文件：${DEPENDENCY_ROOT}/assets/button/0.5.0/stray.js`]);
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
    fs.rmSync(source, { recursive: true, force: true });
  }
});

test('契约依赖按名称分目录互不覆盖，子路径稳定镜像在产品 imports 下可被 Node 直接解析', () => {
  const project = workspace();
  const storageSrc = path.resolve(fileURLToPath(new URL('../../../platform/public/contracts/storage-port', import.meta.url)));
  try {
    const first = installDependency({ projectDir: project, name: 'storage-port', kind: 'contracts', version: '1.0.0', sourceDir: storageSrc });
    const second = installDependency({ projectDir: project, name: 'storage-port-alt', kind: 'contracts', version: '1.0.0', sourceDir: storageSrc });
    assert.equal(first.path, `${DEPENDENCY_ROOT}/contracts/storage-port/1.0.0`);
    assert.equal(second.path, `${DEPENDENCY_ROOT}/contracts/storage-port-alt/1.0.0`);

    const mirror = path.join(project, DEPENDENCY_ROOT, 'contracts', 'storage-port', 'records.ts');
    assert.equal(fs.existsSync(mirror), true);
    assert.ok(fs.readFileSync(mirror, 'utf8').includes('./1.0.0/src/records.ts'));
    assert.deepEqual(verifyDependencies(project), { ok: true, problems: [] });

    // 装进产品的适配器源码引用 #kaiwu/storage-port/records：按产品根 package.json 的 imports 解析到 deps/contracts。
    const consumer = path.join(project, 'consumer.ts');
    fs.writeFileSync(consumer, `import { assertCollection } from '#kaiwu/storage-port/records';\nexport const ok = () => { assertCollection('users'); return true; };\n`);
    fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({
      type: 'module',
      imports: { '#kaiwu/storage-port/*': './deps/contracts/storage-port/*.ts' },
    }));
    const out = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', `const m = await import(${JSON.stringify(consumer)}); console.log(m.ok());`],
      { cwd: project, encoding: 'utf8' },
    );
    assert.equal(out.trim(), 'true');

    // 重装同名契约时旧版本目录被清理，不残留过期子路径。
    installDependency({ projectDir: project, name: 'storage-port', kind: 'contracts', version: '1.0.1', sourceDir: storageSrc });
    assert.equal(fs.existsSync(path.join(project, DEPENDENCY_ROOT, 'contracts', 'storage-port', '1.0.0')), false);
    assert.deepEqual(verifyDependencies(project), { ok: true, problems: [] });
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});
