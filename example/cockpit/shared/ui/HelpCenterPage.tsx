/**
 * 帮助文档共用视图：三个作用域各一页（地基架构手册 / 项目开发手册 / 操作指南与排障）。
 *
 * 侧栏负责按作用域与方面切换；本页只读 /help/<scope>/<atomId> 对应的数据库原子：
 * - 主题节点：渲染该方面说明 + 其下全部文档条目；
 * - 叶子节点：渲染单篇文档。
 * 管理员可新增、编辑、删除文档；AI 接入链接收在页头弹层。公开接口与页面读同一棵树。
 * 旧地址 /help/<atomId> 由隐藏的兼容页读取作用域后重定向到新地址。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ModulePageProps } from '@kernel/domain/module.ts'
import type { ShellRuntime } from '../app/assembly.ts'
import type { DashboardService } from '../app/service.ts'
import type { HelpAtom } from '../domain/types.ts'
import type { HelpAtomNode } from '../domain/helpatom.ts'
import { HELP_GATE_LABELS, HELP_TOPIC_CHECKS, helpCheckIssuesFor, helpGateRepairsFor, type HelpCheckRun } from '../domain/help-checks.ts'
import {
  DEFAULT_HELP_SCOPE,
  HELP_SCOPES,
  helpScopeInfo,
  helpTopicPath,
  type HelpScope,
} from '../domain/help-scopes.ts'
import { AuthGate, PagePanel } from './AuthGate.tsx'
import { Markdown } from './Markdown.tsx'
import { Field, Notice, SelectField } from './shared.tsx'
import { confirm } from '@frontends/web/react/ui/hooks/useConfirm.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Dialog } from '@frontends/web/react/ui/components/Dialog.tsx'
import { Empty } from '@frontends/web/react/ui/components/Empty.tsx'
import { Icon } from '@frontends/web/react/ui/components/Icon.tsx'
import { Input } from '@frontends/web/react/ui/components/Input.tsx'
import { Stack } from '@frontends/web/react/ui/components/Stack.tsx'
import { Text } from '@frontends/web/react/ui/components/Text.tsx'
import { Field as UIField } from '@frontends/web/react/ui/components/Field.tsx'
import { FormDialog } from '@frontends/web/react/ui/recipes/FormDialog.tsx'
import { PageShell } from '@frontends/web/react/ui/recipes/PageShell.tsx'


type EditState =
  | { kind: 'edit'; atom: HelpAtom }
  | { kind: 'new'; parentId: string }
  | null

interface Draft {
  parentId: string
  title: string
  content: string
  audience: HelpAtom['audience']
}

const AUDIENCE_OPTIONS = [
  { label: '通用（人读 + AI 读）', value: 'both' },
  { label: '人读', value: 'human' },
  { label: 'AI 读', value: 'ai' },
]

function formatDate(ts: number): string {
  if (!Number.isFinite(ts)) return ''
  return new Date(ts).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

function formatDateTime(ts: number): string {
  if (!Number.isFinite(ts)) return ''
  return new Date(ts).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function findNode(tree: HelpAtomNode[], id: string): HelpAtomNode | null {
  for (const node of tree) {
    if (node.id === id) return node
    const child = findNode(node.children, id)
    if (child) return child
  }
  return null
}

function HelpDocPage({ service, admin, scope, basePath, path, navigate, setTitle }: {
  service: DashboardService
  admin?: ShellRuntime['admin']
  scope: HelpScope
  basePath: string
  path: string
  navigate: (path: string) => void
  setTitle: (path: string, title: string) => void
}) {
  const [tree, setTree] = useState<HelpAtomNode[]>([])
  const [checkRun, setCheckRun] = useState<HelpCheckRun | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [keyToken, setKeyToken] = useState('')
  const [accessOpen, setAccessOpen] = useState(false)
  const [accessNotice, setAccessNotice] = useState('')
  const [tokenError, setTokenError] = useState('')
  const [edit, setEdit] = useState<EditState>(null)
  const [draft, setDraft] = useState<Draft>({ parentId: '', title: '', content: '', audience: 'both' })
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState('')

  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const publicLink = `${origin}/api.node.js?action=help`
  const atomsLink = `${origin}/api.node.js?action=help.atoms`
  const accessLink = keyToken ? `${publicLink}&key=${encodeURIComponent(keyToken)}` : ''

  const scopeInfo = helpScopeInfo(scope)
  const currentId = useMemo(() => {
    if (!path.startsWith(`${basePath}/`)) return ''
    return path.slice(basePath.length + 1).split('/').filter(Boolean)[0] ?? ''
  }, [path, basePath])

  const load = useCallback(async () => {
    setError('')
    try {
      const data = await service.getHelpTree()
      setTree(data.tree)
      setCheckRun(data.checkRun ?? null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [service])

  useEffect(() => { void load() }, [load])

  const loadToken = useCallback(async () => {
    if (!admin) return
    try {
      const tokens = await admin.listTokens()
      const active = tokens
        .filter((t) => t.active && t.remainingMs > 0)
        .sort((a, b) => b.remainingMs - a.remainingMs)[0]
      if (active) setKeyToken(active.token)
    } catch {
      // 令牌读取失败不影响正文阅读
    }
  }, [admin])

  // 只在真正打开「AI 接入」时读取令牌： sensitive 接口不进缓存，也不该每次进入帮助页都拉一遍。
  useEffect(() => {
    if (accessOpen) void loadToken()
  }, [accessOpen, loadToken])

  const topics = useMemo(
    () => tree.filter((n) => n.parentId === null && (n.scope ?? DEFAULT_HELP_SCOPE) === scope),
    [tree, scope],
  )
  const topicOptions = useMemo(
    () => topics.map((t) => ({ label: t.title, value: t.id })),
    [topics],
  )

  const current = useMemo(() => {
    const node = currentId ? findNode(tree, currentId) : null
    if (node && node.scope !== scope) return null
    return node ?? topics[0] ?? null
  }, [tree, currentId, topics, scope])

  useEffect(() => {
    if (!tree.length) return
    if (currentId) {
      const node = findNode(tree, currentId)
      if (node && node.scope !== scope) {
        navigate(helpTopicPath(node.scope, node.id))
        return
      }
      if (!node) return
    }
    if (!currentId && topics[0]) navigate(helpTopicPath(scope, topics[0].id))
  }, [tree, currentId, topics, scope, navigate])

  useEffect(() => {
    setNotice('')
    setError('')
  }, [current?.id])

  // 切换型标签跟随当前主题/文档名（含管理员新增、未写进页面 children 的动态主题）
  useEffect(() => {
    if (current?.title) setTitle(path, current.title)
  }, [current?.title, path, setTitle])

  const docs = useMemo<HelpAtom[]>(() => {
    if (!current) return []
    return current.children.length > 0 ? current.children : [current]
  }, [current])

  const topicCheck = current ? HELP_TOPIC_CHECKS[current.id] : undefined
  const topicIssues = useMemo(
    () => (topicCheck ? helpCheckIssuesFor(checkRun, topicCheck.gates).slice(0, 5) : []),
    [checkRun, topicCheck],
  )
  const topicRepairs = useMemo(
    () => (topicCheck ? helpGateRepairsFor(checkRun, topicCheck.gates) : []),
    [checkRun, topicCheck],
  )

  async function copyCheckCommand(command: string) {
    try {
      await navigator.clipboard.writeText(command)
      setNotice(`已复制检查命令：${command}`)
    } catch {
      setNotice('复制失败，请手动选中命令复制。')
    }
  }

  async function copyAccessText(text: string, okMessage: string) {
    setAccessNotice('')
    try {
      await navigator.clipboard.writeText(text)
      setAccessNotice(okMessage)
    } catch {
      setAccessNotice('复制失败，请手动选中上面的地址复制。')
    }
  }

  async function ensureToken() {
    setTokenError('')
    if (!admin) { setTokenError('当前环境不支持生成口令'); return }
    try {
      const created = await admin.createToken({ ttlMs: 90 * 24 * 3600 * 1000, note: 'AI 接入' })
      setKeyToken(created.token)
    } catch (e) {
      setTokenError(e instanceof Error ? e.message : String(e))
    }
  }

  function openEdit(atom: HelpAtom) {
    setEditError('')
    setEdit({ kind: 'edit', atom })
    setDraft({
      parentId: atom.parentId ?? atom.id,
      title: atom.title,
      content: atom.content,
      audience: atom.audience,
    })
  }

  function openNew() {
    if (!current) return
    const parentId = current.parentId ?? current.id
    setEditError('')
    setEdit({ kind: 'new', parentId })
    setDraft({ parentId, title: '', content: '', audience: 'both' })
  }

  async function saveDraft() {
    if (!edit) return
    setEditError('')
    if (!draft.title.trim()) { setEditError('标题不能为空。'); return }
    if (!draft.content.trim()) { setEditError('正文不能为空。'); return }
    const parentId = draft.parentId || null
    if (!parentId) { setEditError('请选择所属方面。'); return }
    setSaving(true)
    try {
      if (edit.kind === 'edit') {
        await service.upsertHelpAtom({
          id: edit.atom.id,
          parentId: edit.atom.parentId,
          order: edit.atom.order,
          title: draft.title.trim(),
          content: draft.content,
          audience: draft.audience,
        })
        setEdit(null)
        await load()
        setNotice('已保存，公开接口立即同步。')
      } else {
        await service.upsertHelpAtom({
          parentId,
          title: draft.title.trim(),
          content: draft.content,
          audience: draft.audience,
        })
        setEdit(null)
        await load()
        navigate(helpTopicPath(scope, parentId))
        setNotice('已新增文档。')
      }
    } catch (e) {
      setEditError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  async function confirmRemove(atom: HelpAtom) {
    const ok = await confirm({
      title: `删除文档「${atom.title}」？`,
      description: '删除后公开接口立即同步，不能撤销。',
      confirmLabel: '删除',
      danger: true,
    })
    if (!ok) return
    setError(''); setNotice('')
    setSaving(true)
    try {
      const parentId = atom.parentId
      await service.removeHelpAtom(atom.id)
      await load()
      if (parentId) navigate(helpTopicPath(scope, parentId))
      setNotice('已删除文档。')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const isTopic = Boolean(current && current.children.length > 0)

  return (
    <PageShell
      title={current ? current.title : scopeInfo.title}
      description={isTopic ? `${scopeInfo.title} · 以下按文档条目列出这一方面的说明；管理员登录后可编辑，保存后公开接口立即同步。` : `${scopeInfo.title} · 管理员登录后可编辑，保存后公开接口立即同步。`}
      actions={
        <div className="hs-dash-row">
          <Button size="sm" variant="secondary" onClick={() => { setAccessNotice(''); setTokenError(''); setAccessOpen(true) }}>
            <Icon name="plug" size="sm" /> AI 接入
          </Button>
          {current ? (
            <Button size="sm" variant="primary" onClick={openNew}>
              <Icon name="plus" size="sm" /> 新增文档
            </Button>
          ) : null}
        </div>
      }
    >
      {notice ? <Notice tone="success" value={notice} /> : null}
      {error ? <Notice value={error} /> : null}

      {loading ? (
        <Text variant="body" tone="tertiary">正在读取帮助内容…</Text>
      ) : !current ? (
        <Empty title="还没有帮助文档" description="管理员可点击右上角「新增文档」创建第一篇。" />
      ) : (
        <div className="hs-help-docs">
          {isTopic ? (
            <section className="hs-panel hs-help-article">
              <Markdown source={current.content} />
              <div className="hs-help-meta">
                <Text variant="caption" tone="tertiary">更新于 {formatDate(current.updatedAt)}</Text>
                <Button size="sm" variant="ghost" onClick={() => openEdit(current)}>
                  <Icon name="edit" size="sm" /> 编辑本方面说明
                </Button>
              </div>
            </section>
          ) : null}

          {isTopic && topicCheck ? (
            <section className="hs-panel hs-help-article hs-help-check-panel">
              <div className="hs-help-title-row">
                <h2 className="hs-help-article-title">本方面检查</h2>
                <Text variant="caption" tone="tertiary">
                  {checkRun
                    ? `最近门禁检查：${formatDateTime(checkRun.at)} · ${checkRun.ok ? '全部通过' : '存在失败项'}`
                    : '尚未记录检查结果，运行 npm run help:verify 后显示'}
                </Text>
              </div>
              <div className="hs-help-check-row">
                {topicCheck.gates.map((gate) => {
                  const status = checkRun?.gates[gate]
                  const tone = status === 'pass' ? 'is-pass' : status === 'fail' ? 'is-fail' : 'is-unknown'
                  const label = status === 'pass' ? '通过' : status === 'fail' ? '未通过' : '未记录'
                  return (
                    <span key={gate} className={`hs-help-badge ${tone}`}>
                      {HELP_GATE_LABELS[gate] ?? gate} · {label}
                    </span>
                  )
                })}
              </div>
              {topicRepairs.length > 0 ? (
                <div className="hs-help-check-repairs">
                  <Text variant="caption" tone="secondary">怎么修</Text>
                  {topicRepairs.map((item) => (
                    <div key={item.gate} className="hs-help-repair-item">
                      <span className="hs-help-badge is-fail">{item.label}</span>
                      <ol className="hs-help-repair-steps">
                        {item.steps.map((step) => <li key={step}>{step}</li>)}
                      </ol>
                    </div>
                  ))}
                </div>
              ) : null}
              {topicIssues.length > 0 ? (
                <div className="hs-help-check-issues">
                  <Text variant="caption" tone="secondary">最近一次检查发现的问题</Text>
                  <ul className="hs-help-issue-list">
                    {topicIssues.map((issue, index) => (
                      <li key={`${issue.check}-${index}`} className="hs-help-issue-item">
                        <span className="hs-help-badge is-fail">{HELP_GATE_LABELS[issue.check] ?? issue.check}</span>
                        <span className="hs-help-issue-text">
                          {issue.file ? <code className="hs-help-inline-code">{issue.file}{issue.line ? `:${issue.line}` : ''}</code> : null}
                          {' '}{issue.message}{issue.fix ? `（${issue.fix}）` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {helpCheckIssuesFor(checkRun, topicCheck.gates).length > topicIssues.length ? (
                    <Text variant="caption" tone="tertiary">仅显示前 {topicIssues.length} 条，完整列表运行下方门禁命令查看。</Text>
                  ) : null}
                </div>
              ) : null}
              <div className="hs-help-check-commands">
                {topicCheck.commands.map((item) => (
                  <div key={item.command} className="hs-help-command-row">
                    <Text variant="caption" tone="secondary">{item.label}</Text>
                    <code className="hs-help-command-code">{item.command}</code>
                    <Button size="sm" variant="ghost" onClick={() => void copyCheckCommand(item.command)}>
                      <Icon name="copy" size="sm" /> 复制
                    </Button>
                  </div>
                ))}
              </div>
              <Text variant="caption" tone="tertiary">
                检查项来自仓库代码映射；正文可在数据库编辑，检查映射只随代码演进。
              </Text>
            </section>
          ) : null}

          {docs.map((doc) => (
            <article key={doc.id} className="hs-panel hs-help-article">
              <header className="hs-help-article-head">
                <div className="hs-help-title-row">
                  {isTopic ? <h2 className="hs-help-article-title">{doc.title}</h2> : <h1 className="hs-help-article-title">{doc.title}</h1>}
                  <div className="hs-help-actions">
                    <Button size="sm" variant="secondary" onClick={() => openEdit(doc)}>
                      <Icon name="edit" size="sm" /> 编辑
                    </Button>
                    {doc.id !== current.id ? (
                      <Button size="sm" variant="ghost" onClick={() => void confirmRemove(doc)}>
                        <Icon name="trash" size="sm" /> 删除
                      </Button>
                    ) : null}
                  </div>
                </div>
                <div className="hs-help-meta">
                  <Text variant="caption" tone="tertiary">更新于 {formatDate(doc.updatedAt)}</Text>
                  <Text variant="caption" tone="tertiary">文档 ID：{doc.id}</Text>
                </div>
              </header>
              <Markdown source={doc.content} />
            </article>
          ))}
        </div>
      )}

      <Dialog
        open={accessOpen}
        onOpenChange={setAccessOpen}
        title="AI 接入"
        description="带口令的链接发给任意设备上的 AI，即可读取帮助、项目登记和当前现场。"
        size="lg"
        footer={
          <div className="hs-dash-row">
            {accessLink ? (
              <Button size="sm" variant="primary" onClick={() => void copyAccessText(accessLink, '接入链接已复制。')}>
                <Icon name="copy" size="sm" /> 复制接入链接
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={() => void ensureToken()}>
                <Icon name="plus" size="sm" /> 生成口令
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => void copyAccessText(atomsLink, '公开帮助接口已复制。')}>
              <Icon name="copy" size="sm" /> 复制公开接口
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => window.open(accessLink || publicLink, '_blank', 'noopener,noreferrer')}
            >
              <Icon name="external" size="sm" /> 打开查看
            </Button>
          </div>
        }
      >
        <Stack gap={3}>
          <Text variant="body" tone="secondary">
            接口地址支持请求头 <code className="hs-help-inline-code">Authorization: Bearer &lt;口令&gt;</code> 或查询参数 <code className="hs-help-inline-code">?key=</code>。
          </Text>
          <UIField label="AI 接入链接" helper="写入后请妥善保管；口令可在这里复制，不需要重复生成。">
            <code className="hs-code-block">{accessLink || publicLink}</code>
          </UIField>
          <UIField label="公开帮助接口（无需口令）">
            <code className="hs-code-block">{atomsLink}</code>
          </UIField>
          {accessNotice ? <Notice tone="success" value={accessNotice} /> : null}
          {tokenError ? <Notice value={tokenError} /> : null}
        </Stack>
      </Dialog>

      <FormDialog
        open={edit !== null}
        onOpenChange={(open) => { if (!open) setEdit(null) }}
        title={edit?.kind === 'edit' ? '编辑文档' : '新增文档'}
        description="正文支持 Markdown：## 标题、列表、引用、行内代码、代码块、链接。"
        onSubmit={() => void saveDraft()}
        saving={saving}
        error={editError}
        submitText={edit?.kind === 'edit' ? '保存' : '创建'}
      >
        {edit?.kind === 'edit' ? (
          <Field label="标题" value={draft.title} onChange={(v) => setDraft({ ...draft, title: v })} full />
        ) : (
          <>
            <SelectField
              label="所属方面"
              value={draft.parentId}
              onChange={(v) => setDraft({ ...draft, parentId: v })}
              options={topicOptions}
              full
            />
            <Field label="标题" value={draft.title} onChange={(v) => setDraft({ ...draft, title: v })} full />
          </>
        )}
        <SelectField
          label="读者"
          value={draft.audience}
          onChange={(v) => setDraft({ ...draft, audience: v as HelpAtom['audience'] })}
          options={AUDIENCE_OPTIONS}
          full
        />
        <UIField label="正文" className="hs-form-field is-full">
          <Input multiline rows={16} value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} />
        </UIField>
      </FormDialog>

    </PageShell>
  )
}

function LegacyRedirect({ service, path, navigate }: {
  service: DashboardService
  path: string
  navigate: (path: string) => void
}) {
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const data = await service.getHelpTree()
        const id = path.slice('/help'.length).split('/').filter(Boolean)[0] ?? ''
        const target = id ? findNode(data.tree, id) : null
        if (id && !target) {
          if (alive) setError(`未找到帮助文档：${id}`)
          return
        }
        if (target) {
          if (alive) navigate(helpTopicPath(target.scope, target.id))
          return
        }
        const fallbackScope = HELP_SCOPES[0]?.id ?? DEFAULT_HELP_SCOPE
        const first = data.tree.find((node) => node.parentId === null && node.scope === fallbackScope) ?? data.tree[0]
        if (!first) {
          if (alive) setError('还没有帮助文档。')
          return
        }
        if (alive) navigate(helpTopicPath(first.scope, first.id))
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e))
      }
    })()
    return () => { alive = false }
  }, [service, path, navigate])

  return (
    <div className="hs-help-docs">
      <section className="hs-panel hs-help-article">
        {error ? <Notice value={error} /> : <Text variant="body" tone="tertiary">正在打开帮助文档…</Text>}
      </section>
    </div>
  )
}

export function HelpCenterRoute({ scope, runtime, path, navigate, setTitle }: ModulePageProps & { scope: HelpScope }) {
  const { dashboard, admin } = runtime as ShellRuntime
  const basePath = `/help/${scope}`
  return (
    <AuthGate admin={admin}>
      <PagePanel>
        <HelpDocPage service={dashboard} admin={admin} scope={scope} basePath={basePath} path={path} navigate={navigate} setTitle={setTitle} />
      </PagePanel>
    </AuthGate>
  )
}

/** 旧地址 /help/<atomId> 兼容：查出原子所属作用域后进入新地址。 */
export function HelpLegacyRoute({ runtime, path, navigate }: ModulePageProps) {
  const { dashboard, admin } = runtime as ShellRuntime
  return (
    <AuthGate admin={admin}>
      <PagePanel>
        <LegacyRedirect service={dashboard} path={path} navigate={navigate} />
      </PagePanel>
    </AuthGate>
  )
}
