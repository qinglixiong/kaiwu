/**
 * C05 装配根 · 编译期模块组合（S31）。
 * 只消费 B07 模块清单；启动/构建期校验 DAG、循环依赖与资源冲突，不做运行期热加载。
 */
import { composeModules, validateModuleGraph, defineModuleManifest, moduleManifestDigest } from '#b07';

export function assembleModules(modules) {
  if (!Array.isArray(modules) || modules.length === 0) {
    const e = new Error('模块装配需要至少一个模块清单'); e.code = 'MODULES_EMPTY'; e.status = 500; throw e;
  }
  const composed = composeModules(modules);
  return Object.freeze({
    ...composed,
    digest: moduleManifestDigest(composed.modules.map((m) => ({ name: m.name, version: m.version, dependsOn: m.dependsOn, resources: m.resources }))),
    check: () => validateModuleGraph(modules),
    manifest: (name) => composed.modules.find((m) => m.name === name) ?? null,
  });
}
export { defineModuleManifest, validateModuleGraph, composeModules, moduleManifestDigest };
