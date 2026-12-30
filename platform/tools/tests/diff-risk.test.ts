import test from 'node:test';
import assert from 'node:assert/strict';
import { DIFF_RISK_SCHEMA, buildSuggestion, renderText, suggestLevel, REPO_ROOT } from '../diff-risk.ts';

function entry(path: string, added = 10, deleted = 0) {
  return { path, added, deleted };
}

test('diff-risk：只有文档且不触治理按 T0', () => {
  const { level, reasons } = suggestLevel([entry('docs/overview/README.md')]);
  assert.equal(level, 'T0');
  assert.ok(reasons.some((reason) => reason.includes('T0')));
});

test('diff-risk：单模块代码改动按 T1', () => {
  const { level } = suggestLevel([entry('platform/tools/status.ts', 120, 0)]);
  assert.equal(level, 'T1');
});

test('diff-risk：触及公开契约升到 T2', () => {
  const { level, reasons } = suggestLevel([entry('platform/public/contracts/asset-preview/schemas/asset-preview.schema.json', 5, 2)]);
  assert.equal(level, 'T2');
  assert.ok(reasons.some((reason) => reason.includes('契约')));
});

test('diff-risk：触及治理规则升到 T3', () => {
  const { level } = suggestLevel([entry('platform/governance/standards/implementation-rules.md', 4, 2)]);
  assert.equal(level, 'T3');
});

test('diff-risk：跨三个平台桶升到 T3', () => {
  const { level, buckets } = suggestLevel([
    entry('platform/frontend/components/button/src/index.ts'),
    entry('platform/backend/adapters/file-store/src/index.ts'),
    entry('platform/public/contracts/capability-contract/src/index.ts'),
  ]);
  assert.equal(level, 'T3');
  assert.deepEqual(buckets.sort(), ['backend', 'frontend', 'public']);
});

test('diff-risk：文件过多升到 T2', () => {
  const entries = Array.from({ length: 15 }, (_, index) => entry(`platform/tools/tool-${index}.ts`, 5, 0));
  const { level } = suggestLevel(entries);
  assert.equal(level, 'T2');
});

test('diff-risk：真实仓库可生成建议，且说明不含门禁语义', () => {
  const view = buildSuggestion(REPO_ROOT, null);
  assert.equal(view.schema, DIFF_RISK_SCHEMA);
  assert.ok(['T0', 'T1', 'T2', 'T3', 'T4'].includes(view.level));
  assert.ok(view.notes.some((note) => note.includes('建议不是判定')));
  assert.ok(renderText(view).includes('Kaiwu 施工档建议'));
});
