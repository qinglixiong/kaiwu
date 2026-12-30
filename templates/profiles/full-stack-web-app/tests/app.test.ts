import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatGreeting } from '../src/shared.ts';
import { build } from '../build.ts';
import { renderDocument } from '../server.ts';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

async function launchBrowser(): Promise<import('playwright').Browser | null> {
  try {
    const playwright = await import('playwright');
    const optionsList: Array<Record<string, unknown>> = [];
    if (process.env['KAIWU_CHROME_PATH']) optionsList.push({ executablePath: process.env['KAIWU_CHROME_PATH'] });
    optionsList.push({}, { channel: 'chrome' });
    for (const options of optionsList) {
      try {
        return await playwright.chromium.launch(options as never);
      } catch {
        // 尝试下一档
      }
    }
  } catch {
    return null;
  }
  return null;
}

test('共享规则生成问候语', () => {
  assert.equal(formatGreeting(' 开物 '), '你好，开物');
  assert.equal(formatGreeting('   '), '你好，访客');
});

test('服务端用框架渲染首屏并注入同一份数据，客户端入口是内联框架运行时', async () => {
  await build();
  const html = await renderDocument();
  assert.match(html, /class="button/, '首屏标记必须由组件资产结构产出');
  assert.match(html, /window\.__KAIWU_PRODUCT__=\{/, '客户端 hydration 需要同一份数据');
  assert.match(html, /<div id="app">/, '文档骨架由平台宿主生成');
  const app = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /^\s*import\s/m);
  assert.match(app, /hydrateRoot/);
});

test('服务端渲染 + 浏览器 hydration：无错误接管并完成对话框交互', async (t) => {
  await build();
  const browser = await launchBrowser();
  if (!browser) {
    t.skip('环境缺少 Playwright 浏览器（安装 playwright 或设置 KAIWU_CHROME_PATH 后覆盖）');
    return;
  }
  const html = await renderDocument();
  const server = createServer((req, res) => {
    void (async () => {
      const { pathname } = new URL(req.url ?? '/', 'http://localhost');
      if (pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      try {
        const body = await readFile(join(DIST, decodeURIComponent(pathname.slice(1))));
        res.writeHead(200, { 'content-type': MIME[extname(pathname)] ?? 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not Found\n');
      }
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForSelector('[data-role="greeting"]');
    await page.click('[data-role="open-about"]');
    await page.waitForFunction(() => document.querySelector('.dialog')?.getAttribute('data-state') === 'open');
    assert.match(errors.join('\n'), /^$/, `hydration 不能产生错误：${errors.join('; ')}`);
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
