/**
 * 前端领域纯投影引擎：把 FrontendSourceData 映射为节点 + 关系边的 ModelFragment。
 * 不读文件系统、不依赖框架；所有跨模型边只指向本片段内真实存在的节点，保证单域闭合一性。
 */
import { modelRef, type ModelEdge, type ModelFragment, type ModelMeta, type ModelNode, type ModelRef, type ModelStatus } from '../shared/index.ts';
import type {
  ComponentInput, FrontendSourceData, PackageManifestBase, RegistryEntryInput,
} from './types.ts';

const pkgStatus = (base: PackageManifestBase): ModelStatus => (base.maturity === 'reserved' ? 'reserved' : 'available');

function metaFor(group: 'frontend', kind: string, name: string, status: ModelStatus, label: string, summary: string, path: string, selector?: string): ModelMeta {
  return {
    ref: modelRef(group, kind, name),
    status,
    label,
    summary,
    source: selector === undefined ? { path } : { path, selector },
  };
}

export function projectFrontendModels(data: FrontendSourceData): ModelFragment {
  const nodes: ModelNode[] = [];
  const edges: ModelEdge[] = [];
  const packageRefs = new Map<string, ModelRef>();

  const registerPackage = (dirName: string, ref: ModelRef): void => {
    packageRefs.set(dirName, ref);
  };

  for (const token of data.tokens) {
    const ref = modelRef('frontend', 'DesignToken', token.base.dirName);
    registerPackage(token.base.dirName, ref);
    nodes.push({
      meta: metaFor('frontend', 'DesignToken', token.base.dirName, pkgStatus(token.base), `设计令牌 ${token.base.dirName}`,
        `前端颜色、字号、行高与间距的底层刻度集合，共 ${token.tokenCount} 个令牌变量。`, token.base.manifestPath, 'version'),
      model: { tokenSetId: token.base.dirName, version: token.base.version, tokenPrefix: token.tokenPrefix, tokenCount: token.tokenCount },
    });
  }

  for (const slot of data.slots) {
    nodes.push({
      meta: metaFor('frontend', 'ShellSlot', slot.id, 'available', slot.label,
        `${slot.group} 组的语义槽位${slot.baseline ? '（平台底线槽位）' : '（可选增强槽位）'}，顺序 ${slot.order}。`,
        'platform/public/contracts/shell-slots/src/index.ts', `SHELL_SLOT_DEFINITIONS#${slot.id}`),
      model: { slotId: slot.id, group: slot.group, baseline: slot.baseline, order: slot.order },
    });
  }

  for (const entry of data.shellAdapters) {
    const ref = modelRef('frontend', 'ShellAdapter', entry.id);
    registerPackage(entry.id, ref);
    nodes.push({
      meta: { ref, status: entry.status, label: `外壳适配器 ${entry.id}`, summary: '外壳在文档中的承载形态（原生文档流、自定义元素或独立 frame）。', source: entry.source },
      model: { registryId: entry.id, facts: entry.facts },
    });
  }

  for (const entry of data.renderers) {
    const ref = modelRef('frontend', 'Renderer', entry.id);
    registerPackage(entry.id, ref);
    nodes.push({
      meta: { ref, status: entry.status, label: `页面渲染框架 ${entry.id}`, summary: '页面级渲染器登记项，负责把页面声明渲染为标记或应用树。', source: entry.source },
      model: { registryId: entry.id, facts: entry.facts },
    });
  }

  for (const entry of data.clientRuntimes) {
    const ref = modelRef('frontend', 'ClientRuntime', entry.id);
    registerPackage(entry.id, ref);
    nodes.push({
      meta: { ref, status: entry.status, label: `客户端运行时 ${entry.id}`, summary: '浏览器端接管页面交互与跳转的运行时入口登记项。', source: entry.source },
      model: { registryId: entry.id, facts: entry.facts },
    });
  }

  for (const entry of data.renderModes) {
    const ref = modelRef('frontend', 'RenderMode', entry.id);
    registerPackage(entry.id, ref);
    nodes.push({
      meta: { ref, status: entry.status, label: `渲染时机 ${entry.id}`, summary: '决定页面在服务端、构建期还是浏览器里产出首屏标记的时机声明。', source: entry.source },
      model: { registryId: entry.id, facts: entry.facts },
    });
  }

  for (const theme of data.themes) {
    const ref = modelRef('frontend', 'Theme', theme.base.dirName);
    registerPackage(theme.base.dirName, ref);
    nodes.push({
      meta: metaFor('frontend', 'Theme', theme.base.dirName, pkgStatus(theme.base), `主题 ${theme.base.dirName}`,
        `覆盖语义令牌的配色与质感方案，包含 ${theme.schemes.map((s) => s.scheme).join('、') || '默认'} 方案。`, theme.base.manifestPath),
      model: { themeId: theme.base.dirName, version: theme.base.version, schemes: theme.schemes },
    });
  }

  for (const comp of data.components) {
    const ref = modelRef('frontend', 'Component', comp.base.dirName);
    registerPackage(comp.base.dirName, ref);
    nodes.push({
      meta: metaFor('frontend', 'Component', comp.base.dirName, pkgStatus(comp.base), `基础组件 ${comp.base.dirName}`,
        '框架无关的组件核心（props、状态、事件与外观），通过各框架薄绑定渲染。', comp.base.manifestPath, 'version'),
      model: {
        componentId: comp.base.dirName,
        version: comp.base.version,
        contractSurface: comp.base.contractSurface,
        publicSurface: comp.base.publicSurface,
        dependencies: comp.base.dependencies,
        maturity: comp.base.maturity,
        bindings: comp.bindings.map((b) => ({ framework: b.framework, status: b.status, path: b.relPath })),
      },
    });
    for (const binding of comp.bindings) {
      const bName = `${comp.base.dirName}-${binding.framework}`;
      const bRef = modelRef('frontend', 'ComponentBinding', bName);
      nodes.push({
        meta: metaFor('frontend', 'ComponentBinding', bName, binding.status, `${comp.base.dirName} 的 ${binding.framework} 绑定`,
          binding.status === 'available' ? '该组件在此框架上已有可导出的真实绑定实现。' : '该绑定位置已预留，尚未导出真实绑定实现。',
          binding.relPath),
        model: { componentId: comp.base.dirName, framework: binding.framework, entry: binding.relPath },
      });
      edges.push({ from: ref, to: bRef, relation: 'binds' });
    }
  }

  for (const pkg of data.primitives) {
    const ref = modelRef('frontend', 'Primitive', pkg.base.dirName);
    registerPackage(pkg.base.dirName, ref);
    nodes.push({
      meta: metaFor('frontend', 'Primitive', pkg.base.dirName, pkgStatus(pkg.base), `交互原语 ${pkg.base.dirName}`,
        '可复用的基础交互规则与契约（如无样式状态判定）。', pkg.base.manifestPath),
      model: { primitiveId: pkg.base.dirName, version: pkg.base.version, dependencies: pkg.base.dependencies },
    });
  }

  for (const vp of data.viewPackages) {
    const isRuntime = vp.base.dirName === 'view-runtime';
    const kind = isRuntime ? 'ViewRuntime' : 'ViewBinding';
    const ref = modelRef('frontend', kind, vp.base.dirName);
    registerPackage(vp.base.dirName, ref);
    nodes.push({
      meta: metaFor('frontend', kind, vp.base.dirName, pkgStatus(vp.base), isRuntime ? '无头视图运行时' : '框架视图翻译层',
        isRuntime ? '创建与描述中立视图节点的基础结构。' : '把中立视图节点机械翻译为具体框架节点（如 React 元素或 Vue VNode）。',
        vp.base.manifestPath),
      model: {
        packageId: vp.base.dirName,
        version: vp.base.version,
        role: isRuntime ? 'view-runtime' : 'translator',
        publicSurface: vp.base.publicSurface,
      },
    });
  }

  for (const layout of data.layouts) {
    const ref = modelRef('frontend', 'Shell', layout.base.dirName);
    registerPackage(layout.base.dirName, ref);
    nodes.push({
      meta: metaFor('frontend', 'Shell', layout.base.dirName, pkgStatus(layout.base), `应用外壳布局 ${layout.base.dirName}`,
        `声明页面区域、槽位提供情况与壳适配器的外壳布局方案（适配器 ${layout.adapter}）。`, layout.base.manifestPath),
      model: {
        layoutId: layout.base.dirName,
        version: layout.base.version,
        adapter: layout.adapter,
        slotStates: layout.slotStates,
        regionIds: layout.regionIds,
        features: layout.features,
        bindings: layout.bindings.map((b) => ({ framework: b.framework, status: b.status, path: b.relPath })),
      },
    });
    const slotIds = new Set(data.slots.map((s) => s.id));
    for (const slotId of Object.keys(layout.slotStates)) {
      if (slotIds.has(slotId)) {
        edges.push({ from: ref, to: modelRef('frontend', 'ShellSlot', slotId), relation: 'composes' });
      }
    }
    edges.push({ from: ref, to: modelRef('frontend', 'ShellAdapter', layout.adapter), relation: 'binds' });

    const navRef = modelRef('frontend', 'Navigation', layout.base.dirName);
    nodes.push({
      meta: metaFor('frontend', 'Navigation', layout.base.dirName, pkgStatus(layout.base), `外壳导航 ${layout.base.dirName}`,
        '外壳主导航与局部导航的承载方式声明。', `platform/frontend/layouts/${layout.base.dirName}/appearance/navigation.json`),
      model: { layoutId: layout.base.dirName, presentation: layout.navPresentation, localState: layout.navLocalState },
    });
    edges.push({ from: ref, to: navRef, relation: 'composes' });
  }

  for (const tpl of data.templates) {
    const ref = modelRef('frontend', 'PageTemplate', tpl.base.dirName);
    registerPackage(tpl.base.dirName, ref);
    nodes.push({
      meta: metaFor('frontend', 'PageTemplate', tpl.base.dirName, pkgStatus(tpl.base), `页面模板 ${tpl.base.title}`,
        `定义页面区域划分、页面状态与多端响应规则的模板（类型 ${tpl.templateType}）。`, tpl.base.manifestPath),
      model: { templateId: tpl.base.dirName, version: tpl.base.version, templateType: tpl.templateType, regions: tpl.regions, states: tpl.states },
    });
    const slotIds = new Set(data.slots.map((s) => s.id));
    for (const region of tpl.regions) {
      if (slotIds.has(region.id)) {
        edges.push({ from: ref, to: modelRef('frontend', 'ShellSlot', region.id), relation: 'composes' });
      }
    }
  }

  for (const icons of data.iconSets) {
    const ref = modelRef('frontend', 'IconSet', icons.base.dirName);
    registerPackage(icons.base.dirName, ref);
    nodes.push({
      meta: metaFor('frontend', 'IconSet', icons.base.dirName, pkgStatus(icons.base), `图标集 ${icons.base.dirName}`,
        `平台内置矢量图标集合，当前登记 ${icons.iconCount} 个图标名。`, icons.base.manifestPath),
      model: { iconSetId: icons.base.dirName, version: icons.base.version, iconCount: icons.iconCount },
    });
  }

  // 真实 manifest dependencies 投影为 requires 边（目标必须在已登记的包节点中解析到）
  const emitDeps = (base: PackageManifestBase, from: ModelRef): void => {
    for (const dep of base.dependencies) {
      const target = packageRefs.get(dep);
      if (target && modelRefKeyOf(target) !== modelRefKeyOf(from)) {
        edges.push({ from, to: target, relation: 'requires' });
      }
    }
  };
  for (const t of data.tokens) emitDeps(t.base, modelRef('frontend', 'DesignToken', t.base.dirName));
  for (const t of data.themes) emitDeps(t.base, modelRef('frontend', 'Theme', t.base.dirName));
  for (const c of data.components) emitDeps(c.base, modelRef('frontend', 'Component', c.base.dirName));
  for (const p of data.primitives) emitDeps(p.base, modelRef('frontend', 'Primitive', p.base.dirName));
  for (const v of data.viewPackages) emitDeps(v.base, modelRef('frontend', v.base.dirName === 'view-runtime' ? 'ViewRuntime' : 'ViewBinding', v.base.dirName));
  for (const l of data.layouts) emitDeps(l.base, modelRef('frontend', 'Shell', l.base.dirName));
  for (const tpl of data.templates) emitDeps(tpl.base, modelRef('frontend', 'PageTemplate', tpl.base.dirName));

  return { group: 'frontend', nodes, edges };
}

function modelRefKeyOf(ref: ModelRef): string {
  return `${ref.group}/${ref.kind}/${ref.name}`;
}
