/**
 * 页面需求：把模块注册派生成"每个页面要求哪些语义槽位"，供资产中心反向显示"谁在用这个槽位"。
 * 这里只做一次换算，不新增第二份事实源——页面要什么、叫什么，仍然由模块注册声明决定。
 */
import { appModules } from './registry.ts';
import { DEFAULT_SHELL_LAYOUT, buildShellProfile } from './shell.ts';
import type { NavigationNodeDef, NavigationSectionDef } from '../public/contracts/navigation/src/index.ts';
import type { PageRequirementView } from './showcase/model/projection.ts';

/** 路由到人话标题：模块注册里导航节点挂的 label 就是用户看到的那个名字。 */
function routeLabels(): Map<string, string> {
  const labels = new Map<string, string>();
  const walk = (nodes: readonly NavigationNodeDef[]): void => {
    for (const node of nodes) {
      const routeId = node.target?.routeId;
      if (routeId && !labels.has(routeId)) labels.set(routeId, node.labelKey);
      if (node.children) walk(node.children);
    }
  };
  for (const mod of appModules()) {
    for (const section of (mod.registration.navigation ?? []) as readonly NavigationSectionDef[]) walk(section.items);
  }
  return labels;
}

export function currentPageRequirements(layout = DEFAULT_SHELL_LAYOUT): PageRequirementView[] {
  const labels = routeLabels();
  return buildShellProfile(appModules(), layout).pages.map((page) => ({
    id: page.id,
    title: labels.get(page.id) ?? page.title ?? page.id,
    requires: [...(page.requires ?? [])],
  }));
}
