// 应用地图：只读各项目 project.json、module.json、page.json 声明与 shell.config.mjs，
// 不扫项目源码、不内嵌源码；输出极小的一页，避免撑爆验收台单页体积预算。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { esc } from '../core/util.mjs';

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

export async function appMapPage({ repoRoot }) {
  const projectsRoot = path.join(repoRoot, 'projects');
  const ids = fs.existsSync(projectsRoot)
    ? fs.readdirSync(projectsRoot, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name).sort()
    : [];
  const projects = ids.map((id) => {
    const dir = path.join(projectsRoot, id);
    const mf = path.join(dir, 'project.json');
    const manifest = fs.existsSync(mf) ? readJson(mf) : {};
    const mods = [];
    for (const section of ['business', 'manage']) {
      const secDir = path.join(dir, 'modules', section);
      if (!fs.existsSync(secDir)) continue;
      for (const mod of fs.readdirSync(secDir, { withFileTypes: true }).filter((e) => e.isDirectory())) {
        const mj = path.join(secDir, mod.name, 'module.json');
        const mm = fs.existsSync(mj) ? readJson(mj) : {};
        const pagesDir = path.join(secDir, mod.name, 'pages');
        const pages = fs.existsSync(pagesDir)
          ? fs.readdirSync(pagesDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((pg) => {
              const pj = path.join(pagesDir, pg.name, 'page.json');
              const pm = fs.existsSync(pj) ? readJson(pj) : {};
              return { id: pg.name, title: pm.title || pg.name, hidden: Boolean(pm.hidden) };
            }).sort((a, b) => a.id.localeCompare(b.id))
          : [];
        mods.push({ section, id: mod.name, title: mm.title || mod.name, pages });
      }
    }
    const testsDir = path.join(dir, 'tests');
    const tests = fs.existsSync(testsDir) ? fs.readdirSync(testsDir).filter((f) => f.endsWith('.test.mjs')).length : 0;
    return { id, manifest, mods, tests };
  });

  let config = {};
  const cfgPath = path.join(repoRoot, 'shell.config.mjs');
  if (fs.existsSync(cfgPath)) {
    try { config = (await import(pathToFileURL(cfgPath).href)).default ?? {}; } catch { config = {}; }
  }
  const apps = Object.entries(config.apps ?? {});
  const totalPages = projects.reduce((s, p) => s + p.mods.reduce((a, m) => a + m.pages.length, 0), 0);

  const pRows = projects.map((p) => {
    const pages = p.mods.reduce((a, m) => a + m.pages.length, 0);
    const modText = p.mods.map((m) => `${m.section}/${m.title}(${m.pages.length})`).join(' · ') || '—';
    const standalone = p.manifest.runtime === 'standalone';
    const entry = standalone ? (p.manifest.entry || `/${p.id}/`) : (p.manifest.defaultRoute || '—');
    return `<tr><th scope="row"><code>${esc(p.id)}</code><br>${esc(p.manifest.title || '')} <span class="dim">· ${standalone ? '独立界面' : '壳内页面'}</span></th><td>${esc(modText)}</td><td>${pages}</td><td>${p.tests}</td><td class="dep-note">${esc(p.manifest.description || '')}<br>入口 <code>${esc(entry)}</code></td></tr>`;
  }).join('');

  const aRows = apps.map(([name, app]) => {
    const mounts = (app.mount ?? []).map((m) => `<code>${esc(m.project)}</code>${m.sections?.length ? `（仅 ${esc(m.sections.join('/'))} 分区）` : ''}`).join(' ＋ ');
    return `<tr><th scope="row"><code>${esc(name)}</code><br>${esc(app.title || '')}</th><td>${mounts || '—'}</td><td class="dep-note"><code>output/${esc(name)}/</code> → <code>node server.mjs</code></td></tr>`;
  }).join('');

  return `<article class="page">
  <header class="page__head">
    <h1>应用地图 <small>projects/ 项目 × shell.config 剖面 · 只读声明</small></h1>
    <p>一个项目一个目录，不复制地基；统一入口 <code>node 启动.mjs</code> 自动发现全部项目（默认 <code>${esc(config.dev?.host || '0.0.0.0')}:${esc(String(config.dev?.port ?? 5173))}</code>，同进程同源提供页面与 /api）。本页只读 <code>projects/*/project.json</code>、模块/页面声明与装配开关，不扫项目源码。所有可运行项目（产品、示例、验收台）统一在 <code>projects/</code>、统一走 <code>/id/</code> 同域名入口。</p>
  </header>
  <details class="dep" open>
    <summary><b>产品项目</b><span class="dim">${projects.length} 个项目 · ${totalPages} 个页面 · 数据存 projects/&lt;id&gt;/data</span></summary>
    <table class="dep-table"><thead><tr><th scope="col">项目</th><th scope="col">模块</th><th scope="col">页面</th><th scope="col">测试</th><th scope="col">说明 / 入口</th></tr></thead><tbody>
${pRows || '<tr><td colspan="5" class="dep-note">projects/ 下暂无项目</td></tr>'}
    </tbody></table>
  </details>
  <details class="dep" open>
    <summary><b>交付剖面</b><span class="dim">${apps.length} 个入口 · 改 shell.config.mjs 一行切换</span></summary>
    <table class="dep-table"><thead><tr><th scope="col">剖面</th><th scope="col">挂载项目</th><th scope="col">交付</th></tr></thead><tbody>
${aRows || '<tr><td colspan="3" class="dep-note">shell.config.mjs 未声明 apps 剖面</td></tr>'}
    </tbody></table>
  </details>
  <p class="dim">主题 <code>${esc(config.design?.theme || '—')}</code> · 数据 <code>${esc(config.backends?.data || '—')}</code> · 认证 <code>${esc(config.backends?.auth || '—')}</code> · 部署 <code>${esc(config.deploy?.target || '—')}</code>。门禁 <code>检查项目.mjs</code> 守项目结构、引用边界与装配开关。</p>
</article>`;
}