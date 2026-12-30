import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkDocs } from '../check-docs.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const ENTRY_FILES = [
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
  'CHANGELOG.md',
  'platform/governance/README.md',
  'platform/governance/architecture/架构与治理索引.md',
  'platform/governance/architecture/仓库目录与模块职责.md',
  'platform/governance/architecture/Kaiwu目标架构.md',
  'platform/governance/standards/implementation-rules.md',
  'platform/governance/standards/发布与版本策略.md',
  'platform/governance/standards/文档规范.md',
  'docs/README.md',
];

function makeFixtureRepo(files: Record<string, string>): { root: string; write: (rel: string, content: string) => void; cleanup: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-check-docs-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  const write = (rel: string, content: string): void => {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  };
  for (const rel of ENTRY_FILES) write(rel, '# 占位\n');
  write('README.md', '# 仓库\n\n见架构与治理索引。\n');
  write('CLAUDE.md', '@AGENTS.md\n');
  for (const [rel, content] of Object.entries(files)) write(rel, content);
  return {
    root,
    write,
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

test('当前仓库文档检查无错误', () => {
  assert.deepEqual(checkDocs(REPO_ROOT).errors, []);
});

test('链接标题、尖括号目标与括号文件名按真实路径解析', () => {
  const fx = makeFixtureRepo({
    'docs/b.md': '# b\n',
    'docs/dir/a b.md': '# ab\n',
    'docs/foo_(1).md': '# p\n',
    'docs/guide.md': [
      '[带标题](./b.md "说明")',
      '[尖括号](<dir/a b.md>)',
      '[括号](foo_(1).md)',
      '',
    ].join('\n'),
  });
  try {
    assert.deepEqual(checkDocs(fx.root).errors, []);
  } finally {
    fx.cleanup();
  }
});

test('普通百分号路径不崩溃，缺失目标仍报断链', () => {
  const fx = makeFixtureRepo({
    'docs/50%.md': '# 50%\n',
    'docs/guide.md': '[存在](./50%.md)\n[缺失](./60%.md)\n',
  });
  try {
    const result = checkDocs(fx.root);
    assert.equal(result.errors.length, 1, JSON.stringify(result.errors));
    assert.match(result.errors[0]!, /60%/);
  } finally {
    fx.cleanup();
  }
});

test('ADR 文件名含普通百分号时索引检查不崩溃', () => {
  const fx = makeFixtureRepo({
    'platform/governance/decisions/adr/ADR-50%.md': '# adr\n',
    'platform/governance/decisions/README.md': '- [ADR](./adr/ADR-50%.md)\n',
  });
  try {
    assert.deepEqual(checkDocs(fx.root).errors, []);
  } finally {
    fx.cleanup();
  }
});

test('波浪号围栏内示例链接不检查，围栏外照常检查', () => {
  const fx = makeFixtureRepo({
    'docs/guide.md': [
      '~~~markdown',
      '[围栏内假链接](./missing-in-tilde.md)',
      '~~~',
      '[围栏外坏链接](./missing-outside.md)',
      '',
    ].join('\n'),
  });
  try {
    const result = checkDocs(fx.root);
    assert.equal(result.errors.length, 1, JSON.stringify(result.errors));
    assert.match(result.errors[0]!, /missing-outside\.md/);
  } finally {
    fx.cleanup();
  }
});

test('嵌套图片链接检查外层目标与图片本身', () => {
  const fx = makeFixtureRepo({
    'docs/img.png': 'png',
    'docs/guide.md': '[![alt](img.png)](missing-outer.md)\n',
  });
  try {
    const result = checkDocs(fx.root);
    assert.equal(result.errors.length, 1, JSON.stringify(result.errors));
    assert.match(result.errors[0]!, /missing-outer\.md/);
  } finally {
    fx.cleanup();
  }
});

test('跨行链接目标存在时不误报、不存在时报断链', () => {
  const fx = makeFixtureRepo({
    'docs/ok.md': '# ok\n',
    'docs/guide.md': '[跨行好链接](\n./ok.md\n)\n[跨行坏链接](\n./missing-multiline.md\n)\n',
  });
  try {
    const result = checkDocs(fx.root);
    assert.equal(result.errors.length, 1, JSON.stringify(result.errors));
    assert.match(result.errors[0]!, /missing-multiline\.md/);
  } finally {
    fx.cleanup();
  }
});
