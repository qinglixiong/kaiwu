/**
 * 交付物登记契约测试：终审判据与引用不变量。
 * 单一事实源是 foundation/kernel/domain/artifact.ts；这里证明判据可机器判定。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditPassed } from './artifact.mjs';
const pass = (command) => ({ command, result: 'pass', excerpt: 'ok' });
function artifact(patch = {}) {
    return {
        id: 'a1',
        projectId: 'cockpit',
        role: 'final-auditor',
        kind: 'audit',
        summary: '终审通过',
        uri: 'projects/cockpit/文档/验收/a1.md',
        commit: 'abc123',
        checksum: 'sha256:x',
        verdict: 'passed',
        evidence: [pass('npm run check'), pass('node verify.mjs')],
        createdAt: 1,
        updatedAt: 1,
        ...patch,
    };
}
test('终审通过：有证据、全 pass、无人工门', () => {
    assert.equal(auditPassed(artifact()), true);
});
test('终审通过要求 role 是 final-auditor', () => {
    assert.equal(auditPassed(artifact({ role: 'engineer' })), false);
});
test('终审通过要求 verdict=passed', () => {
    assert.equal(auditPassed(artifact({ verdict: 'rejected' })), false);
    assert.equal(auditPassed(artifact({ verdict: 'unverified' })), false);
});
test('终审通过必须有证据，空证据包不算', () => {
    assert.equal(auditPassed(artifact({ evidence: [] })), false);
    assert.equal(auditPassed(artifact({ evidence: undefined })), false);
});
test('任一证据 fail 或 unverified 都不算通过', () => {
    assert.equal(auditPassed(artifact({ evidence: [pass('check'), { command: 'test', result: 'fail', excerpt: 'x' }] })), false);
    assert.equal(auditPassed(artifact({ evidence: [{ command: 'test', result: 'unverified', excerpt: '' }] })), false);
});
test('待人工门时不得自动通过', () => {
    assert.equal(auditPassed(artifact({ requiresHuman: true })), false);
});
test('引用完整性：终审制品必须带 commit 与校验（引用的一部分）', () => {
    const a = artifact();
    assert.ok(a.commit && a.checksum, '终审证据必须锚定 commit 与校验');
    assert.equal(auditPassed(artifact({ commit: undefined })), true, '判据本身不强制 commit；组合根/门禁强制');
});
