import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBody } from '../脚本/检查PR回执.mjs';

test('accepts evidence-oriented PR description without execution-card ritual', () => {
  const body = `## 目标
重整架构与治理入口。

## 本 PR 的性质
候选变更，未合并。

## 验证证据
- \`node --test\` passed.
- CI: https://github.com/example/run/1

## 回滚
按提交 revert。
`;
  assert.deepEqual(validateBody(body), []);
});

test('rejects missing validation evidence', () => {
  const body = `## 目标
重整。

## 本 PR 的性质
候选。

## 验证证据
待补充

## 回滚
按提交 revert。
`;
  assert.ok(validateBody(body).some((item) => item.includes('验证证据')));
});

test('accepts legacy handoff format during migration', () => {
  const body = `- 归类：治理
- 查承载：AGENTS
- 改哪层与为什么：更新入口
- 影响哪些投影与不做范围：仅文档

执行卡：S10
[card:S10]

## 验证证据
- node --test passed

## 回滚
revert
`;
  assert.deepEqual(validateBody(body), []);
});
