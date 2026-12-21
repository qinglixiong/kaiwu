/**
 * 角色与权限页（系统模块）：列表呈现内置三档（admin / member / viewer）与自定义角色。
 * 权限点勾选在弹窗中完成；admin 角色固定全部权限不可改；内置角色只读。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ModulePageProps } from '@kernel/domain/module.ts'
import type { ShellRuntime } from '../../../../../shared/app/assembly.ts'
import type { AdminApi, MeState, RoleDetailView } from '../../../../../shared/app/admin.ts'
import type { PermissionView } from '@kernel/ports/admin.ts'
import { AuthGate, PagePanel } from '../../../../../shared/ui/AuthGate.tsx'
import { Field, Notice } from '../../../../../shared/ui/shared.tsx'
import { Checkbox } from '@frontends/web/react/ui/components/Checkbox.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Badge } from '@frontends/web/react/ui/components/Badge.tsx'
import { Dialog } from '@frontends/web/react/ui/components/Dialog.tsx'
import { Empty } from '@frontends/web/react/ui/components/Empty.tsx'
import { Text } from '@frontends/web/react/ui/components/Text.tsx'
import { Stack } from '@frontends/web/react/ui/components/Stack.tsx'
import type { TableColumn } from '@frontends/web/react/ui/components/Table.tsx'
import { ManagedTable } from '@frontends/web/react/ui/recipes/ManagedTable.tsx'
import { PageShell } from '@frontends/web/react/ui/recipes/PageShell.tsx'
import { FormDialog } from '@frontends/web/react/ui/recipes/FormDialog.tsx'
import { confirm } from '@frontends/web/react/ui/hooks/useConfirm.tsx'

function allowed(me: MeState | null, perm: string): boolean {
  const perms = me?.permissions ?? []
  return perms.includes('*') || perms.includes(perm)
}

function RolesView({ admin }: { admin: AdminApi }) {
  const [me, setMe] = useState<MeState | null>(null)
  const [roles, setRoles] = useState<RoleDetailView[]>([])
  const [perms, setPerms] = useState<PermissionView[]>([])
  const [drafts, setDrafts] = useState<Record<string, string[]>>({})
  const [creating, setCreating] = useState(false)
  const [newKey, setNewKey] = useState('')
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [permRoleKey, setPermRoleKey] = useState('')
  const [permSaving, setPermSaving] = useState(false)
  const [error, setError] = useState('')
  const [createError, setCreateError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const state = await admin.me()
      setMe(state)
      if (!state.authenticated) return
      if (!allowed(state, 'roles.view')) return
      const out = await admin.listRoles()
      setRoles(out.roles)
      setPerms(out.permissions)
      const map: Record<string, string[]> = {}
      for (const r of out.roles) map[r.key] = [...r.permissions]
      setDrafts(map)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [admin])

  useEffect(() => { void load() }, [load])

  async function run(fn: () => Promise<void>, ok: string) {
    setError(''); setNotice('')
    try { await fn(); setNotice(ok); await load() } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  function toggle(key: string, perm: string, on: boolean) {
    setDrafts((prev) => {
      const cur = new Set(prev[key] ?? [])
      if (on) cur.add(perm); else cur.delete(perm)
      return { ...prev, [key]: [...cur] }
    })
  }

  function closeCreate(next: boolean) {
    setCreating(next)
    if (!next) { setNewKey(''); setNewName(''); setNewDesc(''); setCreateError('') }
  }

  async function createCustom() {
    const key = newKey.trim().toLowerCase()
    setCreateError('')
    if (!/^[a-z][a-z0-9_-]{1,30}$/.test(key)) { setCreateError('角色标识需为小写字母开头的英文/数字/下划线（2~31 位）'); return }
    if (!newName.trim()) { setCreateError('请填写角色名称'); return }
    setSaving(true)
    try {
      await admin.upsertRole({ key, name: newName.trim(), description: newDesc.trim() || undefined, permissions: [] })
      setNotice(`已新建角色 ${newName.trim()}（${key}），请点击「配置权限」勾选后保存。`)
      closeCreate(false)
      await load()
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  async function savePerms() {
    const role = roles.find((r) => r.key === permRoleKey)
    if (!role) return
    setError(''); setNotice(''); setPermSaving(true)
    try {
      await admin.upsertRole({ key: role.key, name: role.name, description: role.description, permissions: drafts[role.key] ?? role.permissions })
      setNotice(`已保存角色 ${role.name} 的权限。`)
      setPermRoleKey('')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setPermSaving(false)
    }
  }

  const canView = allowed(me, 'roles.view')
  const canManage = allowed(me, 'roles.manage')
  const groups = useMemo(() => [...new Set(perms.map((p) => p.group))], [perms])
  const currentRole = roles.find((r) => r.key === permRoleKey)
  const currentList = currentRole ? (drafts[currentRole.key] ?? currentRole.permissions) : []
  const currentReadOnly = !currentRole || !canManage || currentRole.permissions.includes('*') || Boolean(currentRole.builtin)

  const columns: TableColumn<RoleDetailView>[] = [
    {
      key: 'name',
      title: '角色名称',
      colWidth: { preset: 'name-md' },
      render: (r) => (
        <>
          <Text weight={500}>{r.name}</Text>
          <Text variant="caption" tone="tertiary"> · {r.key}</Text>
        </>
      ),
    },
    {
      key: 'type',
      title: '类型',
      colWidth: { preset: 'tag-md' },
      render: (r) => <Badge tone={r.builtin ? 'brand' : 'neutral'}>{r.builtin ? '内置' : '自定义'}</Badge>,
    },
    {
      key: 'permissions',
      title: '权限',
      colWidth: { preset: 'tag-md' },
      render: (r) => r.permissions.includes('*')
        ? <Badge tone="success">全部权限</Badge>
        : <Text tone="secondary">{r.permissions.length} / {perms.length}</Text>,
    },
    { key: 'description', title: '说明', muted: true, render: (r) => r.description || '—' },
    {
      key: 'actions',
      title: '',
      colWidth: { preset: 'op', fit: true, max: 260 },
      align: 'right',
      render: (r) => (
        <span className="hs-dash-cell-actions">
          <Button size="sm" variant="secondary" onClick={() => { setPermRoleKey(r.key) }}>
            {canManage && !r.builtin && !r.permissions.includes('*') ? '配置权限' : '查看权限'}
          </Button>
          {canManage && !r.builtin ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void confirm({
                  title: `删除角色「${r.name}」？`,
                  description: '原属该角色的账号需要重新分配角色。',
                  confirmLabel: '删除',
                  danger: true,
                }).then((ok) => {
                  if (ok) void run(async () => { await admin.removeRole(r.key) }, `已删除角色 ${r.name}。`)
                })
              }}
            >
              删除
            </Button>
          ) : null}
        </span>
      ),
    },
  ]

  return (
    <>
      <PageShell
        title="角色与权限"
        description="角色决定账号能做什么：内置管理员、成员、访客三档；也可新建自定义角色，按组勾选权限点。"
        actions={canManage ? <Button size="sm" variant="primary" onClick={() => { setCreateError(''); setCreating(true) }}>新建角色</Button> : undefined}
      >
        <Stack gap={3}>
          {error ? <Notice value={error} /> : null}
          {notice ? <Notice tone="success" value={notice} /> : null}
          {!canView ? (
            <Notice tone="info" value="当前账号没有查看角色的权限。" />
          ) : (
            <ManagedTable
              columns={columns}
              rows={roles}
              rowKey={(r) => r.key}
              searchText={(r) => [r.name, r.key, r.description].filter(Boolean).join(' ').toLowerCase()}
              searchPlaceholder="搜索角色名称 / 标识"
              pageSize={20}
              minWidth={880}
              empty={<Empty icon="shield" title="还没有角色" description="点击右上角「新建角色」创建自定义角色。" />}
            />
          )}
        </Stack>

        <Dialog
          open={Boolean(permRoleKey)}
          onOpenChange={(open) => { if (!open) setPermRoleKey('') }}
          title={currentRole ? `${currentReadOnly ? '查看' : '配置'}权限 · ${currentRole.name}` : '权限'}
          description={currentReadOnly
            ? (currentRole?.permissions.includes('*') ? '管理员拥有全部权限点（*），不可修改。' : currentRole?.builtin ? '内置角色的权限固定不可修改。' : '当前账号只有查看权限。')
            : '勾选该角色可以使用的权限点，保存后立即对该角色下的账号生效。'}
          size="lg"
          footer={
            <div className="hs-dash-row is-end">
              <Button size="sm" variant="secondary" onClick={() => setPermRoleKey('')}>{currentReadOnly ? '关闭' : '取消'}</Button>
              {currentReadOnly ? null : <Button size="sm" variant="primary" disabled={permSaving} onClick={() => void savePerms()}>{permSaving ? '保存中…' : '保存权限'}</Button>}
            </div>
          }
        >
          {currentRole?.permissions.includes('*') ? (
            <Text tone="secondary">管理员拥有全部权限点（*），不可修改。</Text>
          ) : (
            <div className="hs-dash-perm-groups">
              {groups.map((g) => (
                <div key={g} className="hs-dash-perm-group">
                  <Text variant="caption" tone="tertiary" weight={600}>{g}</Text>
                  <div className="hs-dash-perm-grid">
                    {perms.filter((p) => p.group === g).map((p) => (
                      <Checkbox
                        key={p.key}
                        label={p.label}
                        checked={currentList.includes(p.key)}
                        disabled={currentReadOnly}
                        onCheckedChange={(c) => toggle(permRoleKey, p.key, c)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Dialog>

        <FormDialog
          open={creating}
          onOpenChange={closeCreate}
          title="新建自定义角色"
          description="先创建角色，再在列表行点「配置权限」勾选权限点；保存前不会影响任何账号。"
          submitText="新建角色"
          saving={saving}
          error={createError}
          onSubmit={() => void createCustom()}
          size="md"
        >
          <div className="hs-form-grid">
            <Field label="角色标识（英文小写，如 operator）" value={newKey} onChange={setNewKey} type="text" />
            <Field label="角色名称（如 运营）" value={newName} onChange={setNewName} type="text" />
            <Field label="说明（可选）" value={newDesc} onChange={setNewDesc} type="text" full />
          </div>
        </FormDialog>
      </PageShell>
    </>
  )
}

export default function RolesRoute({ runtime }: ModulePageProps) {
  const { admin } = runtime as ShellRuntime
  if (!admin) return <PagePanel><Text tone="secondary">未接入账户体系</Text></PagePanel>
  return (
    <AuthGate admin={admin}>
      <PagePanel>
        <RolesView admin={admin} />
      </PagePanel>
    </AuthGate>
  )
}
