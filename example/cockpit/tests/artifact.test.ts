/**
 * 驾驶舱交付物登记测试：黑板制品区的运行时行为（规则 §20 R18）。
 * 字段契约与终审判据在地基 artifact.ts，这里验服务层的引用完整性与回放链。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDashboardService } from '../shared/app/service.ts'
import { MemSource } from './_mem-source.ts'
import type { Artifact, Project } from '../shared/domain/types.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import { UlidGenerator } from '@kernel/defaults/id.ts'
import { SystemClock } from '@kernel/defaults/clock.ts'

function make(clock: Clock = new SystemClock()) {
  const svc = createDashboardService({
    projects: new MemSource<Project>(), tasks: new MemSource<never>(), leases: new MemSource<never>(),
    decisions: new MemSource<never>(), statuses: new MemSource<never>(), workspaces: new MemSource<never>(),
    logs: new MemSource<never>(), services: new MemSource<never>(), serviceHistory: new MemSource<never>(),
    bindings: new MemSource<never>(), configs: new MemSource<never>(), credentials: new MemSource<never>(),
    helpdocs: new MemSource<never>(), controlplanes: new MemSource<never>(), runtimeIds: new MemSource<never>(),
    ledger: new MemSource<never>(), ledgerCategories: new MemSource<never>(), artifacts: new MemSource<Artifact>(),
    ids: new UlidGenerator(), clock,
  })
  return svc
}

const base = {
  projectId: 'cockpit', kind: 'prd', summary: '产品约定', uri: 'docs/prd.md',
  commit: 'abc', checksum: 'sha256:x',
}

test('登记交付物：uri 必填，缺 uri 拒绝', async () => {
  const svc = make()
  await assert.rejects(() => svc.registerArtifact({ ...base, role: 'product-manager', uri: '' } as never), /uri/)
  const a = await svc.registerArtifact({ ...base, role: 'product-manager' } as never)
  assert.equal(a.role, 'product-manager')
  assert.ok(a.id && a.createdAt)
})

test('终审证据包不能含未验证项', async () => {
  const svc = make()
  await assert.rejects(() => svc.registerArtifact({
    ...base, kind: 'audit', role: 'final-auditor', verdict: 'passed',
    evidence: [{ command: 'x', result: 'unverified', excerpt: '' }],
  } as never), /未验证/)
})

test('回放链沿 refIds 追溯源头，且防环', async () => {
  const svc = make()
  const a = await svc.registerArtifact({ ...base, role: 'architect', kind: 'design', summary: '源头' } as never)
  const b = await svc.registerArtifact({ ...base, role: 'engineer', kind: 'code', summary: '实现', refIds: [a.id] } as never)
  const chain = await svc.artifactChain(b.id)
  assert.deepEqual(chain.map((x) => x.id), [a.id, b.id])
  // 自环不无限递归
  const c = await svc.registerArtifact({ ...base, role: 'reviewer', kind: 'review', refIds: [b.id, b.id] } as never)
  assert.equal((await svc.artifactChain(c.id)).length, 3)
})

test('hasAudit：只有终审通过且证据全 pass 才算', async () => {
  const svc = make()
  assert.equal(await svc.hasAudit('cockpit'), false)
  await svc.registerArtifact({
    ...base, kind: 'audit', role: 'final-auditor', verdict: 'passed',
    evidence: [{ command: 'npm run check', result: 'pass', excerpt: 'ok' }],
  } as never)
  assert.equal(await svc.hasAudit('cockpit'), true)
})

test('按项目与角色过滤交付物', async () => {
  const svc = make()
  await svc.registerArtifact({ ...base, role: 'product-manager' } as never)
  await svc.registerArtifact({ ...base, role: 'engineer' } as never)
  await svc.registerArtifact({ ...base, projectId: 'other', role: 'engineer' } as never)
  assert.equal((await svc.listArtifacts('cockpit')).length, 2)
  assert.equal((await svc.listArtifacts('cockpit', { role: 'engineer' })).length, 1)
})
