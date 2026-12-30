import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findEntryIssues } from '../check-method-entry.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('当前仓库入口无问题', () => {
  // 传一个不存在的安装目录，避免测试依赖本机安装状态
  const issues = findEntryIssues(REPO_ROOT, path.join(os.tmpdir(), 'kaiwu-no-such-skills-dir'));
  assert.deepEqual(issues, [], JSON.stringify(issues));
});

test('入口被改写能报出来：缺原词 + 出现自编名目', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-entry-'));
  try {
    const write = (rel: string, content: string): void => {
      const abs = path.join(root, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    };
    write('platform/method/kaiwu-mode/SKILL.md', '只有一句话，原词全丢\n');
    write('platform/method/ADAPTER.md', '没有背景差异那节\n');
    write('AGENTS.md', '五道固定动作\n');

    const issues = findEntryIssues(root, path.join(os.tmpdir(), 'kaiwu-no-such-skills-dir'));
    const kinds = new Set(issues.map((issue) => issue.kind));
    assert.ok(kinds.has('missing-term'), '应报出缺少上游原词');
    assert.ok(kinds.has('banned-term'), '应报出自编名目');
    const banned = issues.find((issue) => issue.kind === 'banned-term');
    assert.ok(banned?.detail.includes('五道'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('安装副本与仓库不一致能报出来', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-entry-sync-'));
  const skills = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-entry-skills-'));
  try {
    const repoEntry = 'platform/method/kaiwu-mode/SKILL.md';
    const abs = path.join(root, repoEntry);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, '新版\n');
    fs.mkdirSync(path.join(skills, 'kaiwu-mode'), { recursive: true });
    fs.writeFileSync(path.join(skills, 'kaiwu-mode/SKILL.md'), '旧版\n');

    const issues = findEntryIssues(root, skills);
    assert.ok(issues.some((issue) => issue.kind === 'installed-stale'), '应报出安装副本过期');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(skills, { recursive: true, force: true });
  }
});
