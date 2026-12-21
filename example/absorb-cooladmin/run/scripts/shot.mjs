/** S26 实际页截图 + 功能冒烟（Playwright-core 驱动本机缓存的 Chromium）。
 *  用法：node scripts/shot.mjs [--no-shots]
 *  产物：../evidence/actual/<page>.png（1440×900@2x） */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const CANDIDATES = [
  '/Users/mac/Desktop/项目库/开发SaaS主控台/node_modules/playwright-core',
  '/Users/mac/CodeBuddy/20261203054206/tkb-hx-studio/node_modules/playwright-core',
];
const pwPath = CANDIDATES.find((p) => fs.existsSync(p));
if (!pwPath) { console.error('找不到 playwright-core'); process.exit(2); }
const { chromium } = require(pwPath);
const EXE = '/Users/mac/Library/Caches/ms-playwright/chromium-1255/chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const BASE = process.env.CA_BASE || 'http://localhost:8790';
const OUT = path.resolve(__dirname, '../../evidence/actual');
const noShots = process.argv.includes('--no-shots');

const PAGES = [
  ['main-dashboard', '/'],
  ['user-list', '/sys/user'],
  ['menu', '/sys/menu'],
  ['role', '/sys/role'],
  ['param-list', '/sys/param'],
  ['log', '/sys/log'],
  ['task-list', '/task/list'],
  ['dict', '/dict/list'],
  ['file', '/upload/list'],
  ['recycle', '/recycle/data'],
  ['plugin', '/helper/plugins'],
  ['userlist', '/user/list'],
  ['crud', '/demo/crud'],
];

const errors = [];
const browser = await chromium.launch({ executablePath: EXE, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
fs.mkdirSync(OUT, { recursive: true });

await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await page.waitForSelector('.login__captcha svg text');
if (!noShots) await page.screenshot({ path: path.join(OUT, 'login.png') });

const code = await page.$$eval('.login__captcha svg text', (els) => els.map((e) => e.textContent).join(''));
await page.fill('input[name=username]', 'admin');
await page.fill('input[name=password]', '123456');
await page.fill('input[name=verifyCode]', code);
await page.click('#loginBtn');
await page.waitForSelector('.ca-layout', { timeout: 8000 });
await page.waitForTimeout(700);
const report = [];
for (const [name, route] of PAGES) {
  await page.evaluate((r) => { location.hash = '#' + r; }, route);
  await page.waitForTimeout(route === '/' ? 900 : 600);
  const info = await page.evaluate(() => ({
    active: document.querySelector('.ca-process__item.is-active')?.textContent || '',
    rows: document.querySelectorAll('#tb tr').length,
    cards: document.querySelectorAll('.plugin-card,.task-card,.file-card,.crud-card,.dcard').length,
    crumb: document.querySelector('#crumb')?.textContent || '',
    empty: document.querySelector('.tbl-empty')?.textContent || '',
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  }));
  report.push({ name, route, ...info });
  if (!noShots) await page.screenshot({ path: path.join(OUT, name + '.png') });
}
// 交互冒烟：新建参数 → 列表出现 → 打开编辑弹窗 → 取消；切换折叠
await page.evaluate(() => { location.hash = '#/sys/param'; });
await page.waitForTimeout(500);
await page.click('[data-act="add"]');
await page.waitForSelector('.modal');
if (!noShots) await page.screenshot({ path: path.join(OUT, 'modal-add-param.png') });
await page.fill('.modal [name=name]', '冒烟参数');
await page.fill('.modal [name=keyName]', 'smokeKey');
await page.fill('.modal [name=data]', 'hello');
await page.click('.modal [data-m="ok"]');
await page.waitForTimeout(700);
const afterAdd = await page.evaluate(() => Array.from(document.querySelectorAll('#tb tr td:nth-child(2)')).map((td) => td.textContent.trim()));
// 删除刚加的（选中行 → 删除 → 确认）
const newId = await page.evaluate(() => { const tr = Array.from(document.querySelectorAll('#tb tr')).find((x) => x.textContent.includes('冒烟参数')); return tr ? tr.querySelector('[data-check="row"]').dataset.id : null; });
if (newId) {
  await page.click(`#tb [data-check="row"][data-id="${newId}"]`);
  await page.click('[data-act="del"]');
  await page.waitForSelector('.modal [data-m="ok"]');
  await page.click('.modal [data-m="ok"]');
  await page.waitForTimeout(700);
}
const afterDel = await page.evaluate(() => Array.from(document.querySelectorAll('#tb tr td:nth-child(2)')).map((td) => td.textContent.trim()));
await page.click('[data-op="fold"]');
await page.waitForTimeout(300);
const folded = await page.evaluate(() => document.querySelector('.ca-layout').dataset.fold);
await page.click('[data-op="fold"]');
await page.evaluate(() => { location.hash = '#/'; });
await page.waitForTimeout(500);
await page.click('[data-op="user"]');
await page.waitForTimeout(200);
const popVisible = await page.evaluate(() => !!document.querySelector('.user-pop'));
await page.click('[data-logout]');
await page.waitForSelector('.login', { timeout: 5000 });
const loggedOut = await page.evaluate(() => !!document.querySelector('.login'));

await browser.close();
fs.writeFileSync(path.join(OUT, 'shot-report.json'), JSON.stringify({ report, afterAdd, afterDel, newId, folded, popVisible, loggedOut, errors }, null, 2));
console.log(JSON.stringify({ report, afterAdd, afterDel, folded, popVisible, loggedOut, errors }, null, 1));