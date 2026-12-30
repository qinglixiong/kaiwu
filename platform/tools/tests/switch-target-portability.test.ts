import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as esbuild from 'esbuild';
import { applyTargetSwitch, recoverInterruptedSwitches } from '../switch-target.ts';
import { verifyDependencies } from '../platform-deps.ts';
import { TargetSwitchError, CONTROLLED_DIR, CONTROLLED_MANIFEST_REL_PATH } from '../../model/registry/switch.ts';
import { runNodeStoragePortConformance } from '../../public/contracts/storage-port/src/index.ts';
import type { RecordStore } from '../../public/contracts/storage-port/src/index.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const GEN = CONTROLLED_DIR;

const CFG_FULL_REACT = {
  schema: 'kaiwu.target-config/1',
  framework: 'react',
  renderMode: 'ssr',
  host: 'node-http',
  client: 'react',
  storage: 'file-store',
  shellAdapter: 'native',
  buildPreset: 'esbuild',
  deployTarget: 'cloudflare',
};

const CFG_FULL_VUE_STATIC = {
  schema: 'kaiwu.target-config/1',
  framework: 'vue',
  renderMode: 'static',
  host: 'static-export',
  client: 'vue',
  storage: 'web-store',
  shellAdapter: 'native',
  buildPreset: 'ts-node',
  deployTarget: 'cloudflare',
};

function tmpDir(prefix: string): string {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

function hashMapOfProjectFiles(dir: string, includeDeps = true): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      const rel = path.relative(dir, p).split(path.sep).join('/');
      if (rel === '.kaiwu/switch.lock' || rel.startsWith('.kaiwu/switch-recovery/')) continue;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (!includeDeps && (rel === 'deps' || rel.startsWith('deps/'))) continue;
        walk(p);
      } else if (e.isFile()) {
        if (!includeDeps && (rel.startsWith('deps/') || rel === 'kaiwu.deps.lock.json')) continue;
        out[rel] = createHash('sha256').update(fs.readFileSync(p)).digest('hex');
      }
    }
  };
  walk(dir);
  return out;
}

let bundleCounter = 0;
/** 只用项目内相对 deps 与项目自身 node_modules 打包（无 nodePaths 指向 Kaiwu 仓库，第三方 npm 包 external）。 */
async function importGenerated(projectDir: string, relEntry: string, tag: string): Promise<Record<string, unknown>> {
  bundleCounter += 1;
  const outDir = path.join(projectDir, '.test-bundles');
  fs.mkdirSync(outDir, { recursive: true });
  const outfile = path.join(outDir, `${tag}-${bundleCounter}.mjs`);
  await esbuild.build({
    absWorkingDir: projectDir,
    entryPoints: [relEntry],
    bundle: true,
    write: true,
    outfile,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href) as Promise<Record<string, unknown>>;
}

test('可移植性：安装后拷到独立目录（脱离 Kaiwu checkout）可真实构建/渲染/存储 TCK，代码零仓库绝对路径；删除 deps/app-runtime 后构建必失败', async () => {
  const originRoot = tmpDir('kaiwu-port-origin-');
  const isolatedParent = tmpDir('kaiwu-port-isolated-');
  const isolated = path.join(isolatedParent, 'standalone-product');
  try {
    applyTargetSwitch({ projectDir: originRoot, targetConfig: CFG_FULL_REACT });
    // 业务文件模拟外部项目代码
    fs.mkdirSync(path.join(originRoot, 'src'), { recursive: true });
    fs.writeFileSync(path.join(originRoot, 'src/app.ts'), 'export const productLogic = "independent";\n');

    fs.cpSync(originRoot, isolated, { recursive: true });
    // 模拟新机器：node_modules 只代表第三方 npm 依赖（代码与依赖包内绝不引用 REPO_ROOT）
    const nm = path.join(isolated, 'node_modules');
    if (fs.existsSync(nm)) fs.rmSync(nm, { force: true });
    fs.symlinkSync(path.join(REPO_ROOT, 'node_modules'), nm, 'dir');

    for (const name of ['target.ts', 'view.ts', 'entry.ts', 'storage.ts', 'client.ts', 'server.ts', 'build.ts', 'deploy.ts']) {
      const content = fs.readFileSync(path.join(isolated, GEN, name), 'utf8');
      assert.ok(!content.includes(REPO_ROOT), `${name} must not contain Kaiwu repo root`);
      assert.ok(!content.includes('/Users/') && !content.includes('/home/'), `${name} must not contain machine user paths`);
      assert.ok(content.includes('../../deps/app-runtime/entry/') || name === 'target.ts' || name === 'view.ts', `${name} uses deps anchors where modules needed`);
    }
    const lockText = fs.readFileSync(path.join(isolated, 'kaiwu.deps.lock.json'), 'utf8');
    assert.ok(!lockText.includes(REPO_ROOT), 'lock file contains no repo absolute paths');
    assert.equal(verifyDependencies(isolated).ok, true);

    // 1) 独立入口渲染（Node 下真实渲染）
    const entry = await importGenerated(isolated, `${GEN}/entry.ts`, 'entry') as {
      renderTargetDocument(opts?: { title?: string; body?: string }): Promise<string>;
      targetShellAdapter: { kind: string } | null;
      targetBindings?: unknown;
    };
    const doc = await entry.renderTargetDocument({ title: '独立部署页', body: '脱离平台仓库运行' });
    assert.ok(doc.includes('<html>') && doc.includes('<h1') && doc.includes('脱离平台仓库运行'));
    assert.equal(entry.targetShellAdapter?.kind, 'native');
    assert.ok(doc.includes('data-shell-adapter="native"'), 'shellAdapter 真实 resolveShellAdapter 接线反映在 HTML 属性');

    // 2) 独立存储实例化 + TCK
    const storage = await importGenerated(isolated, `${GEN}/storage.ts`, 'storage') as {
      createTargetStorage(opts: { dir: string }): RecordStore;
    };
    const tck = runNodeStoragePortConformance('file-store', (opts) => storage.createTargetStorage(opts));
    assert.equal(tck.ok, true, JSON.stringify(tck.checks.filter((c) => !c.ok)));

    // 3) 全量打包（非 external）检查依赖闭包完全落在 isolated 内，不回读 Kaiwu 仓库源码
    const meta = await esbuild.build({
      absWorkingDir: isolated,
      entryPoints: [`${GEN}/entry.ts`, `${GEN}/storage.ts`],
      bundle: true,
      write: false,
      outdir: '.meta-out',
      platform: 'node',
      format: 'esm',
      metafile: true,
      logLevel: 'silent',
    });
    const kaiwuPlatformSrc = path.join(REPO_ROOT, 'platform') + path.sep;
    for (const key of Object.keys(meta.metafile.inputs)) {
      const resolved = path.resolve(isolated, key);
      assert.ok(!resolved.startsWith(kaiwuPlatformSrc), `must never bundle Kaiwu checkout platform source directly: ${resolved}`);
      assert.ok(resolved.startsWith(isolated + path.sep) || resolved.includes(`${path.sep}node_modules${path.sep}`), `expected input inside isolated project (deps/.kaiwu) or npm node_modules, got ${resolved}`);
    }

    // 4) 浏览器打包 client.ts / entry.ts：无 node:* 内置模块，无服务端 host、部署、构建工具混入
    for (const entryFile of [`${GEN}/client.ts`, `${GEN}/entry.ts`]) {
      const b = await esbuild.build({
        absWorkingDir: isolated,
        entryPoints: [entryFile],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'esm',
        metafile: true,
        logLevel: 'silent',
      });
      const inputs = Object.keys(Object.values(b.metafile.outputs)[0]?.inputs ?? {});
      assert.equal(inputs.some((i) => i.startsWith('node:')), false, `${entryFile} browser bundle has node:* inputs`);
      assert.equal(inputs.some((i) => i.includes('/platform/app/hosts/')), false, `${entryFile} must not bundle server host code`);
      assert.equal(inputs.some((i) => i.includes('/platform/public/deploy-adapters/')), false, `${entryFile} must not bundle deploy adapters`);
      assert.equal(inputs.some((i) => i.includes('/platform/public/build-presets/')), false, `${entryFile} must not bundle build presets`);
    }

    // 5) 反向断言：删掉 deps/app-runtime 后重新构建必须失败（证明没偷偷回退到仓库绝对路径）
    fs.rmSync(path.join(isolated, 'deps', 'app-runtime'), { recursive: true, force: true });
    await assert.rejects(
      esbuild.build({
        absWorkingDir: isolated,
        entryPoints: [`${GEN}/entry.ts`],
        bundle: true,
        write: false,
        platform: 'node',
        logLevel: 'silent',
      }),
      'removing deps/app-runtime must make isolated build fail',
    );
  } finally {
    fs.rmSync(originRoot, { recursive: true, force: true });
    fs.rmSync(isolatedParent, { recursive: true, force: true });
  }
});

test('五个剩余维度按真实角色接线：node-http 服务、static-export 静态写出、esbuild 打包、ts-node 编译、Cloudflare 计划', async () => {
  const dirA = tmpDir('kaiwu-wired-a-');
  const dirB = tmpDir('kaiwu-wired-b-');
  fs.symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(dirA, 'node_modules'), 'dir');
  fs.symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(dirB, 'node_modules'), 'dir');
  try {
    applyTargetSwitch({ projectDir: dirA, targetConfig: CFG_FULL_REACT });
    // server.ts -> 真实 Node HTTP 服务
    const serverMod = await importGenerated(dirA, `${GEN}/server.ts`, 'server') as {
      startTargetServer(opts: { port: number; title: string; body: string }): Promise<{ address: string; close(): Promise<void> }>;
    };
    const srv = await serverMod.startTargetServer({ port: 0, title: '接线服务标题', body: '服务端 HTML 内容' });
    try {
      const res = await fetch(srv.address);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.ok(html.includes('接线服务标题') && html.includes('服务端 HTML 内容'));
    } finally {
      await srv.close();
    }

    // build.ts (esbuild) -> runTargetBuild 真实打包产物
    fs.mkdirSync(path.join(dirA, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dirA, 'src/mini.ts'), 'export const answer: number = 42;\nconsole.log(answer);\n');
    const buildA = await importGenerated(dirA, `${GEN}/build.ts`, 'buildA') as {
      buildPresetId: string;
      runTargetBuild(input: { entry: string; outfile: string }, options?: { cwd?: string }): Promise<{ outfile: string; bytes: number }>;
    };
    assert.equal(buildA.buildPresetId, 'esbuild');
    const bundleRes = await buildA.runTargetBuild({ entry: 'src/mini.ts', outfile: 'dist-mini/mini.mjs' }, { cwd: dirA });
    assert.ok(bundleRes.bytes > 0 && fs.statSync(bundleRes.outfile).size > 0);
    assert.ok(!buildA.buildPresetId || !('compileTargetSources' in buildA), 'buildPreset=esbuild 不伪造 ts-node 编译函数');

    // deploy.ts -> 真实 Cloudflare plan（不触发真实部署）
    const deployMod = await importGenerated(dirA, `${GEN}/deploy.ts`, 'deploy') as {
      deployTargetId: string;
      createTargetDeploymentPlan(manifest: unknown, profile: unknown, env: unknown): { ok: boolean; value?: unknown };
      executeTargetDeploymentStep: unknown;
    };
    assert.equal(deployMod.deployTargetId, 'cloudflare');
    assert.equal(typeof deployMod.executeTargetDeploymentStep, 'function');
    const cfDir = path.join(REPO_ROOT, 'platform/public/deploy-adapters/deploy-adapter-cloudflare');
    const planFixture = JSON.parse(fs.readFileSync(path.join(cfDir, 'fixtures/valid/plan-full.json'), 'utf8')) as { manifest: unknown; envConfig: unknown };
    const profile = JSON.parse(fs.readFileSync(path.join(cfDir, 'host-capability.json'), 'utf8')) as unknown;
    const planRes = deployMod.createTargetDeploymentPlan(planFixture.manifest, profile, planFixture.envConfig);
    assert.equal(planRes.ok, true);
    assert.ok(planRes.value !== undefined);
    const badPlan = deployMod.createTargetDeploymentPlan({}, profile, planFixture.envConfig);
    assert.equal(badPlan.ok, false, '非法 manifest 返回失败结果而非伪造计划');

    // B: static-export + ts-node
    applyTargetSwitch({ projectDir: dirB, targetConfig: CFG_FULL_VUE_STATIC });
    const buildB = await importGenerated(dirB, `${GEN}/build.ts`, 'buildB') as {
      buildPresetId: string;
      compileTargetSources(sources: Array<{ relPath: string; content: string }>): Array<{ relPath: string; code: string }>;
      exportTargetStatic(opts: { outDir: string; title: string; body: string }): Promise<{ files: readonly string[] }>;
    };
    assert.equal(buildB.buildPresetId, 'ts-node');
    assert.equal(typeof (buildB as Record<string, unknown>).runTargetBuild, 'undefined', 'ts-node 骨架导出 compileTargetSources 而非 esbuild runTargetBuild');
    const compiled = buildB.compileTargetSources([{ relPath: 'typed.ts', content: 'export const label: string = "ok";\n' }]);
    assert.equal(compiled.length, 1);
    assert.equal(compiled[0]!.relPath, 'typed.mjs');
    assert.ok(compiled[0]!.code.includes('"ok"') && !compiled[0]!.code.includes(': string'));

    const outStatic = path.join(dirB, 'out-static');
    const exported = await buildB.exportTargetStatic({ outDir: outStatic, title: '静态导出标题', body: '静态页面正文' });
    assert.equal(exported.files.length, 1);
    const htmlStatic = fs.readFileSync(exported.files[0]!, 'utf8');
    assert.ok(htmlStatic.includes('<h1') && htmlStatic.includes('静态导出标题') && htmlStatic.includes('data-shell-adapter="native"'));

    // client.ts (vue) 浏览器可打包
    const clientBrowser = await esbuild.build({
      absWorkingDir: dirB,
      entryPoints: [`${GEN}/client.ts`],
      bundle: true,
      write: false,
      platform: 'browser',
      format: 'esm',
      metafile: true,
      logLevel: 'silent',
    });
    assert.ok(Object.values(clientBrowser.metafile.outputs)[0]!.bytes > 1000);

    // bindings.ts 模型一致性：target.ts 的 targetBindings 反映每个选中维度的真实 phase/status
    const targetData = await importGenerated(dirA, `${GEN}/target.ts`, 'target') as { targetBindings: Array<{ slot: string; phase: string; status: string }> };
    const bySlot = Object.fromEntries(targetData.targetBindings.map((b) => [b.slot, b]));
    assert.equal(bySlot.framework?.phase, 'application-runtime');
    assert.equal(bySlot.client?.phase, 'browser-runtime');
    assert.equal(bySlot.host?.phase, 'server-process');
    assert.equal(bySlot.deployTarget?.phase, 'deploy-time');
    assert.equal(bySlot.buildPreset?.phase, 'build-time');
  } finally {
    fs.rmSync(dirA, { recursive: true, force: true });
    fs.rmSync(dirB, { recursive: true, force: true });
  }
});

test('P0 锁前引导安全：.kaiwu 或 switch.lock 为指向项目外的符号链接时，在创建锁文件之前就拒绝，项目外零写入', () => {
  const base = tmpDir('kaiwu-boot-safe-');
  const outside = tmpDir('kaiwu-boot-outside-');
  try {
    const project1 = path.join(base, 'proj-kaiwu-symlink');
    fs.mkdirSync(project1);
    fs.symlinkSync(outside, path.join(project1, '.kaiwu'), 'dir');
    assert.throws(
      () => applyTargetSwitch({ projectDir: project1, targetConfig: CFG_FULL_REACT }),
      (err: unknown) => err instanceof TargetSwitchError && err.code === 'CONTROLLED_PATH_FORBIDDEN',
    );
    assert.deepEqual(fs.readdirSync(outside), [], '.kaiwu symlink target must not receive switch.lock or any file');

    const project2 = path.join(base, 'proj-lock-symlink');
    fs.mkdirSync(path.join(project2, '.kaiwu'), { recursive: true });
    const outsideFile = path.join(outside, 'canary.txt');
    fs.writeFileSync(outsideFile, 'do-not-overwrite');
    fs.symlinkSync(outsideFile, path.join(project2, '.kaiwu', 'switch.lock'));
    assert.throws(
      () => applyTargetSwitch({ projectDir: project2, targetConfig: CFG_FULL_REACT }),
      (err: unknown) => err instanceof TargetSwitchError && err.code === 'CONTROLLED_PATH_FORBIDDEN',
    );
    assert.equal(fs.readFileSync(outsideFile, 'utf8'), 'do-not-overwrite');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('真实 SIGKILL 崩溃恢复：提交中途杀进程（混合态）与 manifest 提交后杀进程，journal 落盘且可恢复', () => {
  const runnerPath = path.join(REPO_ROOT, 'platform/tools/switch-target.ts');
  const runnerUrl = pathToFileURL(runnerPath).href;

  const runKilledChild = (projectDir: string, killAt: 'middle' | 'last'): void => {
    const script = `
      import { applyTargetSwitch } from ${JSON.stringify(runnerUrl)};
      const target = ${JSON.stringify({ schema: 'kaiwu.target-config/1', framework: 'vue', renderMode: 'static', host: 'static-export', client: 'vue', storage: 'sqlite-store', shellAdapter: 'native' })};
      applyTargetSwitch({
        projectDir: ${JSON.stringify(projectDir)},
        targetConfig: target,
        testOnlyOnCommitStep(completed, total) {
          if (${JSON.stringify(killAt)} === 'middle' && completed === 3) process.kill(process.pid, 'SIGKILL');
          if (${JSON.stringify(killAt)} === 'last' && completed === total) process.kill(process.pid, 'SIGKILL');
        },
      });
    `;
    const res = spawnSync(process.execPath, ['--import', './platform/app/test-setup.ts', '--input-type=module', '-e', script], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    assert.equal(res.signal, 'SIGKILL', `child must die by real SIGKILL, stderr: ${res.stderr}`);
  };

  // 场景 1：提交中途 SIGKILL → 盘上出现混合文件与 journal → 下一次正常切换先恢复再干净完成
  const p1 = tmpDir('kaiwu-sigkill-mid-');
  try {
    applyTargetSwitch({ projectDir: p1, targetConfig: CFG_FULL_REACT });
    const beforeFiles = hashMapOfProjectFiles(p1, false);
    runKilledChild(p1, 'middle');
    const recoveryRoot = path.join(p1, '.kaiwu', 'switch-recovery');
    assert.ok(fs.existsSync(recoveryRoot) && fs.readdirSync(recoveryRoot).length === 1, 'crash leaves persistent journal directory on disk');
    assert.notDeepEqual(hashMapOfProjectFiles(p1, false), beforeFiles, 'project is in mixed state before recovery');

    const afterRecovery = applyTargetSwitch({ projectDir: p1, targetConfig: CFG_FULL_REACT });
    assert.equal(afterRecovery.ok, true);
    assert.deepEqual(hashMapOfProjectFiles(p1, false), beforeFiles, 'after next switch, all controlled files & manifest restored/committed cleanly without leftover journal');
    assert.equal(fs.existsSync(recoveryRoot), false, 'recovery journal cleaned up');
    assert.deepEqual(recoverInterruptedSwitches(p1), [], 'idempotent second recovery finds nothing');
  } finally {
    fs.rmSync(p1, { recursive: true, force: true });
  }

  // 场景 2：manifest 也写入后 SIGKILL → 单独 recoverInterruptedSwitches 恢复到切换前逐字节状态
  const p2 = tmpDir('kaiwu-sigkill-last-');
  try {
    applyTargetSwitch({ projectDir: p2, targetConfig: CFG_FULL_REACT });
    const beforeFiles = hashMapOfProjectFiles(p2, false);
    runKilledChild(p2, 'last');
    const manifestAfterKill = JSON.parse(fs.readFileSync(path.join(p2, CONTROLLED_MANIFEST_REL_PATH), 'utf8')) as { targetConfig: { framework?: string } };
    assert.equal(manifestAfterKill.targetConfig.framework, 'vue', 'post-manifest crash happened after new manifest hit disk');
    assert.ok(fs.existsSync(path.join(p2, '.kaiwu', 'switch-recovery')));

    const recoveredIds = recoverInterruptedSwitches(p2);
    assert.equal(recoveredIds.length, 1, 'recovered the exact interrupted transaction');
    assert.deepEqual(hashMapOfProjectFiles(p2, false), beforeFiles, 'standalone recovery restores every pre-switch byte including old manifest');
    assert.equal(fs.existsSync(path.join(p2, '.kaiwu', 'switch-recovery')), false);
  } finally {
    fs.rmSync(p2, { recursive: true, force: true });
  }
});
