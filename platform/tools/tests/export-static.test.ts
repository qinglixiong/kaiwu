/**
 * 静态导出：同一份页面与外壳按 `renderMode: static` 在构建期落成多页站点。
 *
 * 断言的是导出契约本身：每个路由一份 HTML、不挂客户端入口、链接走目录路径。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportStatic } from '../../app/hosts/static-export/export.ts';

function tempOut(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'kw-static-'));
}

describe('静态导出', () => {
  it('每个路由产出一份 HTML，且不挂客户端入口与载荷', async () => {
    const out = tempOut();
    const result = await exportStatic({ out, layout: 'console' });
    assert.ok(result.files.includes('index.html'), '默认路由必须同时落到根 index.html');
    for (const route of ['workbench/home', 'studio/start', 'workspace/overview', 'projects/list', 'assets/catalog']) {
      assert.ok(fs.existsSync(path.join(out, route, 'index.html')), `缺少静态页：${route}`);
    }
    const html = fs.readFileSync(path.join(out, 'workbench/home/index.html'), 'utf8');
    assert.ok(!html.includes('/client.js'), '静态页不挂客户端入口');
    assert.ok(!html.includes('__KAIWU_APP__'), '静态页不序列化应用载荷');
    assert.match(html, /class="kw-shell"/, '静态页仍是同一份外壳标记');
    fs.rmSync(out, { recursive: true, force: true });
  });

  it('按路由声明的视图状态展开：每个状态一页，链接直接落到状态目录', async () => {
    const out = tempOut();
    const result = await exportStatic({ out, layout: 'console' });
    const statePage = path.join(out, 'assets/catalog/asset-console-overview/index.html');
    assert.ok(fs.existsSync(statePage), '资产中心应按 states() 声明导出外壳故事状态页');
    const html = fs.readFileSync(statePage, 'utf8');
    assert.ok(html.includes('href="/assets/catalog/asset-console-overview/"'), '导航应指向已导出的状态目录，而不是带查询的目录');
    assert.ok(!html.includes('/assets/preview/console?'), '预览链接应落到已导出的预览目录');
    assert.match(html, /src="\/assets\/preview\/console\/story-overview-light-desktop\/"/, '预览 iframe 指向静态预览目录');
    assert.ok(result.files.includes('assets/preview/console/story-overview-light-desktop/index.html'), '预览状态也要落成静态页');
    assert.ok(result.files.includes('preview-client.js'), '预览页需要同一个预览客户端触发交互');
    assert.ok(fs.existsSync(path.join(out, 'assets/preview/console/story-overview-light-desktop/index.html')));
    fs.rmSync(out, { recursive: true, force: true });
  });

  it('链接走目录路径：外壳导航与页面内动作都不再是 hash 路由', async () => {
    const out = tempOut();
    await exportStatic({ out, layout: 'console' });
    const html = fs.readFileSync(path.join(out, 'workbench/home/index.html'), 'utf8');
    assert.ok(html.includes('href="/studio/start/"'), '页面内动作链接应为目录路径');
    assert.ok(!html.includes('href="#/'), '静态页不保留 hash 链接');
    fs.rmSync(out, { recursive: true, force: true });
  });

  it('样式按资产路由表复制到 /assets/，字号与令牌可直接生效', async () => {
    const out = tempOut();
    const result = await exportStatic({ out, layout: 'console' });
    assert.ok(result.assets > 0);
    for (const name of ['tokens.css', 'base.css', 'shell.css']) {
      assert.ok(fs.existsSync(path.join(out, 'assets', name)), `缺少样式：${name}`);
    }
    const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.ok(html.includes('href="/assets/tokens.css"'));
    fs.rmSync(out, { recursive: true, force: true });
  });
});
