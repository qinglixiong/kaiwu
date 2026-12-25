import test from 'node:test';
import assert from 'node:assert/strict';
import { defineCrudModule, ForbiddenError } from '../src/index.mjs';
import { ConflictError } from '#d06';
import { systemAdminContractsByName, defineResourceContract } from '#b07';

const admin = { id: 'u-admin', perms: ['*'], allScope: true };

function fieldsFor(contract) {
  const names = contract.fields.filter((f) => f.persist !== false).map((f) => f.name);
  const all = ['id', ...names, 'tenantId'];
  if (contract.softDelete) all.push(contract.softDelete.deletedField, contract.softDelete.deletedAtField);
  if (contract.timestamps) all.push(contract.timestamps.createdAt, contract.timestamps.updatedAt);
  if (!contract.readOnly) all.push('version');
  return all;
}

function createLocalSource(fields, versioned) {
  const rows = new Map();
  return {
    fields,
    async get(id) { return rows.has(id) ? structuredClone(rows.get(id)) : null; },
    async list() { return { rows: [...rows.values()].map((r) => structuredClone(r)) }; },
    async save(entity, options = {}) {
      const current = rows.get(entity.id) ?? null;
      const copy = structuredClone(entity);
      if (versioned) {
        if (current) {
          if (options.expectVersion !== undefined && options.expectVersion !== current.version) {
            throw new ConflictError(`期望 ${options.expectVersion} 实际 ${current.version}`, options.expectVersion, current.version);
          }
          copy.version = current.version + 1;
        } else copy.version = 1;
      }
      rows.set(copy.id, copy);
      return structuredClone(copy);
    },
    async remove(id) { rows.delete(id); },
  };
}

function setup(name, customContract = null) {
  const contract = customContract ?? systemAdminContractsByName[name] ?? systemAdminContractsByName['audit-logs'];
  const source = createLocalSource(fieldsFor(contract), !contract.readOnly);
  let seq = 0;
  const audits = [];
  const events = [];
  const base = {
    ids: { newId: () => `id${++seq}` },
    clock: { now: () => 1700000000000 + seq },
    policy: { can: () => true, scope: () => ({ allScope: true, userId: null, deptIds: [] }) },
    audit: { record: (entry) => audits.push(entry) },
    events: { emit: (ev) => events.push(ev) },
  };
  const mod = defineCrudModule(contract, { ...base, source });
  return { mod, source, audits, events, contract };
}

test('S28 虚拟字段：password 不落库、不回传、不进审计/事件/导出；仅改密不升版本', async () => {
  const { mod, source, audits, events } = setup('users');
  const created = await mod.add({ user: admin }, { account: 'alice', name: 'Alice', role: 'viewer', status: 'active', password: 'secret1' });
  assert.equal(created.account, 'alice');
  assert.equal('password' in created, false);
  const stored = await source.get(created.id);
  assert.equal('password' in stored, false);
  assert.equal(JSON.stringify(stored).includes('secret1'), false);
  assert.equal(JSON.stringify(audits).includes('secret1'), false);
  assert.equal(JSON.stringify(events).includes('secret1'), false);
  const listed = await mod.list({ user: admin }, {});
  assert.equal('password' in listed.rows[0], false);
  const page = await mod.page({ user: admin }, {});
  assert.equal('password' in page.rows[0], false);
  const exported = await mod.exportRows({ user: admin }, {});
  assert.equal(exported.columns.includes('password'), false);
  assert.equal(exported.csv.includes('secret1'), false);

  const beforeVersion = stored.version;
  const onlyPassword = await mod.update({ user: admin }, { id: created.id, values: { password: 'newpass1' } });
  assert.equal(onlyPassword.version, beforeVersion);
  assert.equal(onlyPassword.password, undefined);
  assert.equal((await source.get(created.id)).version, beforeVersion);

  const both = await mod.update({ user: admin }, { id: created.id, values: { name: 'Alice2', password: 'newpass2' } });
  assert.equal(both.name, 'Alice2');
  assert.equal(both.password, undefined);
  assert.equal((await source.get(created.id)).version, beforeVersion + 1);
  assert.equal(JSON.stringify(await source.get(created.id)).includes('newpass'), false);
});

test('S28 只读资源：audit-logs 所有写动作 403，查询仍可用', async () => {
  const { mod, source } = setup('audit-logs');
  await source.save({ id: 'a1', resource: 'orders', action: 'add', resourceId: 'r1', actorId: 'u1', at: 1, tenantId: 't1', before: null, after: null });
  const page = await mod.page({ user: admin }, {});
  assert.equal(page.total, 1);
  for (const call of [
    () => mod.add({ user: admin }, { resource: 'x', action: 'y' }),
    () => mod.update({ user: admin }, { id: 'a1', values: { action: 'z' } }),
    () => mod.remove({ user: admin }, { id: 'a1' }),
    () => mod.batchRemove({ user: admin }, { ids: ['a1'] }),
    () => mod.purge({ user: admin }, { id: 'a1' }),
  ]) {
    await assert.rejects(call, (e) => e instanceof ForbiddenError && e.status === 403);
  }
});

test('S28 回收站查询：deleted:true 返回已删行，默认与 deleted:false 仅活动行', async () => {
  const contract = defineResourceContract({
    name: 'notes', title: '笔记', softDelete: true, timestamps: true,
    fields: [{ name: 'title', label: '标题', type: 'string', required: true }],
  });
  const { mod } = setup(null, contract);
  const r1 = await mod.add({ user: admin }, { title: '保留' });
  const r2 = await mod.add({ user: admin }, { title: '已删' });
  await mod.remove({ user: admin }, { id: r2.id, version: r2.version });
  const active = await mod.page({ user: admin }, {});
  assert.equal(active.total, 1);
  assert.equal(active.rows[0].id, r1.id);
  const activeExplicit = await mod.page({ user: admin }, { deleted: false });
  assert.equal(activeExplicit.total, 1);
  const trash = await mod.page({ user: admin }, { deleted: true });
  assert.equal(trash.total, 1);
  assert.equal(trash.rows[0].id, r2.id);
  assert.equal(trash.rows[0].deleted, true);
  const all = await mod.list({ user: admin }, { deleted: true });
  assert.equal(all.rows.length, 1);
  const restored = await mod.restore({ user: admin }, { id: r2.id, version: trash.rows[0].version });
  assert.equal(restored.deleted, false);
  assert.equal((await mod.page({ user: admin }, {})).total, 2);
});
