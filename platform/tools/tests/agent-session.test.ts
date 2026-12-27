import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildBranchName,
  buildTrailers,
  checkCi,
  checkLocal,
  createAgentWorktree,
  detectIdentity,
  ensureTrailersInMessage,
  formatDate,
  formatSessionLine,
  initSession,
  loadManifest,
  ownCommitRange,
  parseBranchName,
  parseTrailers,
  sha256Hex,
  slugify,
  validateCommitMessage,
  writeManifest,
} from '../agent-session.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLATFORM_ROOT = path.resolve(HERE, '../../..');

const HOST_ENV = {
  WORKBUDDY_APPLICATION_NAME: 'WorkBuddy',
  WORKBUDDY_APP_VERSION: '5.13.2',
  CODEBUDDY_CURRENT_MODEL_ID: 'deepseek-v4.1-flash',
  CLAUDE_SESSION_ID: 'sess-test-123',
  __CFBundleIdentifier: 'com.tencent.workbuddy.mac',
  WORKBUDDY_LOCALE: 'zh-CN',
};

function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const pathValue = `${path.dirname(process.execPath)}:${process.env.PATH ?? ''}`;
  return { PATH: pathValue, HOME: process.env.HOME ?? '', GIT_TERMINAL_PROMPT: '0', ...extra };
}

function tmpDir(prefix = 'kaiwu-agent-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function git(cwd: string, args: string[], extraEnv: Record<string, string> = {}): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync('git', args, { cwd, env: cleanEnv(extraEnv), encoding: 'utf8' });
  return { status: r.status, stdout: (r.stdout ?? '').trim(), stderr: (r.stderr ?? '').trim() };
}

function initRepo(dir: string): void {
  assert.equal(git(dir, ['init', '-q', '-b', 'main']).status, 0);
  git(dir, ['config', 'user.name', 'Kaiwu Test']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  fs.writeFileSync(path.join(dir, 'README.md'), '# demo\n', 'utf8');
  git(dir, ['add', 'README.md']);
  assert.equal(git(dir, ['commit', '-q', '--no-verify', '-m', 'chore: init']).status, 0);
}

const DECLARED = { client: 'workbuddy', clientVersion: '5.13.2', model: 'deepseek-v4.1-flash', session: 'agent-zero-0127' };
const DECLARED_SID = sha256Hex('agent-zero-0127').slice(0, 6);
const DECLARED_IDENTITY = { client: 'workbuddy', clientVersion: '5.13.2', model: 'deepseek-v4.1-flash', sessionShort: DECLARED_SID };

test('模型显式声明身份是主路径：不依赖任何宿主环境变量', () => {
  const detected = detectIdentity(DECLARED, {});
  assert.deepEqual(detected.identity, DECLARED_IDENTITY);
  assert.equal(detected.evidence.sessionSource, '--session');
  assert.equal(detected.evidence.bundleId, undefined);
});

test('宿主环境变量只作参数缺省时的辅助提示（含证据字段）', () => {
  const detected = detectIdentity({}, HOST_ENV);
  assert.deepEqual(detected.identity, {
    client: 'workbuddy',
    clientVersion: '5.13.2',
    model: 'deepseek-v4.1-flash',
    sessionShort: sha256Hex('sess-test-123').slice(0, 6),
  });
  assert.equal(detected.evidence.sessionSource, 'CLAUDE_SESSION_ID');
  assert.equal(detected.evidence.bundleId, 'com.tencent.workbuddy.mac');
  assert.equal(detected.evidence.locale, 'zh-CN');
  assert.equal(detected.evidence.appName, 'WorkBuddy');
});

test('版本可缺省；client/model 缺失时失败并提示显式声明；无会话 ID 时生成随机短码', () => {
  const noVersion = detectIdentity({}, { ...HOST_ENV, WORKBUDDY_APP_VERSION: '' });
  assert.equal(noVersion.identity.clientVersion, undefined);

  const overridden = detectIdentity({ client: 'workbuddy-intl', clientVersion: '5.14.0', model: 'claude-x', session: 'other' }, HOST_ENV);
  assert.equal(overridden.identity.client, 'workbuddy-intl');
  assert.equal(overridden.identity.clientVersion, '5.14.0');
  assert.equal(overridden.identity.model, 'claude-x');
  assert.equal(overridden.identity.sessionShort, sha256Hex('other').slice(0, 6));

  assert.throws(() => detectIdentity({}, { ...HOST_ENV, CODEBUDDY_CURRENT_MODEL_ID: '' }), /--model/);
  assert.throws(() => detectIdentity({}, {}), /--client/);

  const noSession = detectIdentity({ client: 'workbuddy', model: 'deepseek-v4.1-flash' }, {});
  assert.match(noSession.identity.sessionShort, /^[a-z0-9]{6}$/);
  assert.equal(noSession.evidence.sessionSource, 'generated-random');
});

test('分支名构造与解析：client/model 用下划线分隔，date + 6 位会话短码可回读', () => {
  const parts = { type: 'feat', topic: 'agent-session-identity', client: 'workbuddy', model: 'deepseek-v4.1-flash', date: '20261227', sessionShort: '95d0bb' };
  const branch = buildBranchName(parts);
  assert.equal(branch, 'feat/agent-session-identity--workbuddy_deepseek-v4.1-flash--20261227-95d0bb');
  assert.deepEqual(parseBranchName(branch), parts);
  assert.equal(parseBranchName('docs/old-plan-2026-12-27'), null);
  assert.equal(parseBranchName('feat/topic--workbuddy_deepseek_v4--20261227-abc123'), null);
  assert.throws(() => buildBranchName({ ...parts, topic: 'Bad Topic' }), /topic/);
  assert.throws(() => buildBranchName({ ...parts, sessionShort: 'abc' }), /sessionShort/);
  assert.equal(slugify('DeepSeek V4.1 Flash'), 'deepseek-v4.1-flash');
  assert.equal(formatDate(new Date(2026, 11, 27)), '20261227');
});

test('Agent-* trailer：有/无版本均可校验；缺字段、版本或身份不一致会报错', () => {
  const trailers = buildTrailers(DECLARED_IDENTITY);
  const message = `feat: demo\n\n${trailers}\nAgent: WorkBuddy/DeepSeek-V4.1-Flash`;
  const parsed = parseTrailers(message);
  assert.deepEqual(parsed.problems, []);
  assert.equal(parsed.client, 'workbuddy');
  assert.equal(parsed.clientVersion, '5.13.2');
  assert.equal(parsed.model, 'deepseek-v4.1-flash');
  assert.equal(parsed.session, DECLARED_SID);
  assert.deepEqual(validateCommitMessage(message, DECLARED_IDENTITY).issues, []);

  const noVersionIdentity = { client: 'workbuddy', model: 'deepseek-v4.1-flash', sessionShort: DECLARED_SID };
  const noVersionMessage = `feat: x\n\nAgent-Client: workbuddy\nAgent-Model: deepseek-v4.1-flash\nAgent-Session: ${DECLARED_SID}`;
  assert.equal(parseTrailers(noVersionMessage).clientVersion, undefined);
  assert.deepEqual(validateCommitMessage(noVersionMessage, noVersionIdentity).issues, []);

  const missing = validateCommitMessage('feat: 没有身份', DECLARED_IDENTITY);
  assert.equal(missing.issues.some((x) => x.includes('缺少 Agent-* trailer')), true);

  const mismatch = validateCommitMessage('feat: x\n\nAgent-Client: workbuddy/5.13.2\nAgent-Model: other-model\nAgent-Session: 95d0bb', DECLARED_IDENTITY);
  assert.equal(mismatch.issues.some((x) => x.includes('Agent-Model 与预期不一致')), true);

  const versionMissing = validateCommitMessage(noVersionMessage, DECLARED_IDENTITY);
  assert.equal(versionMissing.issues.some((x) => x.includes('Agent-Client 版本与预期不一致：缺失')), true);
});

test('prepare-commit-msg 核心：缺失补齐、已有一致不改、冲突拒绝', () => {
  const appended = ensureTrailersInMessage('feat: 新增能力\n', DECLARED_IDENTITY);
  assert.equal(appended.appended, true);
  assert.equal(validateCommitMessage(appended.message, DECLARED_IDENTITY).issues.length, 0);
  const kept = ensureTrailersInMessage(appended.message, DECLARED_IDENTITY);
  assert.equal(kept.appended, false);
  assert.deepEqual(kept.problems, []);
  const conflict = ensureTrailersInMessage('feat: x\n\nAgent-Model: wrong\n', DECLARED_IDENTITY);
  assert.equal(conflict.appended, false);
  assert.equal(conflict.problems.length > 0, true);
  const line = formatSessionLine(DECLARED_IDENTITY, 'feat/demo--workbuddy_deepseek-v4.1-flash--20261227-95d0bb', 'abcdef1234567890', { sessionSource: '--session', bundleId: 'com.tencent.workbuddy.mac', locale: 'zh-CN' });
  assert.equal(line.includes('workbuddy 5.13.2 (com.tencent.workbuddy.mac, zh-CN) / deepseek-v4.1-flash'), true);
});

test('会话清单读写与损坏校验', () => {
  const gitDir = tmpDir('kaiwu-gitdir-');
  try {
    const manifest = {
      schema: 'kaiwu.agent-session/1' as const,
      identity: DECLARED_IDENTITY,
      branch: 'feat/demo--workbuddy_deepseek-v4.1-flash--20261227-95d0bb',
      baselineSha: 'abcdef1234567890abcdef1234567890abcdef12',
      createdAt: '2026-12-27T00:00:00.000Z',
      evidence: { sessionSource: '--session' },
    };
    writeManifest(gitDir, manifest);
    const loaded = loadManifest(gitDir);
    assert.deepEqual(loaded.problems, []);
    assert.deepEqual(loaded.manifest, manifest);
    fs.writeFileSync(path.join(gitDir, 'kaiwu-session.json'), '{not-json', 'utf8');
    assert.equal(loadManifest(gitDir).problems.length > 0, true);
  } finally {
    fs.rmSync(gitDir, { recursive: true, force: true });
  }
});

test('session init 在独立 worktree 生成规范分支名与清单；本地 check 通过', () => {
  const dir = tmpDir();
  try {
    initRepo(dir);
    const result = initSession({
      cwd: dir,
      type: 'feat',
      topic: 'demo',
      overrides: DECLARED,
      env: {},
      now: new Date(2026, 11, 27, 1, 0, 0),
    });
    const expectedBranch = `feat/demo--workbuddy_deepseek-v4.1-flash--20261227-${DECLARED_SID}`;
    assert.equal(result.renamedFrom, 'main');
    assert.equal(result.manifest.branch, expectedBranch);
    assert.equal(git(dir, ['symbolic-ref', '--short', 'HEAD']).stdout, expectedBranch);
    assert.equal(result.line.includes('workbuddy 5.13.2 / deepseek-v4.1-flash / ' + DECLARED_SID), true);
    const outcome = checkLocal(dir);
    assert.equal(outcome.ok, true, outcome.issues.join('；'));
    assert.equal(outcome.mode, 'verified');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('基线之后的提交缺 trailer 或分支被改名时 checkLocal 失败；同 worktree 拒绝被其他会话覆盖', () => {
  const dir = tmpDir();
  try {
    initRepo(dir);
    initSession({ cwd: dir, type: 'feat', topic: 'demo', overrides: DECLARED, env: {}, now: new Date(2026, 11, 27) });
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n', 'utf8');
    git(dir, ['add', 'a.txt']);
    git(dir, ['commit', '-q', '--no-verify', '-m', 'feat: 无身份提交']);
    const failed = checkLocal(dir);
    assert.equal(failed.ok, false);
    assert.equal(failed.issues.some((x) => x.includes('缺少 Agent-* trailer')), true);

    fs.writeFileSync(path.join(dir, 'b.txt'), 'b\n', 'utf8');
    git(dir, ['add', 'b.txt']);
    git(dir, ['commit', '-q', '--no-verify', '-m', `feat: 带身份提交\n\n${buildTrailers(DECLARED_IDENTITY)}`]);
    assert.equal(checkLocal(dir).ok, false); // 前一个提交仍缺 trailer

    assert.throws(() => initSession({ cwd: dir, type: 'feat', topic: 'demo', overrides: { ...DECLARED, session: 'another-session' }, env: {} }), /已登记其他会话身份/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('合并更新后的 main：会话身份只校验本会话自有提交，不把他人提交算作违规', () => {
  const dir = tmpDir();
  try {
    initRepo(dir);
    const baseline = git(dir, ['rev-parse', 'HEAD']).stdout;
    const branch = initSession({ cwd: dir, type: 'feat', topic: 'demo', overrides: DECLARED, env: {}, now: new Date(2026, 11, 27) }).manifest.branch;
    fs.writeFileSync(path.join(dir, 'own.txt'), 'own\n', 'utf8');
    git(dir, ['add', 'own.txt']);
    assert.equal(git(dir, ['commit', '-q', '--no-verify', '-m', `feat: 本会话提交\n\n${buildTrailers(DECLARED_IDENTITY)}`]).status, 0);

    // 模拟别人的提交进入 main，并把本分支 merge 到新 main 上。
    // 注意 initSession 是把 main 重命名成会话分支，所以这里用基线再造一条模拟上游线。
    assert.equal(git(dir, ['branch', 'upstream-sim', baseline]).status, 0);
    assert.equal(git(dir, ['checkout', '-q', 'upstream-sim']).status, 0);
    fs.writeFileSync(path.join(dir, 'other.txt'), 'other\n', 'utf8');
    git(dir, ['add', 'other.txt']);
    assert.equal(git(dir, ['commit', '-q', '--no-verify', '-m', 'feat: 他人的提交，无会话身份']).status, 0);
    assert.equal(git(dir, ['update-ref', 'refs/remotes/origin/main', 'HEAD']).status, 0);
    assert.equal(git(dir, ['checkout', '-q', branch]).status, 0);
    const merged = git(dir, ['merge', '--no-edit', 'upstream-sim']);
    assert.equal(merged.status, 0, `merge 失败：${merged.stdout} / ${merged.stderr}`);

    // 修复前：baseline..HEAD 会把他人提交算成本会话提交 → 恒红
    const revisions = ownCommitRange(dir, baseline);
    assert.deepEqual(revisions, [`${baseline}..HEAD`, '--not', 'origin/main']);
    const outcome = checkLocal(dir);
    assert.equal(outcome.ok, true, outcome.issues.join(' / '));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('prepare-commit-msg 钩子：真实 git commit 自动补齐 trailer，checkLocal 通过', () => {
  const dir = tmpDir();
  const hooksDir = tmpDir('kaiwu-hooks-');
  try {
    initRepo(dir);
    initSession({ cwd: dir, type: 'feat', topic: 'demo', overrides: DECLARED, env: {}, now: new Date(2026, 11, 27) });
    // 隔离出只含 prepare-commit-msg 的 hooks 目录（平台仓库 .githooks 同时含 pre-commit，会按平台仓库路径执行 check-all）
    const hookFile = path.join(hooksDir, 'prepare-commit-msg');
    fs.writeFileSync(
      hookFile,
      `#!/bin/sh\nexec "${process.execPath}" "${path.join(PLATFORM_ROOT, 'platform/tools/agent-session.ts')}" hook-prepare-commit "$1"\n`,
      'utf8',
    );
    fs.chmodSync(hookFile, 0o755);
    assert.equal(git(dir, ['config', 'core.hooksPath', hooksDir]).status, 0);
    fs.writeFileSync(path.join(dir, 'c.txt'), 'c\n', 'utf8');
    git(dir, ['add', 'c.txt']);
    const committed = git(dir, ['commit', '-q', '-m', 'feat: 自动补身份'], { ...HOST_ENV });
    assert.equal(committed.status, 0, committed.stderr);
    const body = git(dir, ['log', '-1', '--format=%B']).stdout;
    assert.equal(body.includes(`Agent-Session: ${DECLARED_SID}`), true, body);
    assert.equal(body.includes('Agent-Client: workbuddy/5.13.2'), true, body);
    const outcome = checkLocal(dir);
    assert.equal(outcome.ok, true, outcome.issues.join('；'));
    assert.equal(outcome.mode, 'verified');
    // 仓库自带 .githooks/prepare-commit-msg 存在且可执行
    assert.equal(fs.existsSync(path.join(PLATFORM_ROOT, '.githooks/prepare-commit-msg')), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(hooksDir, { recursive: true, force: true });
  }
});

test('PR CI 校验：规范分支逐提交对齐；旧分支过渡放行、strict 拒绝；携带 trailer 的旧分支拒绝', () => {
  const dir = tmpDir();
  try {
    initRepo(dir);
    const base = git(dir, ['rev-parse', 'HEAD']).stdout;
    const parts = { type: 'feat', topic: 'demo', client: 'workbuddy', model: 'deepseek-v4.1-flash', date: '20261227', sessionShort: 'abc123' };
    const branch = buildBranchName(parts);
    assert.equal(git(dir, ['checkout', '-q', '-b', branch]).status, 0);
    fs.writeFileSync(path.join(dir, 'x.txt'), 'x\n', 'utf8');
    git(dir, ['add', 'x.txt']);
    const trailers = buildTrailers({ client: 'workbuddy', clientVersion: '5.13.2', model: 'deepseek-v4.1-flash', sessionShort: 'abc123' });
    assert.equal(git(dir, ['commit', '-q', '--no-verify', '-m', `feat: ok\n\n${trailers}`]).status, 0);
    const ok = checkCi({ cwd: dir, branch, baseRef: base, strict: true });
    assert.equal(ok.ok, true, ok.issues.join('；'));
    assert.equal(ok.mode, 'verified');

    // 缺 trailer
    fs.writeFileSync(path.join(dir, 'y.txt'), 'y\n', 'utf8');
    git(dir, ['add', 'y.txt']);
    git(dir, ['commit', '-q', '--no-verify', '-m', 'feat: 漏了身份']);
    assert.equal(checkCi({ cwd: dir, branch, baseRef: base, strict: true }).ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const legacyDir = tmpDir();
  try {
    initRepo(legacyDir);
    const base = git(legacyDir, ['rev-parse', 'HEAD']).stdout;
    git(legacyDir, ['checkout', '-q', '-b', 'docs/old-plan-2026-12-27']);
    fs.writeFileSync(path.join(legacyDir, 'z.txt'), 'z\n', 'utf8');
    git(legacyDir, ['add', 'z.txt']);
    git(legacyDir, ['commit', '-q', '--no-verify', '-m', 'docs: 旧分支提交']);
    const lenient = checkCi({ cwd: legacyDir, branch: 'docs/old-plan-2026-12-27', baseRef: base, strict: false });
    assert.equal(lenient.ok, true);
    assert.equal(lenient.mode, 'legacy-warning');
    assert.equal(checkCi({ cwd: legacyDir, branch: 'docs/old-plan-2026-12-27', baseRef: base, strict: true }).ok, false);

    // 旧分支却携带 Agent-* trailer → 拒绝
    fs.writeFileSync(path.join(legacyDir, 'w.txt'), 'w\n', 'utf8');
    git(legacyDir, ['add', 'w.txt']);
    const trailers = buildTrailers(DECLARED_IDENTITY);
    git(legacyDir, ['commit', '-q', '--no-verify', '-m', `docs: 混入身份\n\n${trailers}`]);
    assert.equal(checkCi({ cwd: legacyDir, branch: 'docs/old-plan-2026-12-27', baseRef: base, strict: false }).ok, false);
  } finally {
    fs.rmSync(legacyDir, { recursive: true, force: true });
  }
});

test('PR CI 校验跳过托管平台生成的合并提交：合并提交无 trailer 也不误判', () => {
  const dir = tmpDir();
  try {
    initRepo(dir);
    const base = git(dir, ['rev-parse', 'HEAD']).stdout;
    const parts = { type: 'feat', topic: 'merge-skip', client: 'workbuddy', model: 'deepseek-v4.1-flash', date: '20261227', sessionShort: 'abc123' };
    const branch = buildBranchName(parts);
    git(dir, ['checkout', '-q', '-b', branch]);
    fs.writeFileSync(path.join(dir, 'feature.txt'), 'f\n', 'utf8');
    git(dir, ['add', 'feature.txt']);
    const trailers = buildTrailers({ client: 'workbuddy', clientVersion: '5.13.2', model: 'deepseek-v4.1-flash', sessionShort: 'abc123' });
    assert.equal(git(dir, ['commit', '-q', '--no-verify', '-m', `feat: 会话提交\n\n${trailers}`]).status, 0);

    // 主线前进（模拟 base 更新），再由托管平台把主线合并进 PR 分支：合并提交不携带会话身份
    git(dir, ['checkout', '-q', 'main']);
    fs.writeFileSync(path.join(dir, 'main.txt'), 'm\n', 'utf8');
    git(dir, ['add', 'main.txt']);
    assert.equal(git(dir, ['commit', '-q', '--no-verify', '-m', 'chore: 主线前进']).status, 0);
    const advancedBase = git(dir, ['rev-parse', 'HEAD']).stdout;
    git(dir, ['checkout', '-q', branch]);
    assert.equal(git(dir, ['merge', '-q', '--no-ff', '-m', `Merge ${branch} into main`, 'main']).status, 0);

    const result = checkCi({ cwd: dir, branch, baseRef: advancedBase, strict: true });
    assert.equal(result.ok, true, result.issues.join('；'));
    assert.equal(result.mode, 'verified');
    assert.match(result.line ?? '', /跳过合并提交/);
    assert.ok(result.notes.some((note) => note.includes('跳过合并提交')), result.notes.join('；'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('worktree-new 创建隔离 worktree 与规范分支，并把会话清单写入新 worktree 的 gitdir', () => {
  const parent = tmpDir();
  const dir = path.join(parent, 'repo');
  const wtDir = path.join(parent, 'wt');
  fs.mkdirSync(dir);
  try {
    initRepo(dir);
    const created = createAgentWorktree({
      cwd: dir,
      type: 'feat',
      topic: 'isolated',
      overrides: DECLARED,
      env: {},
      base: 'main',
      dir: wtDir,
      now: new Date(2026, 11, 27),
    });
    assert.equal(created.branch, `feat/isolated--workbuddy_deepseek-v4.1-flash--20261227-${DECLARED_SID}`);
    assert.equal(fs.existsSync(path.join(wtDir, 'README.md')), true);
    assert.equal(checkLocal(wtDir).mode, 'verified');
    // 主 worktree 不受污染：没有会话清单
    assert.equal(checkLocal(dir).mode, 'skipped');
    assert.equal(loadManifest(path.join(dir, '.git')).manifest !== null, false);
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', wtDir], { cwd: dir, env: cleanEnv() });
    fs.rmSync(parent, { recursive: true, force: true });
  }
});
