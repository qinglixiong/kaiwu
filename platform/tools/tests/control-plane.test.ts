import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  REGISTRY_REL,
  REGISTRY_SCHEMA,
  checkAuthorityRegistry,
  classifyBaseline,
  buildView,
  matchTopics,
  loadRegistry,
  REPO_ROOT,
} from '../control-plane.ts';

const ARCH_REL = 'platform/governance/architecture';

function makeFixture(files: Record<string, string>, registry: unknown): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-control-plane-'));
  const arch = path.join(root, ARCH_REL);
  fs.mkdirSync(arch, { recursive: true });
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(arch, name), content);
  fs.writeFileSync(path.join(root, REGISTRY_REL), JSON.stringify(registry, null, 2));
  return root;
}

function baseRegistry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: REGISTRY_SCHEMA,
    updatedAt: '2026-12-27',
    baseline: '0000000000000000000000000000000000000000',
    topics: [
      {
        id: 'goal',
        title: '目标与边界',
        status: 'accepted',
        owner: `${ARCH_REL}/goal.md`,
        keywords: ['目标', '边界'],
      },
    ],
    nonAuthoritative: [
      { path: `${ARCH_REL}/snapshot.md`, kind: 'planning-snapshot' },
    ],
    pending: [],
    ...overrides,
  };
}

test('control-plane：真实仓库登记表校验通过，任务可命中唯一权威', () => {
  assert.deepEqual(checkAuthorityRegistry(REPO_ROOT), []);
  const { registry } = loadRegistry(REPO_ROOT);
  assert.ok(registry);
  const matched = matchTopics(registry!, '做应用部署 Release 的部署记录');
  assert.equal(matched[0]?.topic.id, 'runtime-delivery-architecture');
  const { view } = buildView(REPO_ROOT, '部署 Release');
  assert.equal(view.schema, 'kaiwu.control-plane/1');
  assert.ok(view.topics.some((topic) => topic.owner.endsWith('专项-应用运行时与部署交付架构.md')));
});

test('control-plane：架构目录有文档未登记会被拦', () => {
  const root = makeFixture(
    { 'goal.md': '> 状态：accepted\n# 目标\n', 'snapshot.md': '# 快照\n', 'unregistered.md': '# 新总体架构\n' },
    baseRegistry(),
  );
  try {
    const errors = checkAuthorityRegistry(root);
    assert.ok(errors.some((e) => e.includes('未在登记表登记') && e.includes('unregistered.md')), errors.join('\n'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('control-plane：登记为 accepted 但文档头写 proposed 会被拦', () => {
  const root = makeFixture(
    { 'goal.md': '> 状态：proposed（候选）\n# 目标\n', 'snapshot.md': '# 快照\n' },
    baseRegistry(),
  );
  try {
    const errors = checkAuthorityRegistry(root);
    assert.ok(errors.some((e) => e.includes('登记为 accepted') && e.includes('proposed')), errors.join('\n'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('control-plane：同一文档不能成为多个主题的 owner；contested 必须写明冲突', () => {
  const registry = baseRegistry({
    topics: [
      { id: 'a', title: '主题 A', status: 'accepted', owner: `${ARCH_REL}/goal.md` },
      { id: 'b', title: '主题 B', status: 'contested', owner: `${ARCH_REL}/goal.md` },
    ],
  });
  const root = makeFixture({ 'goal.md': '> 状态：accepted\n# 目标\n', 'snapshot.md': '# 快照\n' }, registry);
  try {
    const errors = checkAuthorityRegistry(root);
    assert.ok(errors.some((e) => e.includes('多个主题的 owner')), errors.join('\n'));
    assert.ok(errors.some((e) => e.includes('contested') && e.includes('conflict')), errors.join('\n'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('control-plane：CLI --task --json 输出机器可读上下文，未知参数返回 2', () => {
  const script = path.join(REPO_ROOT, 'platform/tools/control-plane.ts');
  const ok = spawnSync(process.execPath, [script, '--task', '部署 Release', '--json'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  const view = JSON.parse(ok.stdout) as { schema: string; topics: Array<{ id: string }>; registryBaseline: string };
  assert.equal(view.schema, 'kaiwu.control-plane/1');
  assert.ok(view.topics.some((topic) => topic.id === 'runtime-delivery-architecture'));
  assert.match(view.registryBaseline, /^[0-9a-f]{8,40}$/);

  const bad = spawnSync(process.execPath, [script, '--bogus'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
});
test('control-plane：基线与 HEAD 关系判定（ahead 不告警，behind/diverged 告警）', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-baseline-git-'));
  const git = (args: string[]) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  try {
    git(['init', '-q']);
    git(['config', 'user.name', 'test']);
    git(['config', 'user.email', 'test@example.com']);
    fs.writeFileSync(path.join(root, 'a.txt'), '1\n');
    git(['add', '.']);
    git(['commit', '-q', '-m', 'A']);
    const a = git(['rev-parse', 'HEAD']);
    fs.writeFileSync(path.join(root, 'a.txt'), '2\n');
    git(['commit', '-q', '-am', 'B']);
    const b = git(['rev-parse', 'HEAD']);
    assert.equal(classifyBaseline(root, a, a), 'same');
    assert.equal(classifyBaseline(root, a, b), 'ahead');
    assert.equal(classifyBaseline(root, b, a), 'behind');
    gCheckoutBranch();
    function gCheckoutBranch() {
      git(['checkout', '-q', '-b', 'side', a]);
      fs.writeFileSync(path.join(root, 'b.txt'), 'x\n');
      git(['add', '.']);
      git(['commit', '-q', '-m', 'C']);
    }
    const c = git(['rev-parse', 'HEAD']);
    assert.equal(classifyBaseline(root, b, c), 'diverged');
    assert.equal(classifyBaseline(root, 'not-a-sha', b), 'unknown');
    assert.equal(classifyBaseline(root, a, null), 'unknown');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
