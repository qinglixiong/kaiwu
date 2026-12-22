// C05 应用宿主 · 项目发现器（目录即项目，不设登记表；组合根不写死任何项目名）
// 扫描 <root>/projects/<id>/project.json → modules/<分区>/<模块>/module.json → pages/<页>/page.json + view.mjs。
import fs from 'node:fs';
import path from 'node:path';

export const SECTIONS = Object.freeze(['business', 'manage']);

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`JSON 解析失败：${file}（${e.message}）`);
  }
}

function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/**
 * 发现全部合规项目；不合规目录安静跳过并在 skipped 里留痕，绝不因一个坏项目拖垮宿主。
 * @returns {{projects: Array, skipped: Array<{dir:string, reason:string}>, errors: string[]}}
 */
export function discoverProjects(projectsRoot) {
  const projects = [];
  const skipped = [];
  const errors = [];
  if (!projectsRoot || !isDir(projectsRoot)) return { projects, skipped, errors };

  const dirs = fs.readdirSync(projectsRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'data' && e.name !== 'node_modules')
    .map((e) => e.name)
    .sort();

  for (const dir of dirs) {
    const rootDir = path.join(projectsRoot, dir);
    const manifestFile = path.join(rootDir, 'project.json');
    if (!fs.existsSync(manifestFile)) {
      skipped.push({ dir, reason: '缺 project.json（不合规目录安静跳过）' });
      continue;
    }
    let manifest;
    try {
      manifest = readJson(manifestFile);
    } catch (e) {
      errors.push(e.message);
      skipped.push({ dir, reason: e.message });
      continue;
    }
    if (manifest.id !== dir) {
      const msg = `projects/${dir}/project.json 的 id（${String(manifest.id)}）必须等于目录名 ${dir}`;
      errors.push(msg);
      skipped.push({ dir, reason: msg });
      continue;
    }
    if (!manifest.title) {
      const msg = `projects/${dir}: 缺 title`;
      errors.push(msg);
      skipped.push({ dir, reason: msg });
      continue;
    }
    const modules = [];
    const seenPages = new Set();
    const modulesRoot = path.join(rootDir, 'modules');
    if (isDir(modulesRoot)) {
      for (const section of SECTIONS) {
        const sectionDir = path.join(modulesRoot, section);
        if (!isDir(sectionDir)) continue;
        const modDirs = fs.readdirSync(sectionDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
        for (const modDir of modDirs) {
          const moduleRoot = path.join(sectionDir, modDir);
          const moduleFile = path.join(moduleRoot, 'module.json');
          if (!fs.existsSync(moduleFile)) {
            errors.push(`projects/${dir}/modules/${section}/${modDir}: 缺 module.json`);
            continue;
          }
          let mm;
          try {
            mm = readJson(moduleFile);
          } catch (e) {
            errors.push(e.message);
            continue;
          }
          if (mm.id !== modDir) {
            errors.push(`projects/${dir}/modules/${section}/${modDir}/module.json 的 id（${String(mm.id)}）必须等于目录名`);
            continue;
          }
          const pages = [];
          const pagesRoot = path.join(moduleRoot, 'pages');
          if (isDir(pagesRoot)) {
            const pageDirs = fs.readdirSync(pagesRoot, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
            for (const pageDir of pageDirs) {
              const pageRoot = path.join(pagesRoot, pageDir);
              const pageFile = path.join(pageRoot, 'page.json');
              const viewFile = path.join(pageRoot, 'view.mjs');
              if (!fs.existsSync(pageFile)) {
                errors.push(`projects/${dir}/modules/${section}/${modDir}/pages/${pageDir}: 缺 page.json`);
                continue;
              }
              if (!fs.existsSync(viewFile)) {
                errors.push(`projects/${dir}/modules/${section}/${modDir}/pages/${pageDir}: 缺 view.mjs`);
                continue;
              }
              let pm;
              try {
                pm = readJson(pageFile);
              } catch (e) {
                errors.push(e.message);
                continue;
              }
              const key = `${section}/${modDir}/${pageDir}`;
              if (seenPages.has(key)) errors.push(`projects/${dir}: 重复页面 ${key}`);
              seenPages.add(key);
              pages.push({
                id: pageDir,
                section,
                moduleId: modDir,
                title: pm.title ?? pageDir,
                order: Number.isFinite(pm.order) ? pm.order : 100,
                hidden: pm.hidden === true,
                icon: pm.icon ?? mm.icon ?? 'file',
                children: Array.isArray(pm.children) ? pm.children : [],
                route: `/${dir}/${section}/${modDir}/${pageDir}`,
                pageDir: pageRoot,
                viewFile,
              });
            }
          }
          pages.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
          modules.push({
            id: modDir,
            title: mm.title ?? modDir,
            icon: mm.icon ?? 'folder',
            order: Number.isFinite(mm.order) ? mm.order : 100,
            collapsed: mm.collapsed === true,
            section,
            route: `/${dir}/${section}/${modDir}`,
            moduleDir: moduleRoot,
            pages,
          });
        }
      }
    }
    modules.sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || a.order - b.order || a.id.localeCompare(b.id));
    const flatPages = modules.flatMap((m) => m.pages);
    const visiblePages = flatPages.filter((p) => !p.hidden);
    const defaultPage = visiblePages.find((p) => p.route === manifest.defaultRoute)
      ?? visiblePages.find((p) => p.id === 'projects')
      ?? visiblePages[0]
      ?? null;
    const serverFile = path.join(rootDir, 'server.mjs');
    const styleFile = path.join(rootDir, 'style.css');
    const runtime = manifest.runtime === 'standalone' ? 'standalone' : 'host';
    const entry = manifest.entry ?? (runtime === 'standalone' ? `/${manifest.id}/` : null);
    /* 壳声明：每个项目自选壳与外观套；缺省走默认套（原无头五区外壳 + 标准设计） */
    const shell = typeof manifest.shell === 'string' && manifest.shell.trim() ? manifest.shell.trim() : 'console';
    const appearance = typeof manifest.appearance === 'string' && manifest.appearance.trim() ? manifest.appearance.trim() : 'standard';
    projects.push({
      id: manifest.id,
      title: manifest.title,
      description: manifest.description ?? '',
      icon: manifest.icon ?? 'folder',
      order: Number.isFinite(manifest.order) ? manifest.order : 100,
      runtime,
      entry,
      shell,
      appearance,
      extraLayers: Array.isArray(manifest.extraLayers) ? manifest.extraLayers : [],
      defaultRoute: manifest.defaultRoute ?? (defaultPage ? defaultPage.route : `/${manifest.id}`),
      rootDir,
      serverFile: fs.existsSync(serverFile) ? serverFile : null,
      styleFile: fs.existsSync(styleFile) ? styleFile : null,
      dataDir: path.join(rootDir, 'data'),
      modules,
      pages: flatPages,
      defaultPage,
    });
  }
  projects.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return { projects, skipped, errors };
}

/** 按剖面挂载项目：mount 声明 { project, sections? }；返回挂载后的项目视图（含过滤后的模块/页面）。 */
export function applyMount(projects, mount) {
  const out = [];
  for (const entry of mount ?? []) {
    const project = projects.find((p) => p.id === entry.project);
    if (!project) continue;
    const sections = Array.isArray(entry.sections) && entry.sections.length ? entry.sections.filter((s) => SECTIONS.includes(s)) : SECTIONS;
    const modules = project.modules.filter((m) => sections.includes(m.section));
    const pages = modules.flatMap((m) => m.pages);
    out.push({
      ...project,
      sections,
      modules,
      pages,
      defaultPage: pages.find((p) => !p.hidden && p.route === project.defaultRoute)
        ?? pages.find((p) => !p.hidden && p.section === sections[0])
        ?? pages.find((p) => !p.hidden)
        ?? null,
    });
  }
  return out;
}
