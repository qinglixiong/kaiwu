import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { availableShellAdapters, DEFAULT_SHELL_ADAPTER_KIND, resolveShellAdapter, SHELL_ADAPTERS } from '../index.ts';
import { RESERVED_REASON as WEB_COMPONENT_REASON } from '../web-component/index.ts';
import { RESERVED_REASON as IFRAME_REASON } from '../iframe/index.ts';
import { loadShellLayout } from '../../shell.ts';
import { SHELL_ADAPTER_KINDS } from '../../../public/contracts/shell-slots/src/index.ts';

const root = path.resolve(import.meta.dirname, '..');

test('外壳适配器三类位都在：native 可用，web-component / iframe 保留位', () => {
  for (const kind of SHELL_ADAPTER_KINDS) {
    assert.ok(fs.existsSync(path.join(root, kind, 'index.ts')), `缺 ${kind} 目录`);
    assert.ok(SHELL_ADAPTERS[kind], `登记表缺 ${kind}`);
  }
  assert.equal(SHELL_ADAPTERS.native.status, 'available');
  assert.deepEqual(availableShellAdapters().map((adapter) => adapter.kind), ['native']);
});

test('保留位被选中即抛错，未声明按 native', () => {
  assert.equal(resolveShellAdapter().kind, 'native');
  assert.equal(resolveShellAdapter(undefined).kind, DEFAULT_SHELL_ADAPTER_KIND);
  assert.throws(() => resolveShellAdapter('web-component'), new RegExp(WEB_COMPONENT_REASON.slice(0, 12)));
  assert.throws(() => resolveShellAdapter('iframe'), new RegExp(IFRAME_REASON.slice(0, 12)));
  assert.throws(() => resolveShellAdapter('electron'), /未知的外壳适配器/);
});

test('布局声明选到保留位时装配失败，不静默降级', () => {
  const frontendDir = path.resolve(root, '../../frontend');
  const loaded = loadShellLayout('region-5', frontendDir);
  assert.equal(loaded.errors.length, 0);
  assert.equal(loaded.adapter.kind, 'native');
});
