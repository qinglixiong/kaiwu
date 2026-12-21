/**
 * 账户与安全页（系统模块）：列表优先。
 * 页签一：账户清单（含待审批申请，行内调整角色 / 重置 / 停用 / 强制下线 / 审批）；
 * 页签二：我的登录设备。修改密码、邀请账号走弹窗。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ModulePageProps } from '@kernel/domain/module.ts'
import { timeText } from '@kernel/domain/format.ts'
import type { ShellRuntime } from '../../../../../shared/app/assembly.ts'
import type { AdminApi, AccountView, MeState, ProjectItemView, RoleDetailView } from '../../../../../shared/app/admin.ts'
import type { MySessionView } from '@kernel/ports/auth.ts'
import { AuthGate, PagePanel } from '../../../../../shared/ui/AuthGate.tsx'
import { Field, Notice, SelectField } from '../../../../../shared/ui/shared.tsx'
import { MfaPanel } from '../../../../../shared/ui/MfaPanel.tsx'
import { Badge } from '@frontends/web/react/ui/components/Badge.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Checkbox } from '@frontends/web/react/ui/components/Checkbox.tsx'
import { Empty } from '@frontends/web/react/ui/components/Empty.tsx'
import { Select } from '@frontends/web/react/ui/components/Select.tsx'
import { Stack } from '@frontends/web/react/ui/components/Stack.tsx'
import { TabPanel, Tabs } from '@frontends/web/react/ui/components/Tabs.tsx'
import type { TableColumn } from '@frontends/web/react/ui/components/Table.tsx'
import { Text } from '@frontends/web/react/ui/components/Text.tsx'
import { FormDialog } from '@frontends/web/react/ui/recipes/FormDialog.tsx'
import { ManagedTable } from '@frontends/web/react/ui/recipes/ManagedTable.tsx'
import { PageShell } from '@frontends/web/react/ui/recipes/PageShell.tsx'

function has(me: MeState | null, perm: string): boolean {
  const perms = me?.permissions ?? []
  return perms.includes('*') || perms.includes(perm)
}

function AccountsView({ admin }: { admin: AdminApi }) {
  const [me, setMe] = useState<MeState | null>(null)
  const [accounts, setAccounts] = useState<AccountView[]>([])
  const [roles, setRoles] = useState<RoleDetailView[]>([])
  const [sessions, setSessions] = useState<MySessionView[]>([])
  const [tab, setTab] = useState('accounts')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [lastSecret, setLastSecret] = useState<{ email: string; password: string } | null>(null)

  const [pwdOpen, setPwdOpen] = useState(false)
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [pwdError, setPwdError] = useState('')
  const [savingPwd, setSavingPwd] = useState(false)

  const [inviting, setInviting] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteName, setInviteName] = useState('')
  const [inviteRole, setInviteRole] = useState('member')
  const [inviteError, setInviteError] = useState('')
  const [inviteSaving, setInviteSaving] = useState(false)
  /** 项目授权弹窗：成员关系（元组）只动 member/project 这一个命名空间 */
  const [grantFor, setGrantFor] = useState<AccountView | null>(null)
  const [grantProjects, setGrantProjects] = useState<ProjectItemView[]>([])
  const [granted, setGranted] = useState<string[]>([])
  const [grantLoading, setGrantLoading] = useState(false)
  /** 读取成功前不允许保存：避免读取失败时把"空"当成"清空"写回去 */
  const [grantReady, setGrantReady] = useState(false)
  /** 账户清单是否成功加载过：没加载成功时不显示"还没有账号" */
  const [loaded, setLoaded] = useState(false)
  const [grantSaving, setGrantSaving] = useState(false)
  const [grantError, setGrantError] = useState('')

  const load = useCallback(async (attempt = 0): Promise<void> => {
    setError('')
    try {
      const state = await admin.me()
      setMe(state)
      if (state.authenticated) {
        // 会话列表读不到就整体走重试：把"读失败"渲染成"没有其他登录"会误导安全判断
        if (state.kind === 'session') setSessions(await admin.listSessions())
        if (has(state, 'accounts.view')) {
          setAccounts(await admin.listAccounts())
          // 角色表读不到就让整体走重试：绝不能拿空角色表渲染成"请选择"，让人误改角色
          const r = await admin.listRoles()
          setRoles(r.roles)
        }
      }
      setLoaded(true)
    } catch (e) {
      // 服务刚重启 / 网络抖动：自动重试两次，仍失败就把错误亮出来，绝不拿"空"当"没有账号"
      setLoaded(false)
      if (attempt < 2) {
        window.setTimeout(() => { void load(attempt + 1) }, 1200 * (attempt + 1))
        return
      }
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [admin])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!me) return
    const canView = has(me, 'accounts.view')
    if (!canView && me.kind === 'session') setTab('sessions')
  }, [me])

  async function run(fn: () => Promise<void>, ok = '') {
    setError(''); setNotice('')
    try { await fn(); if (ok) setNotice(ok); await load() } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  function closePwd(next: boolean) {
    setPwdOpen(next)
    if (!next) { setPwdError(''); setOldPassword(''); setNewPassword(''); setConfirm('') }
  }

  async function changePassword() {
    setPwdError(''); setError(''); setNotice('')
    if (!oldPassword) { setPwdError('请填写原密码'); return }
    if (newPassword.length < 6) { setPwdError('新密码至少 6 位'); return }
    if (newPassword !== confirm) { setPwdError('两次输入的新密码不一致'); return }
    setSavingPwd(true)
    try {
      await admin.changePassword(oldPassword, newPassword)
      closePwd(false)
      setNotice('密码已修改：其他设备上的登录已失效，下次登录请使用新密码。')
      await load()
    } catch (e) {
      setPwdError(e instanceof Error ? e.message : String(e))
    } finally {
      setSavingPwd(false)
    }
  }

  function closeInvite(next: boolean) {
    setInviting(next)
    if (!next) { setInviteEmail(''); setInviteName(''); setInviteError('') }
  }

  async function invite() {
    setInviteError(''); setError(''); setNotice(''); setLastSecret(null)
    if (!inviteEmail.trim()) { setInviteError('请填写邮箱'); return }
    setInviteSaving(true)
    try {
      const out = await admin.inviteAccount({ email: inviteEmail.trim().toLowerCase(), name: inviteName.trim() || undefined, role: inviteRole })
      if (out.mode === 'email') setNotice(`已创建账号并发送设密邮件到 ${inviteEmail}（有效期内点链接设置密码）。`)
      else if (out.initialPassword) { setLastSecret({ email: inviteEmail, password: out.initialPassword }); setNotice('已创建账号，未配置邮件通道：请把一次性初始口令交给对方，首次登录将强制改密。') }
      closeInvite(false)
      await load()
    } catch (e) {
      setInviteError(e instanceof Error ? e.message : String(e))
    } finally {
      setInviteSaving(false)
    }
  }

  async function resetPwd(userId: string, email: string) {
    setError(''); setNotice(''); setLastSecret(null)
    try {
      const out = await admin.resetAccountPassword(userId)
      if (out.mode === 'email') { setNotice(`已发送设密邮件到 ${email}。`); setLastSecret(null) }
      else if (out.initialPassword) { setLastSecret({ email, password: out.initialPassword }); setNotice('未配置邮件通道：已生成一次性初始口令，对方首次登录须改密。') }
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const openGrant = useCallback(async (a: AccountView) => {
    setGrantFor(a)
    setGrantError('')
    setGrantLoading(true)
    setGrantReady(false)
    setGranted([])
    try {
      const [projects, ids] = await Promise.all([
        admin.listProjects(),
        admin.listRelations(a.id, 'member', 'project'),
      ])
      setGrantProjects(projects)
      setGranted(ids)
      setGrantReady(true)
    } catch (error) {
      setGrantError(error instanceof Error ? error.message : '读取现有授权失败')
    } finally {
      setGrantLoading(false)
    }
  }, [admin])

  const closeGrant = useCallback(() => {
    setGrantFor(null)
    setGrantError('')
  }, [])

  const saveGrant = useCallback(async () => {
    if (!grantFor) return
    if (!grantReady) {
      setGrantError('现有授权没读成功，先关闭重开再保存，避免误清空。')
      return
    }
    setGrantSaving(true)
    setGrantError('')
    try {
      const saved = await admin.setRelations(grantFor.id, 'member', 'project', granted)
      setNotice(`已更新 ${grantFor.account} 的项目授权（${saved.length ? saved.join('、') : '无'}）。`)
      setGrantFor(null)
    } catch (error) {
      setGrantError(error instanceof Error ? error.message : '保存失败')
    } finally {
      setGrantSaving(false)
    }
  }, [admin, grantFor, granted])

  const toggleProject = useCallback((id: string, on: boolean) => {
    setGranted((prev) => on ? [...new Set([...prev, id])] : prev.filter((v) => v !== id))
  }, [])

  const roleOptions = useMemo(
    () => roles.map((r) => ({ label: r.name || r.key, value: r.key })),
    [roles],
  )
  const myAccount = accounts.find((a) => a.account === me?.label)
  const myEmail = myAccount?.email && !myAccount.email.endsWith('@users.local') && !myAccount.email.endsWith('@cockpit.local') ? myAccount.email : '未绑定真实邮箱'
  const canInvite = has(me, 'accounts.invite')
  const canViewAccounts = has(me, 'accounts.view')

  const sessionColumns: TableColumn<MySessionView>[] = [
    {
      key: 'device',
      title: '设备 / 客户端',
      render: (s) => <Text>{s.userAgent || '未知客户端'}{s.ipAddress ? ` · ${s.ipAddress}` : ''}</Text>,
    },
    {
      key: 'createdAt',
      title: '登录时间',
      colWidth: { preset: 'datetime' },
      muted: true,
      render: (s) => s.createdAt ? timeText(Date.parse(s.createdAt)) : '—',
    },
    {
      key: 'state',
      title: '状态',
      colWidth: { preset: 'tag-lg' },
      align: 'right',
      render: (s) => <Badge tone={s.current ? 'brand' : 'neutral'}>{s.current ? '当前设备' : '其他设备'}</Badge>,
    },
  ]

  const accountColumns: TableColumn<AccountView>[] = [
    {
      key: 'account',
      title: '账号',
      colWidth: { preset: 'name-md' },
      render: (a) => (
        <>
          <Text weight={500}>{a.account}</Text>
          {a.name ? <Text variant="caption" tone="tertiary"> · {a.name}</Text> : null}
        </>
      ),
    },
    { key: 'email', title: '邮箱', colWidth: { preset: 'text-md' }, muted: true, render: (a) => a.email || '—' },
    {
      key: 'role',
      title: '角色',
      colWidth: { preset: 'tag-lg' },
      render: (a) => a.pending
        ? <Text tone="secondary">待审批</Text>
        : has(me, 'accounts.role') && roleOptions.length ? (
          <Select
            items={roleOptions}
            value={a.role || 'member'}
            onValueChange={(v) => void run(async () => { await admin.setAccountRole(a.id, v) }, `已把 ${a.account} 的角色改为 ${v}。`)}
            className="hs-select-auto"
          />
        ) : <Text tone="secondary">{a.role || '—'}</Text>,
    },
    {
      key: 'state',
      title: '状态',
      colWidth: { preset: 'tag-lg' },
      render: (a) => (
        <Stack direction="row" gap={1} wrap>
          {a.pending ? <Badge tone="warn">待审批</Badge> : a.banned ? <Badge tone="danger">已停用</Badge> : <Badge tone="success">正常</Badge>}
          {!a.pending && a.mustChangePassword ? <Badge tone="warn">待改初始密码</Badge> : null}
        </Stack>
      ),
    },
    {
      key: 'actions',
      title: '',
      colWidth: { preset: 'op', fit: true, max: 360 },
      align: 'right',
      render: (a) => a.pending ? (
        <span className="hs-dash-cell-actions">
          <Button size="sm" variant="primary" onClick={() => void run(async () => { await admin.approveAccount(a.id) }, `已通过 ${a.account} 的申请。`)}>通过</Button>
          <Button size="sm" variant="ghost" onClick={() => void run(async () => { await admin.rejectAccount(a.id) }, `已拒绝 ${a.account} 的申请。`)}>拒绝</Button>
        </span>
      ) : (
        <span className="hs-dash-cell-actions">
          {has(me, 'accounts.role') ? (
            <Button size="sm" variant="ghost" onClick={() => void openGrant(a)}>项目授权</Button>
          ) : null}
          {has(me, 'accounts.reset') ? (
            <Button size="sm" variant="ghost" onClick={() => void resetPwd(a.id, a.email)}>协助重置密码</Button>
          ) : null}
          {has(me, 'accounts.ban') ? (
            <Button size="sm" variant="ghost" onClick={() => void run(async () => { await admin.setAccountBanned(a.id, !a.banned) }, a.banned ? `已启用 ${a.account}。` : `已停用 ${a.account}（其登录会话立即失效）。`)}>
              {a.banned ? '启用' : '停用'}
            </Button>
          ) : null}
          {me?.kind === 'session' ? (
            <Button size="sm" variant="ghost" onClick={() => void run(async () => { await admin.revokeAccountSessions(a.id) }, `已强制 ${a.account} 全部设备下线。`)}>强制下线</Button>
          ) : null}
        </span>
      ),
    },
  ]

  const tabItems = [
    ...(canViewAccounts ? [{ value: 'accounts', label: `账户清单（${accounts.length}）` }] : []),
    ...(me?.kind === 'session' ? [{ value: 'sessions', label: `我的登录设备（${sessions.length}）` }] : []),
    ...(me?.kind === 'session' && me.mfa?.available ? [{ value: 'mfa', label: '两步验证' }] : []),
  ]

  return (
    <>
      <PageShell
        title="账户与安全"
        description="管理自己的密码与登录设备；管理员在账户清单里邀请、审批和管理成员账号。所有敏感操作都会写入审计日志。"
        actions={
          <div className="hs-dash-row">
            <Button size="sm" variant="secondary" onClick={() => { setPwdError(''); setPwdOpen(true) }}>修改密码</Button>
            <Button size="sm" variant="ghost" onClick={() => void load()}>重新加载</Button>
            {canInvite ? <Button size="sm" variant="primary" onClick={() => { setInviteError(''); setInviting(true) }}>邀请账号</Button> : undefined}
          </div>
        }
      >
        <Stack gap={3}>
          {error ? <Notice value={error} /> : null}
          {notice ? <Notice tone="success" value={notice} /> : null}
          {lastSecret ? (
            <div className="hs-dash-code-row">
              <code className="hs-code-block">{lastSecret.password}</code>
              <Notice tone="warning" value={`账号 ${lastSecret.email} 的一次性初始口令只显示这一次；请通过安全方式交给对方，对方首次登录必须修改密码。`} />
            </div>
          ) : null}
          {me?.mustChangePassword ? <Notice tone="warning" value="当前登录使用的是管理员发放的一次性口令，请立即修改密码。" /> : null}
          <Text variant="caption" tone="secondary">
            当前登录：{me?.label || '—'} · 角色 {me?.role || '—'} · 邮箱 {myEmail}
          </Text>

          {tabItems.length ? (
            <Tabs value={tabItems.some((t) => t.value === tab) ? tab : tabItems[0].value} onValueChange={setTab} items={tabItems}>
              {canViewAccounts ? (
                <TabPanel value="accounts">
                  <ManagedTable
                    columns={accountColumns}
                    rows={accounts}
                    rowKey={(a) => a.id}
                    searchText={(a) => [a.account, a.name, a.email, a.role].filter(Boolean).join(' ').toLowerCase()}
                    searchPlaceholder="搜索账号 / 姓名 / 邮箱"
                    pageSize={20}
                    minWidth={1080}
                    empty={loaded ? (
                      <Empty
                        icon="users"
                        title="还没有账号"
                        description="点击右上角「邀请账号」添加成员；未配置邮件通道时会生成一次性初始口令。"
                      />
                    ) : (
                      <Empty
                        icon="users"
                        title="正在读取账号清单…"
                        description="若长时间没有结果，点右上角「重新加载」重试。"
                      />
                    )}
                  />
                </TabPanel>
              ) : null}
              {me?.kind === 'session' ? (
                <TabPanel value="sessions">
                  <ManagedTable
                    columns={sessionColumns}
                    rows={sessions}
                    rowKey={(s) => s.id}
                    searchText={(s) => `${s.userAgent || ''} ${s.ipAddress || ''}`.toLowerCase()}
                    searchPlaceholder="搜索设备 / IP"
                    pageSize={10}
                    minWidth={960}
                    actions={<Button size="sm" variant="secondary" onClick={() => void run(async () => { await admin.revokeOtherSessions() }, '已退出其他设备。')}>退出其他设备</Button>}
                    empty={<Empty icon="shield" title="暂无登录设备记录" />}
                  />
                </TabPanel>
              ) : null}
              {me?.kind === 'session' && me.mfa?.available ? (
                <TabPanel value="mfa">
                  <MfaPanel admin={admin} me={me} onChanged={() => load()} />
                </TabPanel>
              ) : null}
            </Tabs>
          ) : null}

          <Text variant="caption" tone="tertiary">
            忘记密码：已配置邮件通道可在登录页点「忘记密码？」；未配置时联系管理员在账户清单里「协助重置密码」。
          </Text>
        </Stack>

        <FormDialog
          open={pwdOpen}
          onOpenChange={closePwd}
          title="修改密码"
          description="保存后其他设备上的登录立即失效，下次登录请使用新密码。"
          submitText="保存新密码"
          saving={savingPwd}
          error={pwdError}
          onSubmit={() => void changePassword()}
          size="md"
        >
          <div className="hs-form-grid">
            <Field label="原密码" value={oldPassword} onChange={setOldPassword} type="password" autocomplete="current-password" full />
            <Field label="新密码" value={newPassword} onChange={setNewPassword} type="password" helper="至少 6 位" autocomplete="new-password" />
            <Field label="确认新密码" value={confirm} onChange={setConfirm} type="password" autocomplete="new-password" />
          </div>
        </FormDialog>

        <FormDialog
          open={Boolean(grantFor)}
          onOpenChange={(open) => { if (!open) closeGrant() }}
          title="项目授权"
          description="勾选后该账号可按角色权限访问这些项目的数据；未勾选的项目对它不存在（失败关闭）。"
          submitText={grantReady ? '保存授权' : '读取中…'}
          saving={grantSaving || !grantReady}
          error={grantError}
          onSubmit={() => void saveGrant()}
          size="md"
        >
          {grantLoading ? (
            <Text tone="secondary">正在读取项目与现有授权…</Text>
          ) : grantProjects.length ? (
            <Stack gap={2}>
              {grantProjects.map((p) => (
                <Checkbox
                  key={p.id}
                  label={p.name ? `${p.name}（${p.id}）` : p.id}
                  checked={granted.includes(p.id)}
                  onCheckedChange={(on) => toggleProject(p.id, on)}
                />
              ))}
            </Stack>
          ) : (
            <Text tone="secondary">还没有登记项目；先在项目页登记，再回来授权。</Text>
          )}
        </FormDialog>

        <FormDialog
          open={inviting}
          onOpenChange={closeInvite}
          title="邀请账号"
          description="配置了邮件通道时发送设密邮件；没有邮件通道时生成一次性初始口令，对方首次登录强制改密。"
          submitText="邀请 / 创建账号"
          saving={inviteSaving}
          error={inviteError}
          onSubmit={() => void invite()}
          size="md"
        >
          <div className="hs-form-grid">
            <Field label="邮箱" value={inviteEmail} onChange={setInviteEmail} type="text" placeholder="name@example.com" autocomplete="email" />
            <Field label="姓名（可选）" value={inviteName} onChange={setInviteName} type="text" autocomplete="name" />
            <SelectField label="角色" value={inviteRole} onChange={setInviteRole} options={roleOptions} full />
          </div>
        </FormDialog>
      </PageShell>
    </>
  )
}

export default function AccountsRoute({ runtime }: ModulePageProps) {
  const { admin } = runtime as ShellRuntime
  if (!admin) return <PagePanel><Text tone="secondary">未接入账户体系</Text></PagePanel>
  return (
    <AuthGate admin={admin}>
      <PagePanel>
        <AccountsView admin={admin} />
      </PagePanel>
    </AuthGate>
  )
}
