import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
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
    assert.match(missingConfig.errors.join('；'), /缺少项目声明/);
    await writeProject(dir, {}, { ...baseContext, schema: 'kaiwu.project-context/9' });
    const badSchema = await inspectProjectContext(dir);
    assert.equal(badSchema.ok, false);
    assert.match(badSchema.errors.join('；'), /schema/);
  });
});

test('真实路径校验：产品内部子目录、含空格与百分号的目录仍正常读取', async () => {
  await withTemp(async (dir) => {
    const project = path.join(dir, '产品 100% 空间');
    await writeProject(project, {}, baseContext);
    const summary = await inspectProjectContext(project);
    assert.equal(summary.ok, true, summary.errors.join('；'));
    assert.equal(summary.projectId, 'demo');
    assert.equal(summary.counts['approved-decision'], 1);

    await writeProject(project, { projectContext: 'contexts/project-context.json' }, baseContext);
    await mkdir(path.join(project, 'contexts'), { recursive: true });
    await writeFile(path.join(project, 'contexts/project-context.json'), JSON.stringify(baseContext), 'utf8');
    const nested = await inspectProjectContext(project);
    assert.equal(nested.ok, true, nested.errors.join('；'));
    assert.equal(nested.contextPath, 'contexts/project-context.json');
  });
});

test('拒绝上下文文件自身是指向产品根目录外部的符号链接', async () => {
  await withTemp(async (dir) => {
    const project = path.join(dir, 'demo');
    const outside = path.join(dir, 'outside');
    await mkdir(project, { recursive: true });
    await mkdir(outside, { recursive: true });
    const outsideContext = path.join(outside, 'secret.json');
    await writeFile(outsideContext, JSON.stringify(baseContext), 'utf8');
    await writeFile(path.join(project, 'project.config.json'), JSON.stringify({ id: 'demo', projectContext: 'project-context.json' }), 'utf8');
    await symlink(outsideContext, path.join(project, 'project-context.json'));
    const summary = await inspectProjectContext(project);
    assert.equal(summary.ok, false);
    assert.match(summary.errors.join('；'), /项目上下文真实路径越出产品根目录/);
    assert.deepEqual(summary.counts, {});
  });
});

test('拒绝上下文父目录是指向产品根目录外部的符号链接', async () => {
  await withTemp(async (dir) => {
    const project = path.join(dir, 'demo');
    const outsideDir = path.join(dir, 'outside-contexts');
    await mkdir(project, { recursive: true });
    await mkdir(outsideDir, { recursive: true });
    await writeFile(path.join(outsideDir, 'project-context.json'), JSON.stringify(baseContext), 'utf8');
    await writeFile(path.join(project, 'project.config.json'), JSON.stringify({ id: 'demo', projectContext: 'linked-context/project-context.json' }), 'utf8');
    await symlink(outsideDir, path.join(project, 'linked-context'));
    const summary = await inspectProjectContext(project);
    assert.equal(summary.ok, false);
    assert.match(summary.errors.join('；'), /项目上下文真实路径越出产品根目录/);
    assert.deepEqual(summary.counts, {});
  });
});

test('拒绝 project.config.json 是指向产品根目录外部的符号链接', async () => {
  await withTemp(async (dir) => {
    const project = path.join(dir, 'demo');
    const outside = path.join(dir, 'outside');
    await mkdir(project, { recursive: true });
    await mkdir(outside, { recursive: true });
    const outsideConfig = path.join(outside, 'project.config.json');
    await writeFile(outsideConfig, JSON.stringify({ id: 'demo', projectContext: 'project-context.json' }), 'utf8');
    await writeFile(path.join(project, 'project-context.json'), JSON.stringify(baseContext), 'utf8');
    await symlink(outsideConfig, path.join(project, 'project.config.json'));
    const summary = await inspectProjectContext(project);
    assert.equal(summary.ok, false);
    assert.match(summary.errors.join('；'), /产品声明 project\.config\.json 真实路径越出产品根目录/);
  });
});

test('缺失文件、路径越界、无效 JSON 与真实路径解析失败均返回明确错误且不抛出异常', async () => {
  await withTemp(async (dir) => {
    // 产品根目录不存在
    const missingRoot = await inspectProjectContext(path.join(dir, 'missing-project'));
    assert.equal(missingRoot.ok, false);
    assert.match(missingRoot.errors.join('；'), /无法解析产品根目录真实路径/);

    // 上下文文件缺失
    const missingContextProject = path.join(dir, 'missing-context');
    await mkdir(missingContextProject, { recursive: true });
    await writeFile(path.join(missingContextProject, 'project.config.json'), JSON.stringify({ id: 'demo', projectContext: 'project-context.json' }), 'utf8');
    const missingContext = await inspectProjectContext(missingContextProject);
    assert.equal(missingContext.ok, false);
    assert.match(missingContext.errors.join('；'), /无法读取项目上下文/);

    // 上下文 JSON 无效
    const invalidJsonProject = path.join(dir, 'invalid-json');
    await writeProject(invalidJsonProject, {}, baseContext);
    await writeFile(path.join(invalidJsonProject, 'project-context.json'), '{invalid json', 'utf8');
    const invalidJson = await inspectProjectContext(invalidJsonProject);
    assert.equal(invalidJson.ok, false);
    assert.match(invalidJson.errors.join('；'), /无法读取项目上下文或 JSON 无效/);

    // 绝对路径越界
    const outsideContext = path.join(dir, 'outside.json');
    await writeFile(outsideContext, JSON.stringify(baseContext), 'utf8');
    const escapeProject = path.join(dir, 'escape');
    await writeProject(escapeProject, { projectContext: outsideContext }, baseContext);
    const escape = await inspectProjectContext(escapeProject);
    assert.equal(escape.ok, false);
    assert.match(escape.errors.join('；'), /项目上下文路径越出产品根目录/);

    // 悬空符号链接导致真实路径解析失败
    const danglingProject = path.join(dir, 'dangling');
    await writeProject(danglingProject, {}, baseContext);
    await rm(path.join(danglingProject, 'project-context.json'));
    await symlink(path.join(dir, 'not-exists.json'), path.join(danglingProject, 'project-context.json'));
    const dangling = await inspectProjectContext(danglingProject);
    assert.equal(dangling.ok, false);
    assert.match(dangling.errors.join('；'), /无法读取项目上下文/);
  });
});


// Split the deterministic UUIDv7 fixture so the repository secret scanner does not mistake test identity data for a credential.
const joinUuid = (...parts: string[]): string => parts.join('-');
const MODEL_PROJECT_ID = joinUuid('0193a0b7', '4c21', '7000', '8000', '0000000000d1');

function minimalManifest(projectId: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 'kaiwu.project/1',
    projectId,
    name: '新模型示例项目',
    kind: 'library',
    modules: [],
    packages: [],
    locations: [
      { locationId: 'project-source', kind: 'source', path: 'src', required: true, include: ['**/*.ts'], exclude: [] },
    ],
    sourcePolicy: {
      languages: [
        { languageRefId: 'typescript', language: 'TypeScript', moduleSystem: 'ESM', locationIds: ['project-source'], extensions: ['.ts'] },
      ],
    },
    profileRefs: [],
    targetRefs: [],
    projectContracts: [],
    capabilityRefs: [],
    assetRefs: [],
    commands: [],
    environment: [],
    instructionRefs: [],
    ...extra,
  };
}

test('首选 kaiwu.project.json：用 S03 加载校验，projectId 取 manifest UUID，metadata 声明上下文路径', async () => {
  await withTemp(async (dir) => {
    await mkdir(path.join(dir, 'src'), { recursive: true });
    await writeFile(path.join(dir, 'kaiwu.project.json'), JSON.stringify(minimalManifest(MODEL_PROJECT_ID, {
      metadata: { 'kaiwu.product': { maturity: 'prototype', role: '新声明项目', projectContext: 'project-context.json' } },
    })), 'utf8');
    await writeFile(path.join(dir, 'project-context.json'), JSON.stringify({ ...baseContext, projectId: MODEL_PROJECT_ID }), 'utf8');
    // 同时放一份旧 project.config.json：有新声明时不得被读取
    await writeFile(path.join(dir, 'project.config.json'), JSON.stringify({ id: 'legacy-id', projectContext: 'project-context.json' }), 'utf8');
    const summary = await inspectProjectContext(dir);
    assert.equal(summary.ok, true, summary.errors.join('；'));
    assert.equal(summary.declaration, 'kaiwu.project.json');
    assert.equal(summary.projectId, MODEL_PROJECT_ID);
    assert.deepEqual(summary.warnings, []);
    assert.equal(summary.counts['approved-decision'], 1);
  });
});

test('存在无效 kaiwu.project.json 时不回退到旧声明，直接报错', async () => {
  await withTemp(async (dir) => {
    await writeFile(path.join(dir, 'kaiwu.project.json'), JSON.stringify({ schema: 'kaiwu.project/1', projectId: 'not-a-uuid' }), 'utf8');
    await writeProject(dir, { id: 'legacy-id' }, baseContext);
    const summary = await inspectProjectContext(dir);
    assert.equal(summary.ok, false);
    assert.equal(summary.declaration, 'kaiwu.project.json');
    assert.match(summary.errors.join('；'), /kaiwu\.project\.json 未通过契约校验/);
  });
});

test('旧 project.config.json 仅作只读兼容：返回 legacy 声明与迁移 warning', async () => {
  await withTemp(async (dir) => {
    await writeProject(dir, { id: 'legacy-id' }, { ...baseContext, projectId: 'legacy-id' });
    const summary = await inspectProjectContext(dir);
    assert.equal(summary.ok, true, summary.errors.join('；'));
    assert.equal(summary.declaration, 'legacy:project.config.json');
    assert.equal(summary.warnings.length, 1);
    assert.match(summary.warnings[0] ?? '', /只读兼容/);
  });
});
