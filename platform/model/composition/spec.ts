/** 产品与工程组合规范模型（PIM）：6 类一等公民项目原型，覆盖全栈、静态站、纯前端、边缘服务、CLI 与组件库。 */
import { modelRef, specNode, type ModelFragment, type ModelNode } from '../shared/index.ts';
import type { ProjectArchetypeSpec } from './types.ts';

const SPEC_FILE = 'platform/model/composition/spec.ts';

export const PROJECT_ARCHETYPE_SPECS: readonly ProjectArchetypeSpec[] = [
  {
    archetypeId: 'fullstack-web-app', title: '全栈 Web 应用', deliveryForms: ['fullstack-web'], needsBackend: true, needsLongRunningServer: true, defaultStoragePortId: 'record-store',
    businessMeaning: '既有网页界面、又有后端服务与数据库的完整系统（如 CRM、ERP、进销存）',
    useWhen: '业务数据需要服务端统一管理、有登录权限或多页面协作流程时',
  },
  {
    archetypeId: 'static-web-site', title: '静态网站 / 内容站', deliveryForms: ['static-web'], needsBackend: false, needsLongRunningServer: false, defaultStoragePortId: null,
    businessMeaning: '提前生成好 HTML 文件就能放到任何静态服务器或 CDN 上的网站',
    useWhen: '企业官网、产品落地页、帮助文档等更新频率低、希望秒开和被搜索收录的场景',
  },
  {
    archetypeId: 'client-web-app', title: '纯前端 Web 应用 (SPA)', deliveryForms: ['client-web'], needsBackend: false, needsLongRunningServer: false, defaultStoragePortId: null,
    businessMeaning: '界面逻辑全在浏览器里跑，后端数据通过接口对接或纯本地使用的网页应用',
    useWhen: '本地单机工具、纯计算工具或已有现成外部 API 只需做前端壳时',
  },
  {
    archetypeId: 'edge-worker-service', title: '边缘 API 服务', deliveryForms: ['api-service'], needsBackend: true, needsLongRunningServer: false, defaultStoragePortId: 'transactional-store',
    businessMeaning: '部署到边缘节点按需响应 HTTP 接口请求的后端微服务，不带网页界面',
    useWhen: '只需要对外提供 API、Webhook 回调接收或轻量后端计算时',
  },
  {
    archetypeId: 'cli-tool', title: '命令行工具 (CLI)', deliveryForms: ['cli-tool'], needsBackend: false, needsLongRunningServer: false, defaultStoragePortId: null,
    businessMeaning: '在终端里输入命令执行的软件工具，不需要网页界面',
    useWhen: '开发者工具、自动化脚本、批处理任务时',
  },
  {
    archetypeId: 'component-library', title: '组件库 / 代码库', deliveryForms: ['library'], needsBackend: false, needsLongRunningServer: false, defaultStoragePortId: null,
    businessMeaning: '打包后供其他软件项目安装引用的可复用代码包，本身不独立运行',
    useWhen: '沉淀公共组件、SDK、通用工具函数供多个产品复用时',
  },
];

export function loadCompositionSpecificationFragment(): ModelFragment {
  const nodes: ModelNode[] = PROJECT_ARCHETYPE_SPECS.map((a) =>
    specNode({
      ref: modelRef('composition', 'ProjectArchetype', a.archetypeId),
      label: `项目原型规范 · ${a.title}`,
      summary: a.needsBackend ? '需要后端与数据持久化' : '纯前端/工具型交付物',
      businessMeaning: a.businessMeaning,
      useWhen: a.useWhen,
      source: { path: SPEC_FILE, selector: `ProjectArchetype:${a.archetypeId}` },
    }, a),
  );
  return { group: 'composition', nodes, edges: [] };
}
