import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { buildPlatformModelGraph, mergeSidecarRealizations } from '../graph.ts';
import { collectRealizationCatalog } from '../../tools/discover-model-realizations.ts';
import { applyTargetSwitch } from '../../tools/switch-target.ts';
import { TargetSwitchError, CONTROLLED_FILE_MARKER } from '../registry/switch.ts';
import { realizationGraphRef } from '../registry/index.ts';
import { modelRefKey, validateModelGraph } from '../shared/index.ts';
import type { ModelRealizationEntry, TargetConfig } from '../../public/contracts/model-system/src/index.ts';
import {
  buildPreviewCatalog,
  computeSwitchPreview,
  configsToQueryParams,
  DEFAULT_BASELINE_CONFIG,
  parseConfigsFromParams,
} from '../../modules/assets/models-switch-preview.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function hashTree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const p = path.join(d, e.name);
      const rel = path.relative(dir, p);
      if (e.isSymbolicLink()) out[rel] = `symlink:${fs.readlinkSync(p)}`;
      else if (e.isDirectory()) walk(p);
      else out[rel] = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    }
  };
  walk(dir);
  return out;
}

function tmpDir(prefix: string): string {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

test('共址 realizations.json 与全量模型图：映射既有规范 PSM 节点、无平行重复 kind、补全缺失 implements 边', () => {
  const catalog = collectRealizationCatalog(REPO_ROOT);
  assert.equal(catalog.items.length, 20);
  const graph = buildPlatformModelGraph(REPO_ROOT);
  const byKey = new Map(graph.nodes.map((n) => [modelRefKey(n.meta.ref), n]));
  const kinds = new Set(graph.nodes.map((n) => n.meta.ref.kind));
  assert.equal(kinds.has('FrameworkImplementation'), false, '不得另造 FrameworkImplementation 平行节点');
  assert.equal(kinds.has('RenderModeImplementation'), false, '不得另造 RenderModeImplementation 平行节点');

  const edgeSet = new Set(graph.edges.map((e) => `${modelRefKey(e.from)}|${e.relation}|${modelRefKey(e.to)}`));
  for (const item of catalog.items) {
    const r = item.realization;
    const ref = realizationGraphRef(item.ownerPackage, r);
    const node = byKey.get(modelRefKey(ref));
    assert.ok(node, `graph must contain canonical PSM node for ${r.slot}/${r.id}`);
    assert.equal(node!.meta.layer, 'realization');
    assert.equal(node!.meta.status, r.status, `PSM 与侧车 status 一致：${r.slot}/${r.id}`);
    assert.ok(fs.existsSync(path.join(REPO_ROOT, r.entrypoint)), `entrypoint 存在：${r.entrypoint}`);
    for (const spec of r.implements) {
      assert.ok(edgeSet.has(`${modelRefKey(ref)}|implements|${spec}`), `implements 边存在：${r.slot}/${r.id} -> ${spec}`);
    }
  }
});

test('mergeSidecarRealizations 幂等、支持仅侧车能力自动入图、过滤后能力退出，且通过严格图校验', () => {
  const graph = buildPlatformModelGraph(REPO_ROOT);
  const synthetic: ModelRealizationEntry = {
    id: 'test-sidecar-only-store',
    slot: 'storage',
    status: 'available',
    implements: ['backend/StoragePort/record-store'],
    entrypoint: 'platform/backend/adapters/file-store/src/file-store.ts',
    summary: '测试用仅侧车声明的合成存储',
  };
  const item = { ownerPackage: 'test-fixture-only', entry: synthetic };
  const once = mergeSidecarRealizations(graph, [item]);
  const twice = mergeSidecarRealizations(once, [item]);
  assert.deepEqual(twice, once, '重复合入完全幂等');
  const ref = realizationGraphRef(item.ownerPackage, synthetic);
  assert.ok(once.nodes.some((n) => modelRefKey(n.meta.ref) === modelRefKey(ref)), '侧车补充节点进入图');

  // 真实构建每次从领域片段重建 baseGraph 再合入当前侧车目录：侧车文件删除后，重新构建得到的 baseGraph 不再并入该节点
  const rebuiltWithout = mergeSidecarRealizations(graph, []);
  assert.equal(rebuiltWithout.nodes.some((n) => modelRefKey(n.meta.ref) === modelRefKey(ref)), false, '侧车移除后重建图不再包含该补充节点');
  assert.deepEqual(rebuiltWithout, graph, '不传入额外侧车即保持原图不变');

  const diags = validateModelGraph(once, { strictReferences: true }).filter((d) => d.severity === 'error');
  assert.deepEqual(diags, []);
});

test('预览页与真实落盘执行器共用 APP_SHAPES 组合校验：同一冲突配置两边都拦截且零写入', () => {
  const realSidecars = collectRealizationCatalog(REPO_ROOT).items.map((i) => i.realization);
  const graph = buildPlatformModelGraph(REPO_ROOT);
  const previewCatalog = buildPreviewCatalog(realSidecars);
  assert.equal(previewCatalog.length, 13, '预览目录覆盖 5 个维度的 13 个真实侧车实现');

  const conflictTarget: TargetConfig = { schema: 'kaiwu.target-config/1', renderMode: 'static', host: 'node-http' };
  const preview = computeSwitchPreview(DEFAULT_BASELINE_CONFIG, conflictTarget, previewCatalog, graph);
  assert.equal(preview.ok, false);
  assert.equal(preview.status, 'blocked');
  assert.equal(preview.planItems.length, 0);
  assert.deepEqual(preview.selectedLabels, {});
  assert.ok(preview.friendlyIssues.some((i) => i.title.includes('组合形态')));

  const projDir = tmpDir('kaiwu-preview-parity-');
  try {
    applyTargetSwitch({ projectDir: projDir, repoRoot: REPO_ROOT, targetConfig: { ...DEFAULT_BASELINE_CONFIG, host: 'node-http' } });
    const before = hashTree(projDir);
    assert.throws(
      () => applyTargetSwitch({ projectDir: projDir, repoRoot: REPO_ROOT, targetConfig: conflictTarget }),
      (err: unknown) => err instanceof TargetSwitchError && err.code === 'TARGET_CONFIG_INVALID',
    );
    assert.deepEqual(hashTree(projDir), before, '落盘引擎拒绝同一冲突组合且零写入');

    // 同维度合法组合在预览页也 ready，且 PlanItem targetRef 为真实全量图里的规范节点
    const validTarget: TargetConfig = { ...DEFAULT_BASELINE_CONFIG, renderMode: 'static', host: 'static-export' };
    const validPreview = computeSwitchPreview(DEFAULT_BASELINE_CONFIG, validTarget, previewCatalog, graph);
    assert.equal(validPreview.status, 'ready');
    assert.equal(validPreview.planItems.length, 2);
    const graphKeys = new Set(graph.nodes.map((n) => modelRefKey(n.meta.ref)));
    for (const p of validPreview.planItems) assert.ok(graphKeys.has(modelRefKey(p.targetRef)));
  } finally {
    fs.rmSync(projDir, { recursive: true, force: true });
  }
});

test('host URL 参数含「自动匹配」清除往返一致；浏览器打包预览模块零 node 依赖', async () => {
  const b: TargetConfig = { ...DEFAULT_BASELINE_CONFIG, host: 'node-http' };
  const t: TargetConfig = { schema: 'kaiwu.target-config/1', framework: 'vue', renderMode: 'static', storage: 'sqlite-store', deployTarget: 'cloudflare', host: 'static-export' };
  const qs = configsToQueryParams(b, t);
  assert.equal(qs['cfgHost'], 'static-export');
  assert.deepEqual(parseConfigsFromParams(qs), { baseline: b, target: t });

  const cleared = parseConfigsFromParams(configsToQueryParams(b, { schema: 'kaiwu.target-config/1', framework: 'react' }));
  assert.equal(cleared.target.host, undefined, 'cfgHost=auto 清除 host 回自动匹配');

  const bundle = await esbuild.build({
    entryPoints: [path.join(REPO_ROOT, 'platform/modules/assets/models-switch-preview.ts')],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    write: false,
    metafile: true,
  });
  const imports = Object.values(bundle.metafile.outputs).flatMap((o) => o.imports.map((i) => i.path));
  assert.deepEqual(imports.filter((p) => p.startsWith('node:')), [], '浏览器包不得包含 node:* 模块');
});

test('switch-target 落盘安全加固：符号链接（含悬空）、非受控标记文件拒绝覆盖、A→B→A 与 manifest 哈希一致', () => {
  const cfgA: TargetConfig = { schema: 'kaiwu.target-config/1', framework: 'react', renderMode: 'ssr', storage: 'file-store', host: 'node-http' };
  const cfgB: TargetConfig = { schema: 'kaiwu.target-config/1', framework: 'vue', renderMode: 'csr', storage: 'sqlite-store', host: 'node-http' };

  // 1. 正常 A→B→A + manifest sha256 与实际磁盘一致 + 无残留 tmp 文件
  const happy = tmpDir('kaiwu-e2e-happy-');
  try {
    fs.mkdirSync(path.join(happy, 'src/business'), { recursive: true });
    fs.writeFileSync(path.join(happy, 'src/business/order.ts'), 'export const v = 1;\n');
    applyTargetSwitch({ projectDir: happy, repoRoot: REPO_ROOT, targetConfig: cfgA });
    const hA = hashTree(path.join(happy, '.kaiwu/generated'));
    const biz = hashTree(path.join(happy, 'src'));
    applyTargetSwitch({ projectDir: happy, repoRoot: REPO_ROOT, targetConfig: cfgB });
    applyTargetSwitch({ projectDir: happy, repoRoot: REPO_ROOT, targetConfig: cfgA });
    assert.deepEqual(hashTree(path.join(happy, '.kaiwu/generated')), hA);
    assert.deepEqual(hashTree(path.join(happy, 'src')), biz, '手写业务目录哈希全程不变');
    const manifest = JSON.parse(fs.readFileSync(path.join(happy, '.kaiwu/model-controlled-manifest.json'), 'utf8')) as { files: { path: string; sha256: string }[] };
    for (const f of manifest.files) {
      const content = fs.readFileSync(path.join(happy, f.path), 'utf8');
      assert.equal(crypto.createHash('sha256').update(content, 'utf8').digest('hex'), f.sha256);
    }
    const allFiles = Object.keys(hashTree(happy));
    assert.equal(allFiles.some((f) => f.endsWith('.tmp')), false, '落盘后无临时文件残留');
  } finally {
    fs.rmSync(happy, { recursive: true, force: true });
  }

  // 2. 受控目录是符号链接指向业务目录 -> 拒绝且业务目录不被写入
  const symProj = tmpDir('kaiwu-e2e-sym-');
  try {
    fs.mkdirSync(path.join(symProj, '.kaiwu'), { recursive: true });
    fs.mkdirSync(path.join(symProj, 'src/business'), { recursive: true });
    fs.writeFileSync(path.join(symProj, 'src/business/keep.ts'), '// keep business\n');
    fs.symlinkSync(path.join(symProj, 'src/business'), path.join(symProj, '.kaiwu/generated'), 'dir');
    const before = hashTree(symProj);
    assert.throws(
      () => applyTargetSwitch({ projectDir: symProj, repoRoot: REPO_ROOT, targetConfig: cfgA }),
      (err: unknown) => err instanceof TargetSwitchError && err.code === 'CONTROLLED_PATH_FORBIDDEN',
    );
    assert.deepEqual(hashTree(symProj), before);
    assert.deepEqual(fs.readdirSync(path.join(symProj, 'src/business')), ['keep.ts']);
  } finally {
    fs.rmSync(symProj, { recursive: true, force: true });
  }

  // 3. 悬空符号链接指向项目外路径 -> 拒绝且不创建外部文件
  const outside = tmpDir('kaiwu-e2e-outside-');
  const danglingProj = tmpDir('kaiwu-e2e-dangling-');
  try {
    fs.mkdirSync(path.join(danglingProj, '.kaiwu/generated'), { recursive: true });
    const outsideTarget = path.join(outside, 'pwn.ts');
    fs.symlinkSync(outsideTarget, path.join(danglingProj, '.kaiwu/generated/entry.ts'));
    assert.throws(
      () => applyTargetSwitch({ projectDir: danglingProj, repoRoot: REPO_ROOT, targetConfig: cfgA }),
      (err: unknown) => err instanceof TargetSwitchError && err.code === 'CONTROLLED_PATH_FORBIDDEN',
    );
    assert.equal(fs.existsSync(outsideTarget), false, '绝不顺着悬空符号链接在目录外创建文件');
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
    fs.rmSync(danglingProj, { recursive: true, force: true });
  }

  // 4. 受控目录下预先存在无首行标记的人工同名文件 -> 拒绝覆盖
  const manualProj = tmpDir('kaiwu-e2e-manual-');
  try {
    fs.mkdirSync(path.join(manualProj, '.kaiwu/generated'), { recursive: true });
    const manualView = path.join(manualProj, '.kaiwu/generated/view.ts');
    fs.writeFileSync(manualView, 'export const myOwnView = 123;\n');
    const before = hashTree(manualProj);
    assert.throws(
      () => applyTargetSwitch({ projectDir: manualProj, repoRoot: REPO_ROOT, targetConfig: cfgA }),
      (err: unknown) => err instanceof TargetSwitchError && err.code === 'CONTROLLED_PATH_FORBIDDEN',
    );
    assert.deepEqual(hashTree(manualProj), before, '人工文件不被覆盖，manifest 也不落盘');
    // 首次正常落盘后篡改受控文件（保留首行标记但内容哈希偏离 manifest）-> CONTROLLED_FILE_MODIFIED 拒绝覆盖
    const ownedProj = tmpDir('kaiwu-e2e-owned-');
    try {
      applyTargetSwitch({ projectDir: ownedProj, repoRoot: REPO_ROOT, targetConfig: cfgA });
      const viewAbs = path.join(ownedProj, '.kaiwu/generated/view.ts');
      fs.writeFileSync(viewAbs, `${CONTROLLED_FILE_MARKER}\nexport const userEdited = 42;\n`);
      const beforeTamper = hashTree(ownedProj);
      assert.throws(
        () => applyTargetSwitch({ projectDir: ownedProj, repoRoot: REPO_ROOT, targetConfig: cfgB }),
        (err: unknown) => err instanceof TargetSwitchError && err.code === 'CONTROLLED_FILE_MODIFIED',
      );
      assert.deepEqual(hashTree(ownedProj), beforeTamper, '人工改过的受控文件不被覆盖，其它文件也零写入');
    } finally {
      fs.rmSync(ownedProj, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(manualProj, { recursive: true, force: true });
  }
});
