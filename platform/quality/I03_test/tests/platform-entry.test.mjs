// 系统门面契约测试（ADR-0048）：8 个 runtime+production 系统经 #platform/<system> 统一按层命名空间导出，
// 每个命名空间与该层 #层码 正门是同一份实现；experimental 与 tooling 系统不开门面（无影子入口）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'platform/governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
const systems = catalog.entities.filter((e) => e.kind === 'System');
const components = catalog.entities.filter((e) => e.kind === 'Component');
const facadeSystems = systems.filter((s) => s.metadata.annotations?.['kaiwu.dev/system-entry']);

function layerModules(sysName) {
  return components
    .filter((c) => c.spec.system === sysName)
    .map((c) => ({ layer: c.spec.layer, file: path.join(ROOT, c.spec.path, 'src/index.mjs') }))
    .filter((x) => fs.existsSync(x.file));
}

function sameModule(ns, mod) {
  const a = Object.keys(ns).sort();
  const b = Object.keys(mod).sort();
  if (a.join('\u0000') !== b.join('\u0000')) return false;
  return a.every((k) => ns[k] === mod[k]);
}

function facadeKeys(facade) {
  return Object.keys(facade).filter((k) => k !== 'default');
}

test('系统门面清单与策略一致：8 个 runtime+production 系统，其余不开门面', () => {
  const names = facadeSystems.map((s) => s.metadata.name).sort();
  assert.deepEqual(names, ['app-shell', 'contracts', 'cross-cutting', 'data', 'design-system', 'host', 'iam', 'resource-engine']);
  for (const s of systems) {
    const should = s.spec.consumption === 'runtime' && s.spec.lifecycle === 'production';
    assert.equal(Boolean(s.metadata.annotations?.['kaiwu.dev/system-entry']), should, `${s.metadata.name} 门面注解应符合策略`);
  }
});

for (const sys of facadeSystems) {
  test(`${sys.metadata.name} 系统门面：按层命名空间导出，与各层正门同一实现且无额外导出`, async () => {
    const facade = await import(`#platform/${sys.metadata.name}`);
    const layers = layerModules(sys.metadata.name);
    assert.ok(layers.length > 0, `${sys.metadata.name} 应有运行层`);
    assert.equal(facadeKeys(facade).length, layers.length, `${sys.metadata.name} 命名空间数量应与运行层数一致`);
    for (const { layer, file } of layers) {
      const mod = await import(pathToFileURL(file).href);
      const hit = Object.entries(facade).filter(([, ns]) => ns && typeof ns === 'object' && sameModule(ns, mod));
      assert.equal(hit.length, 1, `${layer} 应恰有一个同实现命名空间`);
    }
    for (const [key, val] of Object.entries(facade)) {
      assert.ok(val && typeof val === 'object', `${sys.metadata.name}.${key} 应是命名空间对象`);
    }
  });
}

test('未开门面的系统被 Node 原生拒绝（实验性/工具型系统无影子门面）', () => {
  for (const name of ['client-runtime', 'integration', 'ai-platform', 'quality', 'governance', 'delivery', 'developer-portal']) {
    assert.throws(() => import.meta.resolve(`#platform/${name}`), /ERR_PACKAGE_IMPORT_NOT_DEFINED|Cannot find/, `#platform/${name} 不应存在`);
  }
});