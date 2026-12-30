import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RUNTIME_ANCHOR, buildRuntimeBundle, runtimeFiles, runtimeLayer, verifyRuntimeBundle } from '../runtime-bundle.ts';
import { dependencyClosure } from '../test-scope.ts';

const ENTRY_POINTS = ['platform/app/host.ts', 'platform/app/app-context.ts', 'platform/app/clients/react/app.ts'];

test('运行时资源闭包：入口的依赖闭包全部在清单内，产物与清单一致', () => {
  const files = new Set(runtimeFiles());
  for (const entry of ENTRY_POINTS) {
    const missing = [...dependencyClosure(entry)].filter((file) => !files.has(file));
    assert.deepEqual(missing, [], `${entry} 的依赖没有随运行时交付：${missing.join(', ')}`);
  }
  // 平台自身的服务端入口不进产品运行时：它带工作区与 Studio 装配。
  assert.ok(!files.has('platform/app/hosts/node-http/server.ts'));
  assert.ok(![...files].some((file) => file.endsWith('.test.ts')), '测试不属于运行时闭包');
});

test('运行时资源打包：产物可校验，多一个文件也会被指出来', () => {
  const out = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kw-runtime-')));
  try {
    const built = buildRuntimeBundle({ out });
    assert.ok(built.manifest.files.length > 100, '运行时闭包数量异常：' + built.manifest.files.length);
    assert.equal(built.manifest.schema, 'kaiwu.app-runtime-manifest/1');
    assert.match(built.manifest.version, /^\d+\.\d+\.\d+$/);
    assert.deepEqual(verifyRuntimeBundle(out), { ok: true, problems: [] });
    // 落盘分两层：与语言无关的资源、要 JS 运行时的执行代码，都要有，且计数与文件一致。
    assert.ok(built.manifest.layers.asset.files > 100, '资源层数量异常');
    assert.ok(built.manifest.layers.exec.files > 10, '执行层数量异常');
    const counted = built.manifest.files.filter((file) => file.layer === 'asset').length;
    assert.equal(built.manifest.layers.asset.files, counted);
    assert.equal(runtimeLayer('platform/public/contracts/x.json'), 'asset');
    assert.equal(runtimeLayer('platform/frontend/icons/svg-icons/appearance/svg/a.svg'), 'asset');
    assert.equal(runtimeLayer('platform/app/host.ts'), 'exec');
    // 产物本身就是一个可安装的包：产品写依赖，不拷源码（D6）。
    const pkg = JSON.parse(fs.readFileSync(path.join(out, 'package.json'), 'utf8')) as {
      name: string;
      version: string;
      type: string;
      exports: Record<string, string>;
      kaiwu: { anchor: string };
    };
    assert.equal(pkg.name, '@kaiwu/app-runtime');
    assert.equal(pkg.version, built.manifest.version);
    assert.equal(pkg.type, 'module');
    assert.equal(pkg.exports['./host'], './platform/app/host.ts');
    assert.equal(pkg.exports['./*'], './*');
    // 锚点是产品侧的固定位置，不随包管理器或运行时变化（ADR-0079）。
    assert.equal(pkg.kaiwu.anchor, RUNTIME_ANCHOR);
    assert.equal(RUNTIME_ANCHOR, 'deps/app-runtime');
    fs.writeFileSync(path.join(out, 'stray.txt'), 'x');
    assert.deepEqual(verifyRuntimeBundle(out).problems, ['多出文件：stray.txt']);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
