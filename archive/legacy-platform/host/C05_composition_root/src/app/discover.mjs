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

/** 列出 projectsRoot 下合规的项目目录名（排除隐藏目录与 data/node_modules），按名排序。 */
function listProjectDirs(projectsRoot) {
  return fs.readdirSync(projectsRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'data' && e.name !== 'node_modules')
    .map((e) => e.name)
    .sort();
}

/** 读取并校验项目清单；不合规时按原顺序写入 errors/skipped 并返回 null。 */
function loadProjectManifest(rootDir, dir, errors, skipped) {
  const manifestFile = path.join(rootDir, 'project.json');
  if (!fs.existsSync(manifestFile)) {
    skipped.push({ dir, reason: '缺 project.json（不合规目录安静跳过）' });
    return null;
  }
  let manifest;
  try {
    manifest = readJson(manifestFile);
  } catch (e) {
    errors.push(e.message);
    skipped.push({ dir, reason: e.message });
    return null;
  }
  if (manifest.id !== dir) {
    const msg = `projects/${dir}/project.json 的 id（${String(manifest.id)}）必须等于目录名 ${dir}`;
    errors.push(msg);
    skipped.push({ dir, reason: msg });
    return null;
  }
  if (!manifest.title) {
    const msg = `projects/${dir}: 缺 title`;
    errors.push(msg);
    skipped.push({ dir, reason: msg });
    return null;
  }
  return manifest;
}

/** 发现单个模块下的全部页面（page.json + view.mjs），重复页面留痕。 */
function discoverModulePages(moduleRoot, section, modDir, dir, mm, errors, seenPages) {
  const pages = [];
  const pagesRoot = path.join(moduleRoot, 'pages');
  if (!isDir(pagesRoot)) return pages;
  const pageDirs = fs.readdirSync(pagesRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory()).map((e) => e.name).sort();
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
  return pages;
}

/** 发现单个模块：校验 module.json、收集页面并组装模块视图；失败返回 null。 */
function discoverModule(sectionDir, section, modDir, dir, errors, seenPages) {
  const moduleRoot = path.join(sectionDir, modDir);
  const moduleFile = path.join(moduleRoot, 'module.json');
  if (!fs.existsSync(moduleFile)) {
    errors.push(`projects/${dir}/modules/${section}/${modDir}: 缺 module.json`);
    return null;
  }
  let mm;
  try {
    mm = readJson(moduleFile);
  } catch (e) {
    errors.push(e.message);
    return null;
  }
  if (mm.id !== modDir) {
    errors.push(`projects/${dir}/modules/${section}/${modDir}/module.json 的 id（${String(mm.id)}）必须等于目录名`);
    return null;
  }
  const pages = discoverModulePages(moduleRoot, section, modDir, dir, mm, errors, seenPages);
  pages.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return {
    id: modDir,
    title: mm.title ?? modDir,
    icon: mm.icon ?? 'folder',
    order: Number.isFinite(mm.order) ? mm.order : 100,
    collapsed: mm.collapsed === true,
    section,
    route: `/${dir}/${section}/${modDir}`,
    moduleDir: moduleRoot,
    pages,
  };
}

/** 扫描项目 modules 目录下全部业务/管理分区与模块，返回模块视图数组。 */
function discoverProjectModules(rootDir, dir, errors) {
  const modules = [];
  const seenPages = new Set();
  const modulesRoot = path.join(rootDir, 'modules');
  if (!isDir(modulesRoot)) return modules;
  for (const section of SECTIONS) {
    const sectionDir = path.join(modulesRoot, section);
    if (!isDir(sectionDir)) continue;
    const modDirs = fs.readdirSync(sectionDir, { withFileTypes: true })
      .filter((e) => e.isDirectory()).map((e) => e.name).sort();
    for (const modDir of modDirs) {
      const mod = discoverModule(sectionDir, section, modDir, dir, errors, seenPages);
      if (mod) modules.push(mod);
    }
  }
  return modules;
}

/** 汇总模块下全部页面，按 manifest.defaultRoute / projects / 首个可见页解析默认页。 */
function resolveDefaultPage(modules, manifest) {
  const flatPages = modules.flatMap((m) => m.pages);
  const visiblePages = flatPages.filter((p) => !p.hidden);
  const defaultPage = visiblePages.find((p) => p.route === manifest.defaultRoute)
    ?? visiblePages.find((p) => p.id === 'projects')
    ?? visiblePages[0]
    ?? null;
  return { flatPages, defaultPage };
}

/** 组装单个项目的发现结果视图（运行时/入口/壳与主题声明、server/style 路径等）。 */
function buildProjectView({ rootDir, manifest, modules, flatPages, defaultPage, config }) {
  const serverFile = path.join(rootDir, 'server.mjs');
  const styleFile = path.join(rootDir, 'style.css');
  const runtime = manifest.runtime === 'standalone' ? 'standalone' : 'host';
  const entry = manifest.entry ?? (runtime === 'standalone' ? `/${manifest.id}/` : null);
  /* 壳/主题声明：项目 manifest.shell / manifest.theme 自选；缺省走 shell.config.mjs 的 design.shell / design.theme，再读不到回落 console / standard。
     兼容期旧 manifest 的 appearance 字段不再读取（不报错），项目配置不得再写该字段。 */
  const design = config?.design ?? {};
  const fallbackShell = typeof design.shell === 'string' && design.shell.trim() ? design.shell.trim() : 'console';
  const fallbackTheme = typeof design.theme === 'string' && design.theme.trim() ? design.theme.trim() : 'standard';
  const shell = typeof manifest.shell === 'string' && manifest.shell.trim() ? manifest.shell.trim() : fallbackShell;
  const theme = typeof manifest.theme === 'string' && manifest.theme.trim() ? manifest.theme.trim() : fallbackTheme;
  return {
    id: manifest.id,
    title: manifest.title,
    description: manifest.description ?? '',
    icon: manifest.icon ?? 'folder',
    order: Number.isFinite(manifest.order) ? manifest.order : 100,
    runtime,
    entry,
    shell,
    theme,
    extraLayers: Array.isArray(manifest.extraLayers) ? manifest.extraLayers : [],
    defaultRoute: manifest.defaultRoute ?? (defaultPage ? defaultPage.route : `/${manifest.id}`),
    rootDir,
    serverFile: fs.existsSync(serverFile) ? serverFile : null,
    styleFile: fs.existsSync(styleFile) ? styleFile : null,
    dataDir: path.join(rootDir, 'data'),
    modules,
    pages: flatPages,
    defaultPage,
  };
}

/**
 * 发现全部合规项目；不合规目录安静跳过并在 skipped 里留痕，绝不因一个坏项目拖垮宿主。
 * @returns {{projects: Array, skipped: Array<{dir:string, reason:string}>, errors: string[]}}
 */
export function discoverProjects(projectsRoot, config = {}) {
  const projects = [];
  const skipped = [];
  const errors = [];
  if (!projectsRoot || !isDir(projectsRoot)) return { projects, skipped, errors };

  const dirs = listProjectDirs(projectsRoot);
  for (const dir of dirs) {
    const rootDir = path.join(projectsRoot, dir);
    const manifest = loadProjectManifest(rootDir, dir, errors, skipped);
    if (!manifest) continue;
    const modules = discoverProjectModules(rootDir, dir, errors);
    modules.sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || a.order - b.order || a.id.localeCompare(b.id));
    const { flatPages, defaultPage } = resolveDefaultPage(modules, manifest);
    projects.push(buildProjectView({ rootDir, manifest, modules, flatPages, defaultPage, config }));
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
