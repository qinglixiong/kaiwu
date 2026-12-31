import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../../app/hosts/node-http/server.ts';
import { loadAppContext } from '../../app/context.ts';
import { renderShellDocument } from '../../app/render.ts';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReactButton, ReactDialog, ReactToast } from '../../app/renderers/react/ui.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const Button = ReactButton as unknown as React.ComponentType<Record<string, unknown>>;
import { installPlatformPorts } from '../../../tooling/workspace/manager/adapters/platform.ts';
import { initializeWorkspace } from '../../../tooling/workspace/manager/workspace.ts';

installPlatformPorts();

async function withTemp(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dialog-toast-')));
  try {
    await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('dialog / toast 公开入口：Dialog 输出模态结构与标题关联，Toast 按语气给出播报级别', () => {
  const dialog = renderToStaticMarkup(React.createElement(ReactDialog, {
    id: 'confirm-demo',
    open: false,
    title: '确认操作',
    size: 'sm',
    footer: [
      React.createElement(Button, { key: 'cancel', variant: 'plain', type: 'button', 'data-kw-dialog-cancel': 'true' }, '取消'),
      React.createElement(Button, { key: 'confirm', type: 'button', 'data-kw-dialog-confirm': 'true' }, '确认'),
    ],
  }, '将修改 ', '<strong>不可撤销</strong>'));
  for (const marker of [
    'class="dialog"',
    'role="dialog"',
    'aria-modal="true"',
    'aria-labelledby="confirm-demo-title"',
    'id="confirm-demo"',
    'data-size="sm"',
    'data-state="closed"',
    'hidden',
    'class="dialog__title" id="confirm-demo-title"',
    'class="dialog__body"',
    'class="dialog__footer"',
    'data-kw-dialog-cancel="true"',
    'data-kw-dialog-confirm="true"',
  ]) {
    assert.ok(dialog.includes(marker), 'Dialog 缺少结构：' + marker);
  }
  assert.equal(dialog.includes('&lt;strong&gt;'), true, '字符串内容应转义，结构内容由元素提供');
  assert.equal(dialog.includes('<strong>不可撤销</strong>'), false);

  const ok = renderToStaticMarkup(React.createElement(ReactToast, { tone: 'success', title: '已保存', icon: 'circle-check' }, '已写入草稿。'));
  for (const marker of ['class="toast"', 'role="status"', 'aria-live="polite"', 'aria-atomic="true"', 'data-tone="success"', 'class="toast__title"', 'class="toast__close"', 'href="#icon-circle-check"']) {
    assert.ok(ok.includes(marker), 'Toast 缺少结构：' + marker);
  }
  const bad = renderToStaticMarkup(React.createElement(ReactToast, { tone: 'danger', title: '操作失败' }, '草稿不存在。'));
  assert.ok(bad.includes('role="alert"') && bad.includes('aria-live="assertive"'), '危险语气应升级为 alert/assertive');
  assert.ok(bad.includes('aria-label="关闭 操作失败"'), '关闭按钮应带可读名称');
});

test('统一应用：外壳提供轻提示区域，Studio 创建项目走 Dialog 确认，动作结果以 Toast 反馈', async () => {
  await withTemp(async (dir) => {
    const workspace = await initializeWorkspace({ dir: path.join(dir, 'ws'), name: 'Dialog Toast WS', cwd: dir });
    const ctx = await loadAppContext({ workspace: workspace.rootPath, cwd: dir });
    const shell = await renderShellDocument(ctx, { routeId: 'studio.start' });
    assert.ok(shell.includes('.kw-toast-region'), '外壳应声明轻提示区域样式');
    // 轻提示、表单提交与确认由客户端组件持有，不再有页面作用域脚本。
    const host = fs.readFileSync(path.join(REPO_ROOT, 'platform/app/clients/react/page-host.ts'), 'utf8');
    for (const marker of ['kw-toast', 'data-kw-post', 'data-kw-confirm', 'kw:dialog-open', 'data-kw-dialog-confirm']) {
      assert.ok(host.includes(marker), '页面宿主组件缺少轻提示/确认接线：' + marker);
    }
    const dialogBinding = fs.readFileSync(path.join(REPO_ROOT, 'platform/frontend/components/dialog/src/bindings/react.ts'), 'utf8');
    assert.ok(dialogBinding.includes('kw:dialog-open') && dialogBinding.includes('kw:dialog-close'), '确认对话框应由组件事件驱动显隐');
    assert.equal(fs.existsSync(path.join(REPO_ROOT, 'platform/app/clients/react/page-scope.ts')), false, '页面作用域控制器应已并入组件并被删除');

    const handle = createAppServer({ workspace: workspace.rootPath, port: 0 });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const address = handle.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    const form = (values: Array<[string, string]>): RequestInit => ({
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(values),
    });
    try {
      const created = await fetch(base + '/api/studio/drafts', form([
        ['requirement', '我想做一个个人博客官网，展示文章并支持搜索'],
        ['name', 'dialog-blog'],
        ['template', 'static-site'],
      ]));
      assert.equal(created.status, 200);
      const createdBody = await created.json() as { ok: boolean; route: string; toast: string };
      assert.ok(createdBody.toast.includes('class="toast"') && createdBody.toast.includes('data-tone="success"'), '生成草稿应返回成功轻提示');
      assert.ok(createdBody.toast.includes('已生成规划草案'));

      const draftPage = await (await fetch(base + '/api/page?route=studio.start&draft=dialog-blog')).json() as { html: string };
      assert.equal(draftPage.html.includes('data-kw-confirm="studio-create-confirm"'), false, '未批准前不应出现创建表单与确认对话框');
      assert.equal(draftPage.html.includes('id="studio-create-confirm"'), false);

      const unapproved = await fetch(base + '/api/studio/drafts/dialog-blog/create', { method: 'POST' });
      assert.equal(unapproved.status, 400);
      const unapprovedBody = await unapproved.json() as { error: string; toast: string };
      assert.match(unapprovedBody.error, /尚未由用户显式批准/);
      assert.ok(unapprovedBody.toast.includes('role="alert"') && unapprovedBody.toast.includes('data-tone="danger"'), '失败响应应带危险语气轻提示');
      assert.ok(unapprovedBody.toast.includes(unapprovedBody.error.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')));

      const approved = await fetch(base + '/api/studio/drafts/dialog-blog/approve', form([
        ['ids', 'suggestion-template'],
        ['ids', 'requirement-raw'],
        ['approvedBy', 'Dialog Owner'],
      ]));
      assert.equal(approved.status, 200);
      const approvedBody = await approved.json() as { toast: string };
      assert.ok(approvedBody.toast.includes('已批准 2 条产品决策'), '批准结果应说明批准条数');

      const approvedPage = await (await fetch(base + '/api/page?route=studio.start&draft=dialog-blog')).json() as { html: string };
      for (const marker of [
        'data-kw-confirm="studio-create-confirm"',
        'id="studio-create-confirm"',
        'role="dialog"',
        'aria-modal="true"',
        'aria-labelledby="studio-create-confirm-title"',
        'data-state="closed"',
        'data-kw-dialog-cancel="true"',
        'data-kw-dialog-confirm="true"',
        '创建独立项目',
        '此动作不可撤销',
      ]) {
        assert.ok(approvedPage.html.includes(marker), 'Studio 详情页缺少确认对话框结构：' + marker);
      }
      assert.ok(approvedPage.html.indexOf('</form>') < approvedPage.html.indexOf('id="studio-create-confirm"'), '确认对话框必须在表单之外，避免嵌套提交');

      const made = await fetch(base + '/api/studio/drafts/dialog-blog/create', { method: 'POST' });
      assert.equal(made.status, 200);
      const madeBody = await made.json() as { route: string; toast: string };
      assert.equal(madeBody.route, 'projects.list');
      assert.ok(madeBody.toast.includes('项目已创建') && madeBody.toast.includes('dialog-blog'));
    } finally {
      await new Promise<void>((resolve) => { handle.server.close(() => resolve()); handle.server.closeAllConnections(); });
    }
  });
});
