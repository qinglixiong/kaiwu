import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { addItem, createInitialState } from '../src/model.ts';
import { build } from '../build.ts';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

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

test('视图模型支持新增且忽略空白输入', () => {
  const initial = createInitialState();
  assert.equal(initial.items.length, 0);
  assert.equal(addItem(initial, '   '), initial);
  const next = addItem(initial, ' 首项 ');
  assert.equal(next.items[0]?.title, '首项');
  assert.equal(initial.items.length, 0);
});

test('浏览器产物是自包含文档：框架运行时内联、不外链脚本、不残留 ESM 导入', async () => {
  await build();
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  assert.match(html, /<title>/, '文档要有标题');
  assert.match(html, /<div id="app"><\/div>/, '纯客户端形态只留挂载点，不含首屏标记');
  assert.doesNotMatch(html, /<script[^>]+src=/, '文档不外链脚本：双击打开即可运行');
  assert.doesNotMatch(html, /window\.__KAIWU_PRODUCT__/, '不序列化应用载荷');
  const inline = /<script type="module">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
  assert.match(inline, /createRoot/, '内联脚本是打包后的客户端入口');
  assert.doesNotMatch(inline, /^\s*import\s/m, '打包结果不残留 ESM 导入');
  const css = await readFile(new URL('../dist/components.css', import.meta.url), 'utf8');
  assert.match(css, /--kw-s-color-brand-fill/);
});

test('单页应用不启动 Node 服务即可交互：新增任务与清空确认', async (t) => {
  await build();
  const browser = await launchBrowser();
  if (!browser) {
    t.skip('环境缺少 Playwright 浏览器（安装 playwright 或设置 KAIWU_CHROME_PATH 后覆盖）');
    return;
  }
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(pathToFileURL(path.join(ROOT, '../dist/index.html')).href);
    await page.fill('input[name="title"]', '先做首页');
    await page.click('[data-role="add-item"]');
    assert.equal(await page.textContent('[data-role="item"]'), '先做首页');
    await page.click('[data-role="clear-items"]');
    await page.waitForFunction(() => document.querySelector('.dialog')?.getAttribute('data-state') === 'open');
    await page.click('[data-role="confirm-clear"]');
    await page.waitForSelector('[data-role="empty"]');
    assert.match(errors.join('\n'), /^$/, `页面不能出现运行时错误：${errors.join('; ')}`);
  } finally {
    await browser.close();
  }
});
