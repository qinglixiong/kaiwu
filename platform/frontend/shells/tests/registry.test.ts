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
  shellFormsDir,
  shellImplementationsDir,
  type ShellRegistryEntry,
} from '../registry.ts';

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..', '..');

describe('外壳登记表的不变量', () => {
  it('形态没写实现 → unclaimed', () => {
    const issues = auditShellRegistry([{ form: 'a', implementation: '' }], ['console']);
    assert.deepEqual(issues.map((item) => item.reason), ['unclaimed', 'idle-implementation:console']);
  });

  it('认领了不存在的实现 → unknown-implementation', () => {
    const issues = auditShellRegistry([{ form: 'a', implementation: 'ghost' }], ['console']);
    assert.deepEqual(issues.map((item) => item.reason), ['unknown-implementation:ghost', 'idle-implementation:console']);
  });

  it('同一个形态声明两次 → duplicate', () => {
    const forms: ShellRegistryEntry[] = [
      { form: 'a', implementation: 'console' },
      { form: 'a', implementation: 'console' },
    ];
    assert.deepEqual(auditShellRegistry(forms, ['console']).map((item) => item.reason), ['duplicate']);
  });

  it('实现闲置 → idle-implementation', () => {
    const issues = auditShellRegistry([{ form: 'a', implementation: 'console' }], ['console', 'topnav']);
    assert.deepEqual(issues.map((item) => item.reason), ['idle-implementation:topnav']);
  });

  it('自洽时返回空', () => {
    assert.deepEqual(auditShellRegistry([{ form: 'a', implementation: 'console' }], ['console']), []);
  });
});

describe('仓库里的真实登记表', () => {
  it('13 份形态声明全部认领到真实实现，没有闲置实现', () => {
    const forms: ShellRegistryEntry[] = readdirSync(shellFormsDir(FRONTEND_DIR))
      .filter((name) => name.endsWith('.json'))
      .sort()
      .map((name) => {
        const raw = JSON.parse(readFileSync(path.join(shellFormsDir(FRONTEND_DIR), name), 'utf8')) as {
          declaration?: { layout?: string };
          implementation?: string;
        };
        return { form: raw.declaration?.layout ?? name.replace(/\.json$/, ''), implementation: raw.implementation ?? '' };
      });
    const implementations = readdirSync(shellImplementationsDir(FRONTEND_DIR), { withFileTypes: true })
      .filter((item) => item.isDirectory())
      .map((item) => item.name)
      .sort();

    assert.equal(forms.length, 13);
    assert.deepEqual(implementations, ['console', 'partition', 'topnav']);
    assert.deepEqual(auditShellRegistry(forms, implementations), []);
    assert.equal(forms.filter((item) => item.implementation === 'partition').length, 11);
    assert.equal(forms.filter((item) => item.implementation === 'console').length, 1);
    assert.equal(forms.filter((item) => item.implementation === 'topnav').length, 1);
  });
});
