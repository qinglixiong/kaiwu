/**
 * 项目工作台：项目是主表，工作协作（当前状态 / 任务预约 / 进展 / 决策）与服务配置都是项目子表。
 * 所有业务记录挂 projectId；正常表格列表 + 弹窗维护，不预造空页签。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AdminApi, MeState } from '../../../../shared/app/admin.ts'
import type { DashboardService } from '../../../../shared/app/service.ts'
import type { AdapterDescriptor, AdapterField, ServiceCapability } from '@kernel/ports/service-adapter.ts'
import type {
  Brief, ConfigItem, Decision, ProgressEntry, ProgressType, Project, ProjectConfig, ProjectServiceView, Task, TaskStatus,
} from '../../../../shared/domain/types.ts'
import { Field, Notice, SelectField } from '../../../../shared/ui/shared.tsx'
import { Badge } from '@frontends/web/react/ui/components/Badge.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Empty } from '@frontends/web/react/ui/components/Empty.tsx'
import { Stack } from '@frontends/web/react/ui/components/Stack.tsx'
import { TabPanel, Tabs } from '@frontends/web/react/ui/components/Tabs.tsx'
import { Text } from '@frontends/web/react/ui/components/Text.tsx'
import type { TableColumn } from '@frontends/web/react/ui/components/Table.tsx'
import { FormDialog } from '@frontends/web/react/ui/recipes/FormDialog.tsx'
import { ManagedTable } from '@frontends/web/react/ui/recipes/ManagedTable.tsx'
import { PageShell } from '@frontends/web/react/ui/recipes/PageShell.tsx'
import { Section } from '@frontends/web/react/ui/recipes/Section.tsx'
import { confirm } from '@frontends/web/react/ui/hooks/useConfirm.tsx'

type CapabilityOption = { key: ServiceCapability; label: string; description: string }

const STATUS_LABEL: Record<TaskStatus, string> = {
  ready: '待开始', doing: '进行中', verifying: '待验收', blocked: '受阻', done: '已完成', archived: '已归档',
}
const PROGRESS_LABEL: Record<ProgressType, string> = {
  start: '开工声明', change: '修改登记', progress: '进展', handoff: '交接',
}
const FALLBACK_CAPS: CapabilityOption[] = [
  { key: 'mail', label: '邮件', description: '' },
  { key: 'sms', label: '短信', description: '' },
  { key: 'database', label: '数据库', description: '' },
  { key: 'storage', label: '对象存储', description: '' },
  { key: 'deploy', label: '部署', description: '' },
  { key: 'credential', label: '通用凭据', description: '' },
]

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function emptyValues(fields: readonly AdapterField[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of fields) out[f.key] = f.defaultValue !== undefined ? String(f.defaultValue) : ''
  return out
}

function emptyConfig(projectId: string): ProjectConfig {
  return { id: projectId, projectId, items: [], updatedAt: 0 }
}

function fmtTime(ms?: number): string {
  if (!ms) return '—'
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function ProjectConfigPage({ dashboard, admin, path, navigate }: {
  dashboard: DashboardService
  admin: AdminApi
  path: string
  navigate: (path: string) => void
}) {
  const projectId = decodeURIComponent(path.split('/')[2] ?? '') || 'cockpit'
  const [me, setMe] = useState<MeState | null>(null)
  const actor = me?.label || '人工'
  const [project, setProject] = useState<Project | null>(null)
  const [brief, setBrief] = useState<Brief | null>(null)
  const [services, setServices] = useState<ProjectServiceView[]>([])
  const [config, setConfig] = useState<ProjectConfig>(() => emptyConfig(projectId))
  const [tasks, setTasks] = useState<Task[]>([])
  const [progress, setProgress] = useState<ProgressEntry[]>([])
  const [decisions, setDecisions] = useState<Decision[]>([])
  const [caps, setCaps] = useState<readonly CapabilityOption[]>(FALLBACK_CAPS)
  const [adapters, setAdapters] = useState<AdapterDescriptor[]>([])
  const [tab, setTab] = useState('work')
  const [subTab, setSubTab] = useState('services')
  const [devTab, setDevTab] = useState('tasks')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // 服务弹窗
  const [svcOpen, setSvcOpen] = useState(false)
  const [svcEditingId, setSvcEditingId] = useState('')
  const [svcName, setSvcName] = useState('')
  const [svcKind, setSvcKind] = useState('mail')
  const [svcAdapter, setSvcAdapter] = useState('')
  const [svcSecret, setSvcSecret] = useState('')
  const [svcNote, setSvcNote] = useState('')
  const [svcStatus, setSvcStatus] = useState<'enabled' | 'disabled'>('enabled')
  const [svcConfig, setSvcConfig] = useState<Record<string, string>>({})
  const [svcError, setSvcError] = useState('')
  const [svcSaving, setSvcSaving] = useState(false)

  // 配置弹窗
  const [cfgOpen, setCfgOpen] = useState(false)
  const [cfgEditingKey, setCfgEditingKey] = useState('')
  const [cfgKey, setCfgKey] = useState('')
  const [cfgLabel, setCfgLabel] = useState('')
  const [cfgSource, setCfgSource] = useState<'value' | 'service'>('value')
  const [cfgValue, setCfgValue] = useState('')
  const [cfgFromServiceId, setCfgFromServiceId] = useState('')
  const [cfgNote, setCfgNote] = useState('')
  const [cfgError, setCfgError] = useState('')
  const [cfgSaving, setCfgSaving] = useState(false)

  // 任务弹窗
  const [taskOpen, setTaskOpen] = useState(false)
  const [taskEditingId, setTaskEditingId] = useState('')
  const [taskGoal, setTaskGoal] = useState('')
  const [taskStatus, setTaskStatus] = useState<TaskStatus>('ready')
  const [taskScope, setTaskScope] = useState('')
  const [taskNext, setTaskNext] = useState('')
  const [taskError, setTaskError] = useState('')
  const [taskSaving, setTaskSaving] = useState(false)

  // 进展弹窗
  const [progOpen, setProgOpen] = useState(false)
  const [progType, setProgType] = useState<ProgressType>('progress')
  const [progTaskId, setProgTaskId] = useState('')
  const [progActor, setProgActor] = useState('')
  const [progContent, setProgContent] = useState('')
  const [progNext, setProgNext] = useState('')
  const [progError, setProgError] = useState('')
  const [progSaving, setProgSaving] = useState(false)

  // 决策弹窗
  const [decOpen, setDecOpen] = useState(false)
  const [decTitle, setDecTitle] = useState('')
  const [decContent, setDecContent] = useState('')
  const [decActor, setDecActor] = useState('')
  const [decError, setDecError] = useState('')
  const [decSaving, setDecSaving] = useState(false)

  // 状态弹窗
  const [statusOpen, setStatusOpen] = useState(false)
  const [stSummary, setStSummary] = useState('')
  const [stNext, setStNext] = useState('')
  const [stError, setStError] = useState('')
  const [stSaving, setStSaving] = useState(false)

  const load = useCallback(async () => {
    setError('')
    try {
      // 工作台首屏一次聚合请求拿全：避免 8 个 RPC 并发打云函数/数据库（热铁盒每次调用都是独立冷启动）。
      const [state, wb] = await Promise.all([
        admin.me().catch(() => null),
        dashboard.workbench(projectId),
      ])
      setMe(state)
      setProject(wb.project)
      setBrief(wb.brief)
      setServices(wb.services)
      setConfig(wb.config)
      setTasks(wb.tasks)
      setProgress(wb.progress)
      setDecisions(wb.decisions)
      if (wb.capabilities?.length) setCaps(wb.capabilities as readonly CapabilityOption[])
      setAdapters(wb.adapters)
    } catch (e) {
      setError(errorText(e))
    }
  }, [admin, dashboard, projectId])

  useEffect(() => { void load() }, [load])

  const capLabel = (key: string) => caps.find((c) => c.key === key)?.label ?? key
  const adapterLabel = (key?: string) => adapters.find((a) => a.key === key)?.name ?? (key ? key : '—')
  const serviceName = (id?: string) => services.find((s) => s.id === id)?.name ?? (id ? `服务不存在（${id}）` : '—')
  const capAdapters = useMemo(() => adapters.filter((a) => a.capability === svcKind), [adapters, svcKind])
  const currentAdapter = useMemo(() => adapters.find((a) => a.key === svcAdapter), [adapters, svcAdapter])
  const adapterFields = useMemo(
    () => (currentAdapter?.fields ?? []).filter((f) => f.type !== 'secret'),
    [currentAdapter],
  )

  // ---------- 服务 ----------
  function openCreateService() {
    setSvcError('')
    setSvcEditingId('')
    setSvcName('')
    setSvcKind(caps[0]?.key ?? 'mail')
    setSvcAdapter('')
    setSvcSecret('')
    setSvcNote('')
    setSvcStatus('enabled')
    setSvcConfig({})
    setSvcOpen(true)
  }

  function editService(s: ProjectServiceView) {
    setSvcError('')
    setSvcEditingId(s.id)
    setSvcName(s.name)
    setSvcKind(s.kind)
    setSvcAdapter(s.adapter || '')
    setSvcSecret('')
    setSvcNote(s.note || '')
    setSvcStatus(s.status)
    const cfg = (s.attrs?.config ?? {}) as Record<string, unknown>
    const vals: Record<string, string> = {}
    for (const [k, v] of Object.entries(cfg)) vals[k] = v == null ? '' : String(v)
    setSvcConfig(vals)
    setSvcOpen(true)
  }

  async function saveService() {
    setSvcError('')
    if (!svcName.trim()) { setSvcError('请填写服务名称'); return }
    if (!svcEditingId && !svcSecret.trim()) { setSvcError('请填写密钥/凭据'); return }
    for (const f of adapterFields) {
      if (f.required && !(svcConfig[f.key] ?? '').trim()) { setSvcError(`请填写：${f.label}`); return }
    }
    setSvcSaving(true)
    try {
      const attrs = { config: svcConfig }
      if (svcEditingId) {
        await dashboard.updateProjectService(svcEditingId, {
          name: svcName.trim(),
          kind: svcKind,
          adapter: svcAdapter,
          note: svcNote.trim(),
          secret: svcSecret.trim() || undefined,
          status: svcStatus,
          attrs,
        }, actor)
        setNotice('项目服务已更新。')
      } else {
        await dashboard.registerProjectService(projectId, {
          name: svcName.trim(),
          kind: svcKind,
          adapter: svcAdapter || undefined,
          note: svcNote.trim(),
          secret: svcSecret,
          status: svcStatus,
          attrs,
        }, actor)
        setNotice('项目服务已登记。')
      }
      setSvcOpen(false)
      await load()
    } catch (e) {
      setSvcError(errorText(e))
    } finally {
      setSvcSaving(false)
    }
  }

  async function revealSecret(s: ProjectServiceView) {
    setError(''); setNotice('')
    try {
      const out = await dashboard.revealProjectServiceSecret(projectId, s.id)
      setNotice(`「${s.name}」当前密钥：${out.value}`)
    } catch (e) {
      setError(errorText(e))
    }
  }

  async function toggleService(s: ProjectServiceView) {
    if (s.status === 'enabled' && s.referenceKeys.length) {
      const ok = await confirm({
        title: `停用服务「${s.name}」？`,
        description: `正被运行配置引用：${s.referenceKeys.join('、')}。停用后引用它的配置将无法下发。`,
        confirmLabel: '仍要停用',
        danger: true,
      })
      if (!ok) return
    }
    setError(''); setNotice('')
    try {
      await dashboard.updateProjectService(s.id, { status: s.status === 'enabled' ? 'disabled' : 'enabled' }, actor)
      setNotice(s.status === 'enabled' ? '服务已停用。' : '服务已启用。')
      await load()
    } catch (e) { setError(errorText(e)) }
  }

  async function removeService(s: ProjectServiceView) {
    if (s.referenceKeys.length) { setError(`服务「${s.name}」正被运行配置引用：${s.referenceKeys.join('、')}，请先解除引用。`); return }
    if (!await confirm({ title: `删除服务「${s.name}」？`, description: '删除后不可恢复。', confirmLabel: '删除', danger: true })) return
    setError(''); setNotice('')
    try {
      await dashboard.removeProjectService(s.id, actor)
      setNotice('服务已删除。')
      await load()
    } catch (e) { setError(errorText(e)) }
  }

  // ---------- 运行配置 ----------
  function openAddConfig() {
    setCfgError(''); setCfgEditingKey(''); setCfgKey(''); setCfgLabel(''); setCfgSource('value'); setCfgValue(''); setCfgFromServiceId(''); setCfgNote(''); setCfgOpen(true)
  }
  function editConfig(i: ConfigItem) {
    setCfgError(''); setCfgEditingKey(i.key); setCfgKey(i.key); setCfgLabel(i.label)
    setCfgSource(i.fromServiceId || i.fromShared ? 'service' : 'value')
    setCfgValue(i.value ?? '')
    setCfgFromServiceId(i.fromServiceId || services.find((s) => s.name === i.fromShared)?.id || '')
    setCfgNote(i.note ?? ''); setCfgOpen(true)
  }
  async function saveConfig() {
    setCfgError('')
    if (!cfgKey.trim()) { setCfgError('请填写配置名（环境变量名）'); return }
    if (cfgSource === 'service' && !cfgFromServiceId) { setCfgError('请选择一条本项目服务'); return }
    if (cfgSource === 'value' && !cfgValue) { setCfgError('请填写配置值'); return }
    setCfgSaving(true)
    try {
      await dashboard.setConfigItem(projectId, {
        key: cfgKey.trim(), label: cfgLabel.trim() || cfgKey.trim(),
        value: cfgSource === 'value' ? cfgValue : undefined,
        fromServiceId: cfgSource === 'service' ? cfgFromServiceId : undefined,
        note: cfgNote.trim() || undefined,
      })
      setCfgOpen(false); setNotice('运行配置已保存。'); await load()
    } catch (e) { setCfgError(errorText(e)) } finally { setCfgSaving(false) }
  }
  async function removeConfig(i: ConfigItem) {
    if (!await confirm({ title: `删除配置项 ${i.key}？`, description: '删除后使用该配置的服务将无法下发该值。', confirmLabel: '删除', danger: true })) return
    setError(''); setNotice('')
    try { await dashboard.removeConfigItem(projectId, i.key); setNotice('配置项已删除。'); await load() } catch (e) { setError(errorText(e)) }
  }

  // ---------- 任务 ----------
  function openCreateTask() {
    setTaskError(''); setTaskEditingId(''); setTaskGoal(''); setTaskStatus('ready'); setTaskScope(''); setTaskNext(''); setTaskOpen(true)
  }
  function editTask(t: Task) {
    setTaskError(''); setTaskEditingId(t.id); setTaskGoal(t.goal); setTaskStatus(t.status); setTaskScope(t.scope ?? t.boundary ?? ''); setTaskNext(t.nextStep ?? ''); setTaskOpen(true)
  }
  async function saveTask() {
    setTaskError('')
    if (!taskGoal.trim()) { setTaskError('请填写任务目标'); return }
    setTaskSaving(true)
    try {
      if (taskEditingId) {
        await dashboard.updateTask(taskEditingId, {
          goal: taskGoal.trim(), status: taskStatus, scope: taskScope.trim(), nextStep: taskNext.trim(), force: true, actor,
        })
        setNotice('任务已更新。')
      } else {
        await dashboard.createTask({
          projectId, goal: taskGoal.trim(), scope: taskScope.trim(), nextStep: taskNext.trim(), createdBy: actor,
        })
        setNotice('任务已创建。')
      }
      setTaskOpen(false); await load()
    } catch (e) { setTaskError(errorText(e)) } finally { setTaskSaving(false) }
  }
  async function claimTask(t: Task) {
    setError(''); setNotice('')
    try {
      const lease = await dashboard.claim(t.id, { explicit: actor })
      setNotice(`已领取任务「${t.goal}」（持有者 ${lease.holder}，token ${lease.token}）${lease.warnings.length ? `。提示：${lease.warnings.join('；')}` : ''}`)
      await load()
    } catch (e) { setError(errorText(e)) }
  }
  async function releaseTask(t: Task) {
    setError(''); setNotice('')
    try { await dashboard.forceReleaseTask(t.id, actor); setNotice(`已释放任务「${t.goal}」的持有者。`); await load() } catch (e) { setError(errorText(e)) }
  }

  // ---------- 进展 ----------
  function openProgress(taskId = '') {
    setProgError(''); setProgType(taskId ? 'change' : 'progress'); setProgTaskId(taskId); setProgActor(actor); setProgContent(''); setProgNext(''); setProgOpen(true)
  }
  async function saveProgress() {
    setProgError('')
    if (!progActor.trim()) { setProgError('请填写写入身份'); return }
    if (!progContent.trim()) { setProgError('请填写内容'); return }
    setProgSaving(true)
    try {
      const task = progTaskId ? tasks.find((t) => t.id === progTaskId) : undefined
      await dashboard.addProgress(projectId, {
        type: progType, actor: progActor.trim(), taskId: progTaskId || undefined,
        content: progContent.trim(), nextStep: progNext.trim() || undefined,
        leaseToken: task?.leaseToken,
      })
      setProgOpen(false); setNotice('进展已登记。'); await load()
    } catch (e) { setProgError(errorText(e)) } finally { setProgSaving(false) }
  }

  // ---------- 决策 ----------
  function openDecision() { setDecError(''); setDecTitle(''); setDecContent(''); setDecActor(actor); setDecOpen(true) }
  async function saveDecision() {
    setDecError('')
    if (!decTitle.trim()) { setDecError('请填写标题'); return }
    if (!decContent.trim()) { setDecError('请填写决定内容及原因'); return }
    setDecSaving(true)
    try {
      await dashboard.addDecision(projectId, { title: decTitle.trim(), content: decContent.trim(), actor: decActor.trim() || actor })
      setDecOpen(false); setNotice('决策已记录。'); await load()
    } catch (e) { setDecError(errorText(e)) } finally { setDecSaving(false) }
  }

  // ---------- 当前状态 ----------
  function openStatus() {
    setStError(''); setStSummary(brief?.status.summary ?? ''); setStNext(brief?.status.next ?? ''); setStatusOpen(true)
  }
  async function saveStatus() {
    setStSaving(true); setStError('')
    try {
      await dashboard.reportProgress(projectId, { summary: stSummary.trim(), next: stNext.trim() })
      setStatusOpen(false); setNotice('当前状态已更新。'); await load()
    } catch (e) { setStError(errorText(e)) } finally { setStSaving(false) }
  }

  const serviceColumns: TableColumn<ProjectServiceView>[] = [
    { key: 'name', title: '服务名称', colWidth: { preset: 'name-md' }, render: (s) => (
      <>
        <Text weight={500}>{s.name}</Text>
        {s.note ? <Text variant="caption" tone="tertiary"> · {s.note}</Text> : null}
      </>
    ) },
    { key: 'kind', title: '能力', colWidth: { preset: 'tag-md' }, render: (s) => <Badge tone="neutral">{capLabel(s.kind)}</Badge> },
    { key: 'adapter', title: '适配器', colWidth: { preset: 'name-sm' }, muted: true, render: (s) => adapterLabel(s.adapter) },
    { key: 'status', title: '状态', colWidth: { preset: 'tag-sm' }, render: (s) => <Badge tone={s.status === 'enabled' ? 'success' : 'neutral'}>{s.status === 'enabled' ? '启用' : '停用'}</Badge> },
    { key: 'secret', title: '凭据', colWidth: { preset: 'tag-sm' }, render: (s) => <Badge tone={s.hasSecret ? 'success' : 'neutral'}>{s.hasSecret ? '已填' : '未填'}</Badge> },
    { key: 'refs', title: '被引用', colWidth: { preset: 'text-sm' }, render: (s) => s.referenceKeys.length ? s.referenceKeys.join('、') : <Text tone="tertiary">—</Text> },
    { key: 'updatedAt', title: '更新时间', colWidth: { preset: 'datetime' }, muted: true, render: (s) => fmtTime(s.updatedAt) },
    { key: 'actions', title: '操作', colWidth: { preset: 'op', fit: true, max: 320 }, align: 'right', render: (s) => (
      <span className="hs-dash-cell-actions">
        <Button size="sm" variant="ghost" onClick={() => editService(s)}>编辑</Button>
        {s.hasSecret ? <Button size="sm" variant="ghost" onClick={() => void revealSecret(s)}>密钥</Button> : null}
        <Button size="sm" variant="ghost" onClick={() => void toggleService(s)}>{s.status === 'enabled' ? '停用' : '启用'}</Button>
        <Button size="sm" variant="ghost" onClick={() => void removeService(s)}>删除</Button>
      </span>
    ) },
  ]

  const configColumns: TableColumn<ConfigItem>[] = [
    { key: 'key', title: '配置名', colWidth: { preset: 'text-md' }, render: (i) => <Text weight={500}>{i.key}</Text> },
    { key: 'label', title: '展示名', colWidth: { preset: 'name-sm' }, muted: true, render: (i) => i.label },
    { key: 'source', title: '来源', colWidth: { preset: 'text-md' }, render: (i) => i.fromServiceId || i.fromShared
      ? <Badge tone="brand">引用服务：{serviceName(i.fromServiceId || services.find((s) => s.name === i.fromShared)?.id)}</Badge>
      : <Text>{i.value ?? ''}</Text> },
    { key: 'note', title: '说明', colWidth: { preset: 'elastic', min: 200 }, muted: true, render: (i) => i.note || '—' },
    { key: 'actions', title: '操作', colWidth: { preset: 'op', fit: true, max: 240 }, align: 'right', render: (i) => (
      <span className="hs-dash-cell-actions">
        <Button size="sm" variant="ghost" onClick={() => editConfig(i)}>编辑</Button>
        <Button size="sm" variant="ghost" onClick={() => void removeConfig(i)}>删除</Button>
      </span>
    ) },
  ]

  const taskColumns: TableColumn<Task>[] = [
    { key: 'goal', title: '任务目标', colWidth: { preset: 'text-lg' }, render: (t) => (
      <>
        <Text weight={500}>{t.goal}</Text>
        {t.nextStep ? <Text variant="caption" tone="tertiary"> · 下一步：{t.nextStep}</Text> : null}
      </>
    ) },
    { key: 'status', title: '状态', colWidth: { preset: 'tag-sm' }, render: (t) => <Badge tone={t.status === 'doing' ? 'brand' : t.status === 'blocked' ? 'danger' : t.status === 'done' ? 'success' : 'neutral'}>{STATUS_LABEL[t.status] ?? t.status}</Badge> },
    { key: 'holder', title: '谁在做 / 预约到期', colWidth: { preset: 'name-md' }, render: (t) => t.holder
      ? <><Text>{t.holder}</Text>{t.leaseExpiresAt ? <Text variant="caption" tone="tertiary"> · 到期 {fmtTime(t.leaseExpiresAt)}</Text> : null}</>
      : <Text tone="tertiary">空闲</Text> },
    { key: 'scope', title: '涉及范围', colWidth: { preset: 'text-md' }, muted: true, render: (t) => t.scope ?? t.boundary ?? '—' },
    { key: 'updatedAt', title: '更新时间', colWidth: { preset: 'datetime' }, muted: true, render: (t) => fmtTime(t.updatedAt) },
    { key: 'actions', title: '操作', colWidth: { preset: 'op', fit: true, max: 300 }, align: 'right', render: (t) => (
      <span className="hs-dash-cell-actions">
        {t.holder || t.leaseToken != null
          ? <Button size="sm" variant="ghost" onClick={() => void releaseTask(t)}>释放</Button>
          : <Button size="sm" variant="ghost" onClick={() => void claimTask(t)}>领取</Button>}
        <Button size="sm" variant="ghost" onClick={() => editTask(t)}>编辑</Button>
        <Button size="sm" variant="ghost" onClick={() => openProgress(t.id)}>进展</Button>
      </span>
    ) },
  ]

  const progressColumns: TableColumn<ProgressEntry>[] = [
    { key: 'at', title: '时间', colWidth: { preset: 'datetime' }, muted: true, render: (e) => fmtTime(e.at) },
    { key: 'type', title: '类型', colWidth: { preset: 'tag-md' }, render: (e) => <Badge tone={e.type === 'change' ? 'warn' : e.type === 'handoff' ? 'brand' : 'neutral'}>{PROGRESS_LABEL[e.type] ?? e.type}</Badge> },
    { key: 'actor', title: '会话/人', colWidth: { preset: 'name-sm' }, render: (e) => e.actor },
    { key: 'task', title: '关联任务', colWidth: { preset: 'text-md' }, muted: true, render: (e) => tasks.find((t) => t.id === e.taskId)?.goal ?? (e.taskId || '—') },
    { key: 'content', title: '内容 / 影响范围', colWidth: { preset: 'elastic', min: 240 }, render: (e) => e.content },
    { key: 'next', title: '下一步', colWidth: { preset: 'text-sm' }, muted: true, render: (e) => e.nextStep || '—' },
  ]

  const decisionColumns: TableColumn<Decision>[] = [
    { key: 'dec', title: '编号', colWidth: { preset: 'tag-md' }, render: (d) => <Badge tone="neutral">DEC {d.dec}</Badge> },
    { key: 'title', title: '标题', colWidth: { preset: 'name-lg' }, render: (d) => <Text weight={500}>{d.title}</Text> },
    { key: 'content', title: '决定内容及原因', colWidth: { preset: 'elastic', min: 260 }, render: (d) => d.content },
    { key: 'actor', title: '记录人/会话', colWidth: { preset: 'name-sm' }, muted: true, render: (d) => d.actor || '—' },
    { key: 'at', title: '时间', colWidth: { preset: 'datetime' }, muted: true, render: (d) => fmtTime(d.createdAt) },
  ]

  const status = brief?.status

  return (
    <PageShell
      title={`项目工作台 · ${project?.name || projectId}`}
      description={`项目标识：${projectId}${project?.repo ? ` · 仓库：${project.repo}` : ''}。凭据/服务只归本项目；工作协作记录谁在做什么、下一步是什么。`}
      actions={<Button size="sm" variant="secondary" onClick={() => navigate('/')}>返回项目表</Button>}
    >
      <Stack gap={3}>
        {error ? <Notice value={error} /> : null}
        {notice ? <Notice tone="success" value={notice} /> : null}
        <Tabs
          value={tab}
          onValueChange={setTab}
          items={[
            { value: 'work', label: `工作协作（${tasks.length}）` },
            { value: 'services', label: `服务与配置（${services.length + config.items.length}）` },
          ]}
        >
          <TabPanel value="work">
            <Stack gap={3}>
              <Section title="当前状态" actions={<Button size="sm" variant="secondary" onClick={openStatus}>更新当前状态</Button>}>
                <Stack gap={1}>
                  <Text>现在做到哪：{status?.summary || '尚未开始'}</Text>
                  <Text>下一步：{status?.next || '—'}</Text>
                </Stack>
              </Section>
              <Tabs
                value={devTab}
                onValueChange={setDevTab}
                items={[
                  { value: 'tasks', label: `任务预约 · ${tasks.length}` },
                  { value: 'progress', label: `进展记录 · ${progress.length}` },
                  { value: 'decisions', label: `决策 · ${decisions.length}` },
                ]}
              >
                <TabPanel value="tasks">
                  <ManagedTable
                    columns={taskColumns}
                    rows={tasks}
                    rowKey={(t) => t.id}
                    searchText={(t) => [t.goal, t.status, t.holder, t.scope, t.nextStep].filter(Boolean).join(' ').toLowerCase()}
                    searchPlaceholder="搜索任务 / 持有者"
                    pageSize={20}
                    minWidth={1040}
                    actions={<Button size="sm" variant="primary" onClick={openCreateTask}>新建任务</Button>}
                    empty={<Empty icon="check-square" title="还没有任务" description="任务写下目标与涉及范围；谁领取就自动登记，别的 AI 看到就会避开。" action={<Button size="sm" variant="primary" onClick={openCreateTask}>新建任务</Button>} />}
                  />
                </TabPanel>
                <TabPanel value="progress">
                  <ManagedTable
                    columns={progressColumns}
                    rows={progress}
                    rowKey={(e) => e.id}
                    searchText={(e) => [e.actor, e.type, e.content, e.nextStep].filter(Boolean).join(' ').toLowerCase()}
                    searchPlaceholder="搜索身份 / 内容 / 类型"
                    pageSize={20}
                    minWidth={1080}
                    actions={<Button size="sm" variant="primary" onClick={() => openProgress()}>补充进展</Button>}
                    empty={<Empty icon="list" title="还没有进展记录" description="领取、更新、释放任务时会自动留痕；需要补充说明时可手动登记。" action={<Button size="sm" variant="primary" onClick={() => openProgress()}>补充进展</Button>} />}
                  />
                </TabPanel>
                <TabPanel value="decisions">
                  <ManagedTable
                    columns={decisionColumns}
                    rows={decisions}
                    rowKey={(d) => d.id}
                    searchText={(d) => [String(d.dec), d.title, d.content, d.actor].filter(Boolean).join(' ').toLowerCase()}
                    searchPlaceholder="搜索决策标题 / 内容"
                    pageSize={20}
                    minWidth={1040}
                    actions={<Button size="sm" variant="primary" onClick={openDecision}>记录决策</Button>}
                    empty={<Empty icon="list" title="还没有决策" description="方向性决定记在这里；改变决定时追加更正记录，不覆盖历史。" action={<Button size="sm" variant="primary" onClick={openDecision}>记录决策</Button>} />}
                  />
                </TabPanel>
              </Tabs>
            </Stack>
          </TabPanel>

          <TabPanel value="services">
            <Stack gap={3}>
              <Tabs
                value={subTab}
                onValueChange={setSubTab}
                items={[
                  { value: 'services', label: `项目服务（含凭据）· ${services.length}` },
                  { value: 'config', label: `运行配置 · ${config.items.length}` },
                ]}
              >
                <TabPanel value="services">
                  <ManagedTable
                    columns={serviceColumns}
                    rows={services}
                    rowKey={(s) => s.id}
                    searchText={(s) => [s.name, s.kind, s.adapter, s.note, s.status, ...s.referenceKeys].join(' ').toLowerCase()}
                    searchPlaceholder="搜索服务 / 能力"
                    pageSize={20}
                    minWidth={1120}
                    actions={<Button size="sm" variant="primary" onClick={openCreateService}>登记服务</Button>}
                    empty={<Empty icon="plug" title="还没有项目服务" description="登记本项目的邮件、数据库、存储或通用凭据；每个项目各管各的。" action={<Button size="sm" variant="primary" onClick={openCreateService}>登记服务</Button>} />}
                  />
                </TabPanel>
                <TabPanel value="config">
                  <ManagedTable
                    columns={configColumns}
                    rows={config.items}
                    rowKey={(i) => i.key}
                    searchText={(i) => [i.key, i.label, i.value, i.note, serviceName(i.fromServiceId)].filter(Boolean).join(' ').toLowerCase()}
                    searchPlaceholder="搜索配置名 / 说明"
                    pageSize={20}
                    minWidth={900}
                    actions={<Button size="sm" variant="primary" onClick={openAddConfig}>新增配置项</Button>}
                    empty={<Empty icon="list" title="还没有运行配置" description="新增环境变量或引用本项目的某条服务凭据；项目运行时通过 config 接口拉取。" action={<Button size="sm" variant="primary" onClick={openAddConfig}>新增配置项</Button>} />}
                  />
                </TabPanel>
              </Tabs>
            </Stack>
          </TabPanel>
        </Tabs>
      </Stack>

      {/* 服务弹窗 */}
      <FormDialog
        open={svcOpen}
        onOpenChange={(v) => { setSvcOpen(v); if (!v) setSvcError('') }}
        title={svcEditingId ? '编辑项目服务' : '登记项目服务'}
        description="服务与凭据属于当前项目；同一能力可登记多条，不自动选默认。"
        onSubmit={() => void saveService()}
        saving={svcSaving}
        error={svcError}
      >
        <Field label="服务名称" value={svcName} onChange={setSvcName} placeholder="如：生产主库 / 驾驶舱邮件" full />
        <SelectField label="能力" value={svcKind} onChange={(v) => { setSvcKind(v); setSvcAdapter(''); setSvcConfig({}) }} options={caps.map((c) => ({ label: c.label, value: c.key }))} />
        <SelectField label="适配器" value={svcAdapter} onChange={(v) => { setSvcAdapter(v); const a = adapters.find((x) => x.key === v); setSvcConfig((prev) => ({ ...emptyValues(a?.fields ?? []), ...prev })) }} options={[{ label: '不指定适配器（通用凭据）', value: '' }, ...capAdapters.map((a) => ({ label: a.name, value: a.key }))]} helper="适配器来自代码只读目录；通用凭据可不选" />
        <Field label={svcEditingId ? '密钥/凭据（留空=保持不变）' : '密钥/凭据'} value={svcSecret} onChange={setSvcSecret} type="password" placeholder={svcEditingId ? '留空表示不修改' : '粘贴密钥或令牌'} />
        {adapterFields.map((f) => (
          <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`} value={svcConfig[f.key] ?? ''} onChange={(v) => setSvcConfig((prev) => ({ ...prev, [f.key]: v }))} placeholder={f.placeholder} helper={f.help} />
        ))}
        <SelectField label="状态" value={svcStatus} onChange={(v) => setSvcStatus(v as 'enabled' | 'disabled')} options={[{ label: '启用', value: 'enabled' }, { label: '停用', value: 'disabled' }]} />
        <Field label="说明" value={svcNote} onChange={setSvcNote} full />
      </FormDialog>

      {/* 运行配置弹窗 */}
      <FormDialog
        open={cfgOpen}
        onOpenChange={(v) => { setCfgOpen(v); if (!v) setCfgError('') }}
        title={cfgEditingKey ? '编辑运行配置' : '新增运行配置'}
        description="配置项可直写值，或按服务 ID 引用本项目某条服务的凭据。"
        onSubmit={() => void saveConfig()}
        saving={cfgSaving}
        error={cfgError}
      >
        <Field label="配置名（环境变量名）" value={cfgKey} onChange={setCfgKey} disabled={Boolean(cfgEditingKey)} placeholder="如：DATABASE_URL" />
        <Field label="展示名" value={cfgLabel} onChange={setCfgLabel} placeholder="如：生产数据库" />
        <SelectField label="取值方式" value={cfgSource} onChange={(v) => setCfgSource(v as 'value' | 'service')} options={[{ label: '直接写值', value: 'value' }, { label: '引用本项目服务', value: 'service' }]} />
        {cfgSource === 'value'
          ? <Field label="配置值" value={cfgValue} onChange={setCfgValue} full />
          : <SelectField label="选择服务" value={cfgFromServiceId} onChange={setCfgFromServiceId} options={services.map((s) => ({ label: `${s.name}（${capLabel(s.kind)}${s.status === 'disabled' ? ' · 已停用' : ''}）`, value: s.id }))} placeholder="选择本项目的一条服务" full />}
        <Field label="说明" value={cfgNote} onChange={setCfgNote} full />
      </FormDialog>

      {/* 任务弹窗 */}
      <FormDialog
        open={taskOpen}
        onOpenChange={(v) => { setTaskOpen(v); if (!v) setTaskError('') }}
        title={taskEditingId ? '编辑任务' : '新建任务'}
        description="写清目标与范围边界，便于其他会话接手和发现重叠。"
        onSubmit={() => void saveTask()}
        saving={taskSaving}
        error={taskError}
      >
        <Field label="任务目标" value={taskGoal} onChange={setTaskGoal} placeholder="一句话说清要做什么" full />
        {taskEditingId ? <SelectField label="状态" value={taskStatus} onChange={(v) => setTaskStatus(v as TaskStatus)} options={(Object.keys(STATUS_LABEL) as TaskStatus[]).map((s) => ({ label: STATUS_LABEL[s], value: s }))} /> : null}
        <Field label="涉及范围" value={taskScope} onChange={setTaskScope} placeholder="涉及目录、模块或事项（空格/逗号分隔，用于重叠提示）" full />
        <Field label="下一步" value={taskNext} onChange={setTaskNext} full />
      </FormDialog>

      {/* 进展弹窗 */}
      <FormDialog
        open={progOpen}
        onOpenChange={(v) => { setProgOpen(v); if (!v) setProgError('') }}
        title="登记进展记录"
        description="只增不改；关联已被领取的任务时需带有效租约（界面自动带入当前任务 token）。"
        onSubmit={() => void saveProgress()}
        saving={progSaving}
        error={progError}
      >
        <SelectField label="类型" value={progType} onChange={(v) => setProgType(v as ProgressType)} options={(Object.keys(PROGRESS_LABEL) as ProgressType[]).map((t) => ({ label: PROGRESS_LABEL[t], value: t }))} />
        <SelectField label="关联任务（可选）" value={progTaskId} onChange={setProgTaskId} options={[{ label: '不关联任务', value: '' }, ...tasks.map((t) => ({ label: `${t.goal}${t.holder ? `（${t.holder}）` : ''}`, value: t.id }))]} full />
        <Field label="写入身份（会话/人）" value={progActor} onChange={setProgActor} />
        <Field label="内容 / 影响范围" value={progContent} onChange={setProgContent} placeholder="准备改什么 / 做了什么 / 影响什么" full />
        <Field label="下一步" value={progNext} onChange={setProgNext} full />
      </FormDialog>

      {/* 决策弹窗 */}
      <FormDialog
        open={decOpen}
        onOpenChange={(v) => { setDecOpen(v); if (!v) setDecError('') }}
        title="记录决策"
        description="方向性决定；写错或改变决定时追加更正记录并写明原编号，不覆盖历史。"
        onSubmit={() => void saveDecision()}
        saving={decSaving}
        error={decError}
      >
        <Field label="标题" value={decTitle} onChange={setDecTitle} full />
        <Field label="决定内容及原因" value={decContent} onChange={setDecContent} full />
        <Field label="记录人 / 会话" value={decActor} onChange={setDecActor} />
      </FormDialog>

      {/* 当前状态弹窗 */}
      <FormDialog
        open={statusOpen}
        onOpenChange={(v) => { setStatusOpen(v); if (!v) setStError('') }}
        title="更新当前状态"
        description="一句话说明现在做到哪、下一步是什么，供下一个 AI 接续。"
        onSubmit={() => void saveStatus()}
        saving={stSaving}
        error={stError}
      >
        <Field label="现在做到哪" value={stSummary} onChange={setStSummary} full />
        <Field label="下一步" value={stNext} onChange={setStNext} full />
      </FormDialog>
    </PageShell>
  )
}