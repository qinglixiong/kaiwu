import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import * as React from 'react';
import { h as vueH } from 'vue';
import * as esbuild from 'esbuild';
import { reactAppRenderer } from '../../app/renderers/react/app-renderer.ts';
import { vueAppRenderer } from '../../app/renderers/vue/app-renderer.ts';
import {
  runNodeStoragePortConformance,
  runStoragePortConformance,
  createBrowserConformanceEnvironment,
} from '../../public/contracts/storage-port/src/index.ts';
import type { RecordStore, StoreOptions, WebStorageLike } from '../../public/contracts/storage-port/src/index.ts';
import { applyTargetSwitch, sha256Text } from '../switch-target.ts';
import { TargetSwitchError } from '../../model/registry/switch.ts';
import {
  CONTROLLED_DIR,
  CONTROLLED_FILE_MARKER,
  CONTROLLED_MANIFEST_REL_PATH,
} from '../../model/registry/switch.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ESM_REQUIRE_BANNER = "import { createRequire as __kaiwuRequire } from 'node:module'; const require = __kaiwuRequire(import.meta.url);";

interface Harness {
  readonly root: string;
  readonly projectDir: string;
  readonly bundleDir: string;
}

function makeHarness(): Harness {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-switch-e2e-'));
  const projectDir = path.join(root, 'project');
  const bundleDir = path.join(root, 'bundles');
  fs.mkdirSync(path.join(projectDir, 'src/business'), { recursive: true });
  fs.mkdirSync(path.join(projectDir, 'src/domain'), { recursive: true });
  fs.mkdirSync(bundleDir, { recursive: true });
  fs.symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(projectDir, 'node_modules'), 'dir');
  fs.writeFileSync(path.join(projectDir, 'src/business/pricing.ts'), 'export const price = 120;\n', 'utf8');
  fs.writeFileSync(path.join(projectDir, 'src/domain/order.ts'), 'export const currency = "CNY";\n', 'utf8');
  return { root, projectDir, bundleDir };
}

function cleanup(h: Harness): void {
  fs.rmSync(h.root, { recursive: true, force: true });
}

/** 全目录（含未受控文件与隐藏文件）相对路径 → sha256 快照。 */
function snapshotDir(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (current: string): void => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(current, entry.name);
      const rel = path.relative(dir, full).split(path.sep).join('/');
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) out[rel] = sha256Text(fs.readFileSync(full, 'utf8'));
    }
  };
  walk(dir);
  return out;
}

function assertNonControlledUnchanged(before: Record<string, string>, after: Record<string, string>): void {
  for (const [rel, hash] of Object.entries(before)) {
    if (rel.startsWith(`${CONTROLLED_DIR}/`) || rel === CONTROLLED_MANIFEST_REL_PATH || rel.startsWith('deps/') || rel === 'kaiwu.deps.lock.json') continue;
    assert.equal(after[rel], hash, `non-controlled file changed: ${rel}`);
  }
  for (const rel of Object.keys(after)) {
    assert.ok(before[rel] !== undefined || rel.startsWith(`${CONTROLLED_DIR}/`) || rel === CONTROLLED_MANIFEST_REL_PATH || rel.startsWith('deps/') || rel === 'kaiwu.deps.lock.json', `unexpected new non-controlled file: ${rel}`);
  }
}

let bundleSeq = 0;
async function loadBundledModule(projectDir: string, bundleDir: string, relEntry: string, tag: string): Promise<Record<string, unknown>> {
  bundleSeq += 1;
  const outfile = path.join(bundleDir, `${tag}-${bundleSeq}.mjs`);
  await esbuild.build({
    entryPoints: [path.join(projectDir, relEntry)],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    nodePaths: [path.join(REPO_ROOT, 'node_modules')],
    banner: { js: ESM_REQUIRE_BANNER },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href) as Promise<Record<string, unknown>>;
}

function assertControlledManifestConsistent(h: Harness): void {
  const manifestAbs = path.join(h.projectDir, CONTROLLED_MANIFEST_REL_PATH);
  assert.ok(fs.existsSync(manifestAbs), 'controlled manifest must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestAbs, 'utf8')) as { schema: string; files: { path: string; sha256: string }[] };
  assert.equal(manifest.schema, 'kaiwu.model-controlled/1');
  assert.ok(manifest.files.length >= 4);
  for (const f of manifest.files) {
    const content = fs.readFileSync(path.join(h.projectDir, f.path), 'utf8');
    assert.ok(content.startsWith(`${CONTROLLED_FILE_MARKER}\n`), `${f.path} marker`);
    assert.equal(sha256Text(content), f.sha256, `${f.path} manifest sha256`);
  }
}

const CONFIG_A = {
  schema: 'kaiwu.target-config/1',
  framework: 'react',
  renderMode: 'ssr',
  host: 'node-http',
  client: 'react',
  storage: 'file-store',
  shellAdapter: 'native',
};

const CONFIG_B = {
  schema: 'kaiwu.target-config/1',
  framework: 'vue',
  renderMode: 'static',
  host: 'static-export',
  client: 'vue',
  storage: 'sqlite-store',
  shellAdapter: 'native',
};

test('switch react/ssr/file-store -> vue/static/sqlite-store -> back keeps business hashes and A files byte-identical, with real render + TCK', async () => {
  const h = makeHarness();
  try {
    // 初始业务文件哈希（用户在切换前由外部 AI 编写）
    const businessInitial = snapshotDir(h.projectDir);

    // A: React SSR + file-store
    const ra1 = applyTargetSwitch({ projectDir: h.projectDir, targetConfig: CONFIG_A });
    assert.equal(ra1.ok, true);
    assert.equal(ra1.writtenPaths.length, 8);
    assertControlledManifestConsistent(h);
    const aFiles = new Map<string, string>();
    for (const f of ra1.manifest.files) {
      aFiles.set(f.path, fs.readFileSync(path.join(h.projectDir, f.path), 'utf8'));
    }
    const snapAfterA = snapshotDir(h.projectDir);

    const entryA1 = await loadBundledModule(h.projectDir, h.bundleDir, `${CONTROLLED_DIR}/entry.ts`, 'entry-a1') as {
      renderTargetPage(opts?: { title?: string; body?: string }): Promise<string>;
      renderTargetDocument(opts?: { title?: string; body?: string }): Promise<string>;
    };
    const htmlA = await entryA1.renderTargetPage({ title: '切换验证', body: '业务预览' });
    const expectedReact = reactAppRenderer.render(React.createElement(
      'section',
      { className: 'kw-target-preview', 'data-framework': 'react', 'data-render-mode': 'ssr' },
      React.createElement('h1', { className: 'kw-target-title' }, '切换验证'),
      React.createElement('p', { className: 'kw-target-body' }, '业务预览'),
    ));
    assert.equal(htmlA, expectedReact, 'React output must match real react-dom/server renderer');
    const docA = await entryA1.renderTargetDocument({ title: '切换验证', body: '业务预览' });
    assert.ok(docA.includes(htmlA), 'ssr document must include first-screen page markup');

    const storageA = await loadBundledModule(h.projectDir, h.bundleDir, `${CONTROLLED_DIR}/storage.ts`, 'storage-a') as {
      storageAdapterId: string;
      createTargetStorage(opts: Partial<StoreOptions> & Record<string, unknown>): RecordStore;
    };
    assert.equal(storageA.storageAdapterId, 'file-store');
    const reportA = runNodeStoragePortConformance('file-store', (opts) => storageA.createTargetStorage({ ...opts }));
    assert.equal(reportA.ok, true, JSON.stringify(reportA.checks.filter((c) => !c.ok)));
    assert.equal(reportA.failed, 0);

    // 外部 AI 在 A 与 B 之间继续改业务代码；切换器绝不能碰或回滚它
    const editedPricing = 'export const price = 128; // edited by external AI after switch A\n';
    fs.writeFileSync(path.join(h.projectDir, 'src/business/pricing.ts'), editedPricing, 'utf8');
    const snapBeforeB = snapshotDir(h.projectDir);
    assert.notEqual(snapBeforeB['src/business/pricing.ts'], businessInitial['src/business/pricing.ts']);

    // B: Vue static + sqlite-store
    const rb = applyTargetSwitch({ projectDir: h.projectDir, targetConfig: CONFIG_B });
    assert.equal(rb.ok, true);
    assertControlledManifestConsistent(h);
    const snapAfterB = snapshotDir(h.projectDir);
    assertNonControlledUnchanged(snapBeforeB, snapAfterB);

    const entryB = await loadBundledModule(h.projectDir, h.bundleDir, `${CONTROLLED_DIR}/entry.ts`, 'entry-b') as {
      renderTargetPage(opts?: { title?: string; body?: string }): Promise<string>;
      renderTargetDocument(opts?: { title?: string; body?: string }): Promise<string>;
    };
    const htmlB = await entryB.renderTargetPage({ title: '切换验证', body: '业务预览' });
    const expectedVue = String(await vueAppRenderer.render(vueH(
      'section',
      { class: 'kw-target-preview', 'data-framework': 'vue', 'data-render-mode': 'static' },
      [vueH('h1', { class: 'kw-target-title' }, '切换验证'), vueH('p', { class: 'kw-target-body' }, '业务预览')],
    )));
    assert.equal(htmlB, expectedVue, 'Vue output must match real vue/server-renderer renderer');
    assert.notEqual(htmlB, htmlA);
    const docB = await entryB.renderTargetDocument({ title: '切换验证', body: '业务预览' });
    assert.ok(docB.includes(htmlB), 'static document must include page markup');

    const storageB = await loadBundledModule(h.projectDir, h.bundleDir, `${CONTROLLED_DIR}/storage.ts`, 'storage-b') as {
      storageAdapterId: string;
      createTargetStorage(opts: Partial<StoreOptions> & Record<string, unknown>): RecordStore;
    };
    assert.equal(storageB.storageAdapterId, 'sqlite-store');
    const reportB = runNodeStoragePortConformance('sqlite-store', (opts) => storageB.createTargetStorage({ ...opts }));
    assert.equal(reportB.ok, true, JSON.stringify(reportB.checks.filter((c) => !c.ok)));
    assert.equal(reportB.failed, 0);
    assert.ok(fs.existsSync(path.join(h.projectDir, '.kaiwu/generated/storage.ts')), 'storage file still under controlled prefix');

    // B -> A 往返：受控文件逐字节回到首轮 A
    const ra2 = applyTargetSwitch({ projectDir: h.projectDir, targetConfig: CONFIG_A });
    assert.equal(ra2.ok, true);
    assert.equal(ra2.writtenPaths.length + ra2.unchangedPaths.length, 8);
    for (const [rel, content] of aFiles) {
      const buf = fs.readFileSync(path.join(h.projectDir, rel), 'utf8');
      assert.equal(buf, content, `roundtrip byte mismatch for ${rel}`);
    }
    assert.deepEqual(ra2.manifest.files.map((f) => f.path).sort(), [...aFiles.keys()].sort());
    const snapAfterA2 = snapshotDir(h.projectDir);
    assert.equal(snapAfterA2['src/business/pricing.ts'], snapBeforeB['src/business/pricing.ts']);
    assert.equal(snapAfterA2['src/domain/order.ts'], snapAfterA['src/domain/order.ts']);
  } finally {
    cleanup(h);
  }
});

test('csr + web-store switch renders mount-only document and passes browser storage TCK', async () => {
  const h = makeHarness();
  try {
    const cfgC = {
      schema: 'kaiwu.target-config/1',
      framework: 'vue',
      renderMode: 'csr',
      host: 'node-http',
      client: 'vue',
      storage: 'web-store',
    };
    applyTargetSwitch({ projectDir: h.projectDir, targetConfig: cfgC });
    assertControlledManifestConsistent(h);

    const entryC = await loadBundledModule(h.projectDir, h.bundleDir, `${CONTROLLED_DIR}/entry.ts`, 'entry-c') as {
      renderTargetDocument(opts?: { title?: string; body?: string }): Promise<string>;
    };
    const docC = await entryC.renderTargetDocument({ title: 'CSR 页面', body: '客户端挂载' });
    assert.ok(docC.includes('<div id="app" data-mount-only="true"></div>'), docC);
    assert.ok(!docC.includes('<h1'), 'csr document must not emit first-screen h1 markup');

    const storageC = await loadBundledModule(h.projectDir, h.bundleDir, `${CONTROLLED_DIR}/storage.ts`, 'storage-c') as {
      storageAdapterId: string;
      createTargetStorage(opts: Record<string, unknown>): RecordStore;
    };
    assert.equal(storageC.storageAdapterId, 'web-store');

    const map = new Map<string, string>();
    const memStorage: WebStorageLike = {
      get length() { return map.size; },
      key(index) { return [...map.keys()][index] ?? null; },
      getItem(key) { return map.get(key) ?? null; },
      setItem(key, value) { map.set(key, value); },
      removeItem(key) { map.delete(key); },
    };
    const reportC = runStoragePortConformance(
      'web-store',
      createBrowserConformanceEnvironment((opts: StoreOptions) => storageC.createTargetStorage({ ...opts, storage: memStorage }), memStorage),
    );
    assert.equal(reportC.ok, true, JSON.stringify(reportC.checks.filter((c) => !c.ok)));
    assert.equal(reportC.failed, 0);
  } finally {
    cleanup(h);
  }
});

test('reserved, unsupported app-shapes combo, unknown and invalid configs all fail with zero file writes', () => {
  const h = makeHarness();
  try {
    applyTargetSwitch({ projectDir: h.projectDir, targetConfig: CONFIG_A });
    // 未登记的文件（包括 .kaiwu/ 下其他文件与 generated 下手写文件）也绝不触碰
    fs.writeFileSync(path.join(h.projectDir, '.kaiwu/keep.json'), '{"keep":true}\n', 'utf8');
    fs.writeFileSync(path.join(h.projectDir, `${CONTROLLED_DIR}/manual-note.ts`), '// handwritten outside manifest\n', 'utf8');
    const before = snapshotDir(h.projectDir);

    const failures: { config: Record<string, unknown>; code: string }[] = [
      { config: { ...CONFIG_A, host: 'worker' }, code: 'REALIZATION_RESERVED' },
      { config: { ...CONFIG_A, shellAdapter: 'iframe' }, code: 'REALIZATION_RESERVED' },
      { config: { schema: 'kaiwu.target-config/1', framework: 'react', renderMode: 'static', host: 'node-http', client: 'react' }, code: 'TARGET_CONFIG_INVALID' },
      { config: { schema: 'kaiwu.target-config/1', framework: 'vue', client: 'react', renderMode: 'ssr', host: 'node-http' }, code: 'TARGET_CONFIG_INVALID' },
      { config: { ...CONFIG_A, framework: 'svelte-not-installed' }, code: 'REALIZATION_UNKNOWN' },
      { config: { schema: 'wrong-schema', framework: 'react' }, code: 'TARGET_CONFIG_INVALID' },
    ];
    for (const f of failures) {
      assert.throws(
        () => applyTargetSwitch({ projectDir: h.projectDir, targetConfig: f.config }),
        (err: unknown) => {
          assert.ok(err instanceof TargetSwitchError, `expected TargetSwitchError, got ${String(err)}`);
          assert.equal(err.code, f.code, `config ${JSON.stringify(f.config)}`);
          return true;
        },
      );
      assert.deepEqual(snapshotDir(h.projectDir), before, `directory changed after failed switch ${f.code}`);
    }

    // dry-run 对成功配置也保证 0 落盘
    const dry = applyTargetSwitch({ projectDir: h.projectDir, targetConfig: CONFIG_B, dryRun: true });
    assert.equal(dry.dryRun, true);
    assert.deepEqual(snapshotDir(h.projectDir), before, 'dry-run must not touch any file');
  } finally {
    cleanup(h);
  }
});

test('CLI switch-target.ts executes real switches, supports --dry-run, and exits 1 with structured code on reserved selection', () => {
  const h = makeHarness();
  try {
    const cliPath = path.join(REPO_ROOT, 'platform/tools/switch-target.ts');
    const writeConfig = (name: string, cfg: Record<string, unknown>): string => {
      const p = path.join(h.root, name);
      fs.writeFileSync(p, JSON.stringify(cfg), 'utf8');
      return p;
    };
    const cfgBPath = writeConfig('cfg-b.json', CONFIG_B);
    const dry = spawnSync(process.execPath, [cliPath, '--project', h.projectDir, '--config', cfgBPath, '--dry-run'], { encoding: 'utf8' });
    assert.equal(dry.status, 0, dry.stderr);
    assert.equal((JSON.parse(dry.stdout) as { dryRun: boolean }).dryRun, true);
    assert.ok(!fs.existsSync(path.join(h.projectDir, CONTROLLED_MANIFEST_REL_PATH)), 'dry-run CLI wrote manifest');

    const runB = spawnSync(process.execPath, [cliPath, '--project', h.projectDir, '--config', cfgBPath], { encoding: 'utf8' });
    assert.equal(runB.status, 0, runB.stderr);
    assert.equal((JSON.parse(runB.stdout) as { ok: boolean }).ok, true);

    const reservedPath = writeConfig('cfg-reserved.json', { ...CONFIG_B, host: 'worker' });
    const before = snapshotDir(h.projectDir);
    const fail = spawnSync(process.execPath, [cliPath, '--project', h.projectDir, '--config', reservedPath], { encoding: 'utf8' });
    assert.equal(fail.status, 1, `expected exit 1, got ${fail.status}: ${fail.stdout}`);
    assert.equal((JSON.parse(fail.stderr) as { code: string }).code, 'REALIZATION_RESERVED');
    assert.deepEqual(snapshotDir(h.projectDir), before);
  } finally {
    cleanup(h);
  }
});

test('switch deletes only obsolete files listed in previous manifest and skips repurposed non-marker files', () => {
  const h = makeHarness();
  try {
    const first = applyTargetSwitch({ projectDir: h.projectDir, targetConfig: CONFIG_A });
    // 在旧受控清单里补登记两个将被移除的文件：一个仍是受控文件，一个已被用户改写成无标记文件
    const obsoleteOk = `${CONTROLLED_DIR}/obsolete.ts`;
    const obsoleteRepurposed = `${CONTROLLED_DIR}/repurposed.ts`;
    fs.writeFileSync(path.join(h.projectDir, obsoleteOk), `${CONTROLLED_FILE_MARKER}\nexport const old = 1;\n`, 'utf8');
    fs.writeFileSync(path.join(h.projectDir, obsoleteRepurposed), 'export const businessValue = 99; // repurposed by user\n', 'utf8');
    const patchedManifest = {
      ...first.manifest,
      files: [
        ...first.manifest.files,
        { path: obsoleteOk, sha256: sha256Text(fs.readFileSync(path.join(h.projectDir, obsoleteOk), 'utf8')) },
        { path: obsoleteRepurposed, sha256: sha256Text(fs.readFileSync(path.join(h.projectDir, obsoleteRepurposed), 'utf8')) },
      ],
    };
    fs.writeFileSync(path.join(h.projectDir, CONTROLLED_MANIFEST_REL_PATH), JSON.stringify(patchedManifest, null, 2), 'utf8');

    const second = applyTargetSwitch({ projectDir: h.projectDir, targetConfig: CONFIG_B });
    assert.deepEqual(second.deletedPaths, [obsoleteOk]);
    assert.ok(second.skippedDeletes.includes(obsoleteRepurposed));
    assert.ok(!fs.existsSync(path.join(h.projectDir, obsoleteOk)), 'registered obsolete controlled file must be deleted');
    assert.ok(fs.existsSync(path.join(h.projectDir, obsoleteRepurposed)), 'non-marker repurposed file must be preserved');
    assert.equal(fs.readFileSync(path.join(h.projectDir, 'src/business/pricing.ts'), 'utf8'), 'export const price = 120;\n');
  } finally {
    cleanup(h);
  }
});
