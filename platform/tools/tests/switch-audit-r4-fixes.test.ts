import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { applyTargetSwitch, recoverInterruptedSwitches, loadCatalogEntries } from '../switch-target.ts';
import { installTargetRuntimeDependency, recoverInterruptedRuntimeInstall, APP_RUNTIME_DEP_NAME } from '../target-runtime-deps.ts';
import { verifyDependencies, readLock, LOCK_FILE } from '../platform-deps.ts';
import { TargetSwitchError, parseControlledManifest, CONTROLLED_MANIFEST_REL_PATH } from '../../model/registry/switch.ts';
import { exportStaticPages } from '../../app/hosts/static-export/pages.ts';
import { createContractAjv } from '#kaiwu/shared/ajv';
import { validateModelControlledManifest } from '../../public/contracts/model-system/src/index.ts';
import {
  ModelControlledManifestSchema as ManifestSchemaLiteral,
  ModelSystemCommonSchema,
  TargetConfigSchema,
} from '../../public/contracts/model-system/types/schema-literals.generated.ts';
import type { TargetConfig } from '../../public/contracts/model-system/src/index.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const CATALOG = loadCatalogEntries(REPO_ROOT);

const CFG_A = {
  schema: 'kaiwu.target-config/1',
  framework: 'react',
  renderMode: 'ssr',
  host: 'node-http',
  client: 'react',
  storage: 'file-store',
} as TargetConfig;

function tmpDir(prefix: string): string {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

function treeShaMap(rootDir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out[path.relative(rootDir, p)] = createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    }
  };
  if (fs.existsSync(rootDir)) walk(rootDir);
  return out;
}

test('P1-1 恢复入口锁所有权：活锁存在时公开 recoverInterruptedSwitches 明确拒绝且不碰 journal；释放锁后自行拿锁恢复并清理锁文件', () => {
  const dir = tmpDir('kaiwu-r4-lock-');
  try {
    applyTargetSwitch({ projectDir: dir, targetConfig: CFG_A });
    // 伪造一个已写 journal 的崩溃事务目录（无 journal 的备份残留也放一个）
    const recRoot = path.join(dir, '.kaiwu/switch-recovery/tx-sim');
    fs.mkdirSync(path.join(recRoot, 'backups'), { recursive: true });

    fs.writeFileSync(path.join(recRoot, 'journal.json'), JSON.stringify({
      schema: 'kaiwu.switch-journal/1', txId: 'tx-sim', phase: 'committing',
      entries: [{ relPath: '.kaiwu/generated/target.ts', existed: true, backupName: 'b-0000.bin' }],
    }));
    const entryAbs = path.join(dir, '.kaiwu/generated/target.ts');
    const goodContent = fs.readFileSync(entryAbs);
    fs.writeFileSync(path.join(recRoot, 'backups/b-0000.bin'), goodContent);

    // 模拟另一活进程持锁（用本进程 PID 保证 isPidAlive 为 true）
    const lockPath = path.join(dir, '.kaiwu/switch.lock');
    fs.writeFileSync(lockPath, JSON.stringify({ pid: process.pid, token: 'live-other-token', startedAt: new Date().toISOString() }));
    assert.throws(
      () => recoverInterruptedSwitches(dir),
      (err: unknown) => err instanceof TargetSwitchError && err.code === 'CONCURRENT_SWITCH_IN_PROGRESS',
    );
    assert.ok(fs.existsSync(path.join(recRoot, 'journal.json')), 'live lock must prevent recovery from touching journal');
    assert.deepEqual(fs.readFileSync(entryAbs), goodContent, 'controlled file untouched while another switch holds lock');
    assert.equal(JSON.parse(fs.readFileSync(lockPath, 'utf8')).token, 'live-other-token', 'recovery did not delete other holder lock');

    // 删除模拟活锁，公开入口自行拿锁完成恢复（恢复前先把受控文件改脏证明恢复生效）
    fs.unlinkSync(lockPath);
    fs.writeFileSync(entryAbs, '// corrupted mid-commit\n');
    const recovered = recoverInterruptedSwitches(dir);
    assert.ok(recovered.includes('tx-sim'));
    assert.deepEqual(fs.readFileSync(entryAbs), goodContent, 'locked recovery restored original controlled file bytes');
    assert.equal(fs.existsSync(lockPath), false, 'public recovery released its own lock on exit');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('P1-2 依赖安装事务：换入新 live 后写锁前失败会完整回滚旧 live 与旧锁，且不残留 prev', () => {
  const dir = tmpDir('kaiwu-r4-deps-rb-');
  try {
    applyTargetSwitch({ projectDir: dir, targetConfig: CFG_A });
    const depsBefore = treeShaMap(path.join(dir, 'deps/app-runtime'));
    const lockBefore = fs.readFileSync(path.join(dir, LOCK_FILE));
    assert.equal(verifyDependencies(dir).ok, true);

    assert.throws(() => installTargetRuntimeDependency({
      projectDir: dir,
      repoRoot: REPO_ROOT,
      catalog: CATALOG,
      testOnlyBeforeLockWrite: () => { throw new Error('injected lock write failure'); },
    }), /injected lock write failure/);

    assert.deepEqual(treeShaMap(path.join(dir, 'deps/app-runtime')), depsBefore, 'live deps/app-runtime rolled back byte-for-byte');
    assert.deepEqual(fs.readFileSync(path.join(dir, LOCK_FILE)), lockBefore, 'lock file unchanged after rollback');
    assert.equal(verifyDependencies(dir).ok, true, 'verifyDependencies passes after rollback');
    assert.equal(fs.readdirSync(path.join(dir, 'deps')).some((n) => n.startsWith('.app-runtime.prev-')), false, 'no prev backup left behind');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('P1-2 SIGKILL 目录替换窗口恢复：Window A（live 缺失）与 Window B（新 live 未写锁）以及已完成仅差清理均能收敛', () => {
  // Window A: live 被 rename 成 prev 后立刻 SIGKILL → deps/app-runtime 缺失，锁仍指旧版本
  const wa = tmpDir('kaiwu-r4-winA-');
  try {
    applyTargetSwitch({ projectDir: wa, targetConfig: CFG_A });
    const before = treeShaMap(path.join(wa, 'deps/app-runtime'));
    fs.renameSync(path.join(wa, 'deps/app-runtime'), path.join(wa, 'deps/.app-runtime.prev-111'));
    assert.equal(fs.existsSync(path.join(wa, 'deps/app-runtime')), false);
    recoverInterruptedRuntimeInstall(wa);
    assert.deepEqual(treeShaMap(path.join(wa, 'deps/app-runtime')), before);
    assert.equal(verifyDependencies(wa).ok, true);
  } finally {
    fs.rmSync(wa, { recursive: true, force: true });
  }

  // Window B: 旧 live 移入 prev，新 live 换入，但还没更新锁就 SIGKILL
  const wb = tmpDir('kaiwu-r4-winB-');
  try {
    applyTargetSwitch({ projectDir: wb, targetConfig: CFG_A });
    const before = treeShaMap(path.join(wb, 'deps/app-runtime'));
    fs.cpSync(path.join(wb, 'deps/app-runtime'), path.join(wb, 'deps/.app-runtime.prev-222'), { recursive: true });
    // 修改 live 中某个 .ts 文件模拟新装内容（锁文件仍是旧摘要）
    const versionSub = readLock(wb).dependencies.find((d) => d.name === APP_RUNTIME_DEP_NAME)!.path.replace('deps/app-runtime/', '');
    fs.writeFileSync(path.join(wb, 'deps/app-runtime', versionSub, 'package.json'), '{"tampered":true}\n');
    recoverInterruptedRuntimeInstall(wb);
    assert.deepEqual(treeShaMap(path.join(wb, 'deps/app-runtime')), before);
    assert.equal(verifyDependencies(wb).ok, true);
    assert.equal(fs.readdirSync(path.join(wb, 'deps')).some((n) => n.startsWith('.app-runtime.prev-')), false);

    // 已完成提交但删 prev 前崩溃：live 匹配锁，应只删 prev 不动 live
    fs.cpSync(path.join(wb, 'deps/app-runtime'), path.join(wb, 'deps/.app-runtime.prev-333'), { recursive: true });
    recoverInterruptedRuntimeInstall(wb);
    assert.deepEqual(treeShaMap(path.join(wb, 'deps/app-runtime')), before);
  } finally {
    fs.rmSync(wb, { recursive: true, force: true });
  }
});

test('P1-3 静态导出符号链接安全：中间目录 symlink、输出根目录 symlink、目标文件 symlink 均拒绝且项目外零写入', () => {
  const base = tmpDir('kaiwu-r4-pages-');
  const outside = tmpDir('kaiwu-r4-outside-');
  try {
    fs.writeFileSync(path.join(outside, 'canary.html'), 'SAFE');
    const out = path.join(base, 'out');
    fs.mkdirSync(out);
    fs.symlinkSync(outside, path.join(out, 'external'), 'dir');
    assert.throws(() => exportStaticPages([{ path: 'external/pwn.html', html: 'bad' }], out), /symlink/);
    assert.equal(fs.existsSync(path.join(outside, 'pwn.html')), false);

    // 目标文件本身是指向外部 canary.html 的符号链接
    const out2 = path.join(base, 'out2');
    fs.mkdirSync(out2);
    fs.symlinkSync(path.join(outside, 'canary.html'), path.join(out2, 'index.html'));
    assert.throws(() => exportStaticPages([{ path: 'index.html', html: 'overwrite' }], out2), /symlink/);
    assert.equal(fs.readFileSync(path.join(outside, 'canary.html'), 'utf8'), 'SAFE');

    // 输出根目录本身是符号链接
    const linkOut = path.join(base, 'link-out');
    fs.symlinkSync(outside, linkOut, 'dir');
    assert.throws(() => exportStaticPages([{ path: 'sub/ok.html', html: 'bad' }], linkOut), /symlink/);
    assert.equal(fs.existsSync(path.join(outside, 'sub')), false);

    // 正常嵌套路径仍可写出
    const good = exportStaticPages([{ path: 'about/index.html', html: '<p>ok</p>' }], out2);
    assert.equal(fs.readFileSync(good.files[0]!, 'utf8'), '<p>ok</p>');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('P2-1 公开声明在 skipLibCheck=false 的严格消费项目里可直接编译（StorageAdapterEnvironment.webStorage 类型完整）', () => {
  const dir = tmpDir('kaiwu-r4-tsc-');
  try {
    const entry = path.join(dir, 'consumer.ts');
    const contractPath = path.join(REPO_ROOT, 'platform/public/contracts/storage-port/contract.d.ts');
    fs.writeFileSync(entry, `import type { StorageAdapterEnvironment } from ${JSON.stringify(contractPath)};\nexport function lenOf(e: StorageAdapterEnvironment): number | undefined { return e.webStorage?.getItem('k')?.length; }\n`);
    fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({
      compilerOptions: {
        strict: true, skipLibCheck: false, noEmit: true, allowImportingTsExtensions: true,
        module: 'nodenext', moduleResolution: 'nodenext', target: 'es2022', types: [],
      },
      files: [entry],
    }));
    const res = spawnSync(process.execPath, [path.join(REPO_ROOT, 'node_modules/typescript/bin/tsc'), '-p', path.join(dir, 'tsconfig.json')], { encoding: 'utf8' });
    assert.equal(res.status, 0, `tsc skipLibCheck=false failed: ${res.stdout}\n${res.stderr}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('P2-2 manifest 校验对齐：含 NUL 字符的路径与多余字段被 JSON Schema、公共校验器、切换解析器三者一致拒绝', () => {
  const ajv = createContractAjv();
  ajv.addSchema(ModelSystemCommonSchema);
  ajv.addSchema(TargetConfigSchema);
  ajv.addSchema(ManifestSchemaLiteral);
  const validateAjv = ajv.getSchema(ManifestSchemaLiteral.$id)!;
  const base = {
    schema: 'kaiwu.model-controlled/1',
    targetConfig: CFG_A,
    files: [{ path: '.kaiwu/generated/entry.ts', sha256: 'a'.repeat(64) }],
  };
  assert.equal(validateAjv(base), true, JSON.stringify(validateAjv.errors));
  assert.equal(validateModelControlledManifest(base).ok, true);
  assert.ok(parseControlledManifest(base));

  const cases = [
    { ...base, files: [{ path: '.kaiwu/generated/bad\0name.ts', sha256: 'a'.repeat(64) }] },
    { ...base, extraField: true },
    { ...base, files: [{ path: '.kaiwu/generated/entry.ts', sha256: 'a'.repeat(64), extra: 1 }] },
    { ...base, files: [{ path: '.kaiwu/generated/../evil.ts', sha256: 'a'.repeat(64) }] },
  ];
  for (const c of cases) {
    assert.equal(validateAjv(c), false, `Ajv must reject ${JSON.stringify(c)}`);
    assert.equal(validateModelControlledManifest(c).ok, false, 'validator must reject');
    assert.throws(() => parseControlledManifest(c), (err: unknown) => err instanceof TargetSwitchError && err.code === 'MANIFEST_INVALID');
  }
  // 顺带确认受控文件落盘 manifest 解析正常
  assert.ok(CONTROLLED_MANIFEST_REL_PATH.endsWith('manifest.json'));
});
