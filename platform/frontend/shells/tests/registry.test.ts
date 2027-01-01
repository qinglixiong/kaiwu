import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  auditShellRegistry,
  implementationStatusOf,
  shellFormsDir,
  shellImplementationsDir,
  type ShellRegistryEntry,
} from '../registry.ts';

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..', '..');

describe('外壳登记表的不变量', () => {
  it('形态没写实现 → unclaimed', () => {
    const issues = auditShellRegistry([{ form: 'a', implementation: '' }], ['console']);
    assert.deepEqual(issues.map((item) => item.reason), ['unclaimed']);
  });

  it('认领了不存在的实现 → unknown-implementation', () => {
    const issues = auditShellRegistry([{ form: 'a', implementation: 'ghost' }], ['console']);
    assert.deepEqual(issues.map((item) => item.reason), ['unknown-implementation:ghost']);
  });

  it('同一个形态声明两次 → duplicate', () => {
    const forms: ShellRegistryEntry[] = [
      { form: 'a', implementation: 'console' },
      { form: 'a', implementation: 'console' },
    ];
    assert.deepEqual(auditShellRegistry(forms, ['console']).map((item) => item.reason), ['duplicate']);
  });

  it('没被占用的实现是保留位，不算错', () => {
    assert.deepEqual(auditShellRegistry([{ form: 'a', implementation: 'console' }], ['console', 'topnav']), []);
    assert.deepEqual(implementationStatusOf([{ form: 'a', implementation: 'console' }], ['console', 'topnav']), [
      { implementation: 'console', status: 'occupied', forms: ['a'] },
      { implementation: 'topnav', status: 'reserved', forms: [] },
    ]);
  });

  it('自洽时返回空', () => {
    assert.deepEqual(auditShellRegistry([{ form: 'a', implementation: 'console' }], ['console']), []);
  });
});

describe('仓库里的真实登记表', () => {
  it('13 份形态声明全部认领到真实实现，实现位占用与保留位有明确状态', () => {
    const forms: ShellRegistryEntry[] = readdirSync(shellFormsDir(FRONTEND_DIR), { withFileTypes: true })
      .filter((item) => item.isDirectory())
      .map((item) => item.name)
      .sort()
      .map((dir) => {
        const base = path.join(shellFormsDir(FRONTEND_DIR), dir);
        const raw = JSON.parse(readFileSync(path.join(base, 'form.json'), 'utf8')) as { declaration?: { layout?: string } };
        const manifest = JSON.parse(readFileSync(path.join(base, 'manifest.json'), 'utf8')) as { preview?: { renderer?: string } };
        return { form: raw.declaration?.layout ?? dir, implementation: manifest.preview?.renderer ?? '' };
      });
    const implementations = readdirSync(shellImplementationsDir(FRONTEND_DIR), { withFileTypes: true })
      .filter((item) => item.isDirectory())
      .map((item) => item.name)
      .sort();

    assert.equal(forms.length, 13);
    assert.deepEqual(implementations, ['console', 'partition', 'topnav']);
    assert.deepEqual(auditShellRegistry(forms, implementations), []);
    const status = implementationStatusOf(forms, implementations);
    assert.deepEqual(status.map((item) => [item.implementation, item.status]), [
      ['console', 'occupied'],
      ['partition', 'occupied'],
      ['topnav', 'reserved'],
    ]);
    // 现网驾驶舱形态仍由既有 console 实现承载；其余 12 种统一走声明驱动的分区实现。
    assert.deepEqual(status.find((item) => item.implementation === 'console')?.forms, ['header-tabs-sidebar-content-footer']);
    assert.equal(status.find((item) => item.implementation === 'partition')?.forms.length, 12);
  });
});
