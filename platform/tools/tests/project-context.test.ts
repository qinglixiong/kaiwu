import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inspectProjectContext } from '../project-context.ts';

async function withTemp(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), 'kaiwu-project-context-'));
  try { await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}

async function writeProject(dir: string, config: Record<string, unknown>, context: Record<string, unknown>): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'project.config.json'), JSON.stringify({ id: 'demo', projectContext: 'project-context.json', ...config }), 'utf8');
  await writeFile(path.join(dir, 'project-context.json'), JSON.stringify(context), 'utf8');
}

const baseContext = {
  schema: 'kaiwu.project-context/1',
  projectId: 'demo',
  updatedAt: '2026-12-26T00:00:00.000Z',
  intent: '示例产品',
  entries: [
    { id: 'req-1', kind: 'user-requirement', statement: '用户要求列表可筛选', status: 'confirmed' },
    { id: 'pref-1', kind: 'user-preference', statement: '偏好简洁界面', status: 'confirmed' },
    { id: 'ref-1', kind: 'reference', statement: '参考某后台布局', status: 'open' },
    { id: 'sug-1', kind: 'ai-suggestion', statement: '建议先用本地存储', status: 'open' },
    { id: 'dec-1', kind: 'approved-decision', statement: '采用自适应目录', status: 'approved', approvedBy: '用户' },
    { id: 'unk-1', kind: 'unknown', statement: '上线时间未定', status: 'open' },
    { id: 'asm-1', kind: 'assumption', statement: '假设单实例部署', status: 'open' },
    { id: 'task-1', kind: 'task', statement: '完成目录页', status: 'open' },
  ],
  acceptance: [{ id: 'acc-1', statement: '构建测试通过', status: 'pending' }],
  evidence: [{ kind: 'test', summary: '尚未运行', result: 'not-run' }],
};

test('区分用户要求、偏好、参考、AI 建议、已批准决策、未知、假设与任务', async () => {
  await withTemp(async (dir) => {
    await writeProject(dir, {}, baseContext);
    const summary = await inspectProjectContext(dir);
    assert.equal(summary.ok, true, summary.errors.join('；'));
    assert.equal(summary.counts['user-requirement'], 1);
    assert.equal(summary.counts['user-preference'], 1);
    assert.equal(summary.counts.reference, 1);
    assert.equal(summary.counts['ai-suggestion'], 1);
    assert.equal(summary.counts['approved-decision'], 1);
    assert.equal(summary.counts.unknown, 1);
    assert.equal(summary.counts.assumption, 1);
    assert.equal(summary.counts.task, 1);
    assert.equal(summary.openUnknowns[0]?.id, 'unk-1');
    assert.equal(summary.openSuggestions[0]?.id, 'sug-1');
    assert.equal(summary.approvedDecisions[0]?.approvedBy, '用户');
    assert.deepEqual(summary.pendingAcceptance, ['acc-1']);
    assert.equal(summary.notRunEvidence.length, 1);
  });
});

test('拒绝把 AI 建议直接标为已批准，以及缺少 approvedBy 的已批准决策', async () => {
  await withTemp(async (dir) => {
    const context = {
      ...baseContext,
      entries: [
        { id: 'sug-bad', kind: 'ai-suggestion', statement: '未确认即批准', status: 'approved' },
        { id: 'dec-bad', kind: 'approved-decision', statement: '缺少批准人', status: 'approved' },
      ],
    };
    await writeProject(dir, {}, context);
    const summary = await inspectProjectContext(dir);
    assert.equal(summary.ok, false);
    assert.match(summary.errors.join('；'), /ai-suggestion 不得标记为 approved/);
    assert.match(summary.errors.join('；'), /approvedBy/);
  });
});

test('拒绝 projectId 不一致与越出产品根目录的上下文路径', async () => {
  await withTemp(async (dir) => {
    await writeProject(dir, { id: 'actual-id' }, baseContext);
    const mismatch = await inspectProjectContext(dir);
    assert.equal(mismatch.ok, false);
    assert.match(mismatch.errors.join('；'), /projectId 与产品声明不一致/);
    await writeProject(dir, { projectContext: '../escape.json' }, baseContext);
    const escape = await inspectProjectContext(dir);
    assert.equal(escape.ok, false);
    assert.match(escape.errors.join('；'), /越出产品根目录/);
  });
});

test('缺少项目声明或上下文时给出明确错误', async () => {
  await withTemp(async (dir) => {
    const missingConfig = await inspectProjectContext(dir);
    assert.equal(missingConfig.ok, false);
    assert.match(missingConfig.errors.join('；'), /无法读取产品声明/);
    await writeProject(dir, {}, { ...baseContext, schema: 'kaiwu.project-context/9' });
    const badSchema = await inspectProjectContext(dir);
    assert.equal(badSchema.ok, false);
    assert.match(badSchema.errors.join('；'), /schema/);
  });
});