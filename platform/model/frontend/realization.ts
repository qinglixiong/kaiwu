/**
 * 前端实现层模型（PSM）：描述仓库里真实存在的框架绑定、整页渲染器、客户端运行时、壳适配器、主题与模板实现。
 * 状态一律来自机器登记表（manifest/registry 的显式 status）或“实现入口 + 契约测试文件同时存在”的客观判据，
 * 绝不使用正则扫源码里的 export 字符串，也不因为实现未做完而删掉规范节点。
 */
import fs from 'node:fs';
import path from 'node:path';
import { RENDERERS } from '../../app/renderers/index.ts';
import { CLIENT_RUNTIMES } from '../../app/clients/index.ts';
import { SHELL_ADAPTERS } from '../../app/shell-adapters/index.ts';
import { implementationEdge, modelRef, realizationNode, type ModelEdge, type ModelFragment, type ModelNode, type ModelRef, type ModelStatus } from '../shared/index.ts';
import type {
  ClientRuntimeRealization, ComponentBindingRealization, PageTemplateRealization,
  RendererRealization, ShellAdapterRealization, ThemeRealization,
} from './types.ts';

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

function rel(repoRoot: string, abs: string): string {
  return toPosix(path.relative(repoRoot, abs));
}

function isAvailableFile(abs: string): boolean {
  return fs.existsSync(abs) && fs.statSync(abs).isFile();
}

/** 绑定契约测试文件允许标准命名（react-binding.test.ts）或组合命名（host-bindings.test.ts），不误伤共用测试套件。 */
function findBindingTestFile(testsDir: string, framework: string): string | null {
  if (!fs.existsSync(testsDir)) return null;
  const files = fs.readdirSync(testsDir).filter((f) => f.endsWith('.test.ts')).sort();
  const own = files.find((f) => f === `${framework}-binding.test.ts`);
  if (own) return path.join(testsDir, own);
  const shared = files.find((f) => f === 'host-bindings.test.ts' || (f.includes('binding') && f.includes(framework)));
  return shared ? path.join(testsDir, shared) : null;
}

function readJsonSafe(file: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function maturityInfo(manifest: Record<string, unknown> | null): { status: ModelStatus; knownGaps: readonly string[]; version: string } {
  const maturity = manifest?.['maturity'];
  const level = maturity && typeof maturity === 'object' ? (maturity as Record<string, unknown>)['level'] : undefined;
  const gaps = maturity && typeof maturity === 'object' ? (maturity as Record<string, unknown>)['knownGaps'] : undefined;
  return {
    status: level === 'evidence-backed' ? 'available' : 'reserved',
    knownGaps: Array.isArray(gaps) ? gaps.filter((g): g is string => typeof g === 'string') : [],
    version: typeof manifest?.['version'] === 'string' ? (manifest['version'] as string) : '0.0.0',
  };
}

const COMPONENT_LABELS: Readonly<Record<string, string>> = {
  button: '按钮', 'cascade-dropdown': '级联下拉', 'cascade-nav': '级联导航', checkbox: '复选框', dialog: '对话框',
  input: '输入框', select: '下拉选择', switch: '开关', table: '数据表格', tabs: '标签页', toast: '轻提示',
};

/** 前端实现层（PSM）片段：每个实现节点以 implements 指向它实现的规范节点。 */
export function loadFrontendRealizationFragment(repoRoot: string): ModelFragment {
  const nodes: ModelNode[] = [];
  const edges: ModelEdge[] = [];

  const componentsRoot = path.join(repoRoot, 'platform/frontend/components');
  const componentDirs = fs.existsSync(componentsRoot)
    ? fs.readdirSync(componentsRoot).filter((d) => isAvailableFile(path.join(componentsRoot, d, 'manifest.json'))).sort()
    : [];

  for (const componentId of componentDirs) {
    const absDir = path.join(componentsRoot, componentId);
    const gaps = maturityInfo(readJsonSafe(path.join(absDir, 'manifest.json'))).knownGaps;
    for (const framework of ['react', 'vue'] as const) {
      const entryAbs = path.join(absDir, `src/bindings/${framework}.ts`);
      const testAbs = findBindingTestFile(path.join(absDir, 'tests'), framework);
      const entryRel = rel(repoRoot, entryAbs);
      const testRel = testAbs ? rel(repoRoot, testAbs) : `platform/frontend/components/${componentId}/tests`;
      const status: ModelStatus = isAvailableFile(entryAbs) && testAbs !== null ? 'available' : 'reserved';
      const ref = modelRef('frontend', 'ComponentBinding', `${componentId}-${framework}`);
      const model: ComponentBindingRealization = {
        componentId, framework, entryModule: entryRel, contractTestFile: testRel, knownGaps: gaps, status,
      };
      nodes.push(realizationNode({
        ref,
        label: `${COMPONENT_LABELS[componentId] ?? componentId} · ${framework === 'react' ? 'React' : 'Vue'} 绑定`,
        summary: status === 'available' ? '绑定入口与契约测试均已就位' : '绑定位已预留，入口或契约测试未齐',
        businessMeaning: `把无头${COMPONENT_LABELS[componentId] ?? componentId}翻译成 ${framework === 'react' ? 'React' : 'Vue'} 能直接渲染的组件`,
        useWhen: `应用选择 ${framework} 渲染框架时，由该绑定把 View IR 编译成框架节点`,
        status,
        source: { path: entryRel },
      }, model));
      edges.push(implementationEdge(ref, modelRef('frontend', 'Component', componentId)));
    }
  }

  for (const fw of Object.keys(RENDERERS).sort()) {
    const entry = RENDERERS[fw]!;
    const ref = modelRef('frontend', 'Renderer', fw);
    const model: RendererRealization = { framework: fw, status: entry.status, entryModule: `platform/app/renderers/${fw}/renderer.ts` };
    nodes.push(realizationNode({
      ref, label: `整页渲染器实现 · ${fw}`, summary: `登记表显式状态：${entry.status}`,
      businessMeaning: `把整页声明树交给 ${fw} 跑成 HTML 的执行器（组件绑定可用不代表整页渲染器已可用）`,
      useWhen: `渲染形态或宿主指定 ${fw} 框架且对应渲染器状态为 available 时`,
      status: entry.status, source: { path: entry.status === 'available' ? model.entryModule : 'platform/app/renderers/index.ts' },
    }, model));
    edges.push(implementationEdge(ref, modelRef('frontend', 'RenderFramework', fw)));
  }

  for (const fw of Object.keys(CLIENT_RUNTIMES).sort()) {
    const entry = CLIENT_RUNTIMES[fw]!;
    const ref = modelRef('frontend', 'ClientRuntime', fw);
    const model: ClientRuntimeRealization = { framework: fw, consoleEntry: entry.consoleEntry, shellEntry: entry.shellEntry, status: entry.status };
    nodes.push(realizationNode({
      ref, label: `客户端运行时实现 · ${fw}`, summary: `浏览器端挂载运行时，登记表状态 ${entry.status}`,
      businessMeaning: `页面打开后让 ${fw} 在浏览器里接管交互的客户端启动器`,
      useWhen: `需要客户端交互且渲染框架为 ${fw} 时`,
      status: entry.status, source: { path: entry.consoleEntry },
    }, model));
    edges.push(implementationEdge(ref, modelRef('frontend', 'RenderFramework', fw)));
  }

  for (const kind of Object.keys(SHELL_ADAPTERS).sort()) {
    const entry = SHELL_ADAPTERS[kind as keyof typeof SHELL_ADAPTERS];
    const status: ModelStatus = entry.status;
    const ref = modelRef('frontend', 'ShellAdapter', kind);
    const model: ShellAdapterRealization = { kind, status };
    nodes.push(realizationNode({
      ref, label: `外壳适配器实现 · ${kind}`, summary: `壳嵌入实现，登记表状态 ${status}`,
      businessMeaning: `决定外壳以原生 DOM、Web Component 还是 iframe 方式嵌入页面`,
      useWhen: status === 'available' ? '跨技术栈嵌入或隔离需求匹配时可用' : '尚未实现，禁止静默选用',
      status, source: { path: 'platform/app/shell-adapters/index.ts' },
    }, model));
    edges.push(implementationEdge(ref, modelRef('frontend', 'ShellEmbedding', kind)));
  }

  // 主题实现：读取 themes 目录下 manifest.json，按能力成熟度挂到品牌主题规范。
  const themesRoot = path.join(repoRoot, 'platform/frontend/themes');
  if (fs.existsSync(themesRoot)) {
    for (const dir of fs.readdirSync(themesRoot).sort()) {
      const manifestAbs = path.join(themesRoot, dir, 'manifest.json');
      if (!isAvailableFile(manifestAbs)) continue;
      const info = maturityInfo(readJsonSafe(manifestAbs));
      const ref = modelRef('frontend', 'ThemePackage', dir);
      const model: ThemeRealization = { themePackage: dir, version: info.version, status: info.status };
      nodes.push(realizationNode({
        ref, label: `主题实现 · ${dir}`, summary: `主题包 ${dir}（${info.version}）`,
        businessMeaning: '一套已落地的主题令牌包，给按钮、表格、外壳提供统一配色与尺寸',
        useWhen: info.status === 'available' ? '应用需要完整视觉主题时直接消费该主题包' : '该主题实现尚未达标，仅作预留',
        status: info.status, source: { path: rel(repoRoot, manifestAbs) },
      }, model));
      edges.push(implementationEdge(ref, modelRef('frontend', 'Theme', 'brand-theme')));
    }
  }

  // 页面模板实现：扫描 templates 下 manifest.json，按模板族映射到规范 PageTemplate（list → list-page）。
  const templatesRoot = path.join(repoRoot, 'platform/frontend/templates');
  if (fs.existsSync(templatesRoot)) {
    const templateToSpec: Readonly<Record<string, string>> = { list: 'list-page', detail: 'detail-page', form: 'form-page', dashboard: 'dashboard-page' };
    for (const dir of fs.readdirSync(templatesRoot).sort()) {
      const manifestAbs = path.join(templatesRoot, dir, 'manifest.json');
      if (!isAvailableFile(manifestAbs)) continue;
      const info = maturityInfo(readJsonSafe(manifestAbs));
      const specId = templateToSpec[dir];
      const ref = modelRef('frontend', 'PageTemplatePackage', dir);
      const model: PageTemplateRealization = { templatePackage: dir, archetypeTemplateId: specId ?? dir, knownGaps: info.knownGaps, status: specId ? info.status : 'reserved' };
      nodes.push(realizationNode({
        ref, label: `页面模板实现 · ${dir}`, summary: `页面模板包 ${dir}，覆盖 ${model.archetypeTemplateId} 规范`,
        businessMeaning: `已落地的 ${dir} 页面骨架代码，包含槽位折叠与响应式规则`,
        useWhen: info.status === 'available' && specId ? `需要 ${specId} 页面结构时直接选用` : '该模板实现尚未立住，不可当作成品默认启用',
        status: specId ? info.status : 'reserved', source: { path: rel(repoRoot, manifestAbs) },
      }, model));
      if (specId) edges.push(implementationEdge(ref, modelRef('frontend', 'PageTemplate', specId)));
    }
  }

  return { group: 'frontend', nodes, edges };
}
