import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkShellCarriesLayouts, loadShellLayoutAnswer } from '../shell.ts';

const FRONTEND_DIR = path.join(process.cwd(), 'platform', 'frontend');

test('两套真实外壳都能承载平台全部三套分区', () => {
  for (const shell of ['console', 'topnav']) {
    const carriage = checkShellCarriesLayouts(shell, FRONTEND_DIR);
    assert.deepEqual(carriage, { ok: true, missing: {}, errors: [] }, `${shell} 应能承载全部分区`);
  }
});

test('答不出浮层的外壳在主从分区上被点名缺什么，不静默通过', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kaiwu-shell-'));
  mkdirSync(path.join(dir, 'shells', 'implementations', 'narrow', 'appearance'), { recursive: true });
  writeFileSync(
    path.join(dir, 'shells', 'implementations', 'narrow', 'appearance', 'layout-answer.json'),
    JSON.stringify({
      schema: 'kaiwu.page-layout-answer/1',
      shell: 'narrow',
      answers: [{ requirement: 'second-column', basis: 'content' }],
    }),
  );

  const carriage = checkShellCarriesLayouts('narrow', dir);
  assert.equal(carriage.ok, false);
  assert.deepEqual(carriage.missing, {
    'split-detail': ['independent-scrolling', 'floating-layer'],
    'two-column': ['independent-scrolling'],
  });
});

test('答复文件缺失或与外壳目录不符时装配前就失败并说明原因', () => {
  const missing = loadShellLayoutAnswer('ghost', FRONTEND_DIR);
  assert.equal(missing.answer, null);
  assert.ok(missing.errors[0]?.includes('无法读取外壳承载答复'));

  const dir = mkdtempSync(path.join(tmpdir(), 'kaiwu-shell-'));
  mkdirSync(path.join(dir, 'shells', 'implementations', 'console', 'appearance'), { recursive: true });
  writeFileSync(
    path.join(dir, 'shells', 'implementations', 'console', 'appearance', 'layout-answer.json'),
    JSON.stringify({ schema: 'kaiwu.page-layout-answer/1', shell: 'topnav', answers: [{ requirement: 'second-column', basis: 'content' }] }),
  );
  const mismatched = loadShellLayoutAnswer('console', dir);
  assert.equal(mismatched.answer, null);
  assert.ok(mismatched.errors.some((error) => error.includes('与答复 shell=topnav 不一致')));
});
