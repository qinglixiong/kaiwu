/**
 * Schema 契约代码生成引擎（Codegen）：从规范模型的 JSON Schema 与端口/组件/数据实体契约生成 TypeScript 源码。
 * 纯函数、零外部网络/文件副作用；生成结果是声明式契约的直接投影，避免手写类型与 Schema 漂移。
 */
import type { JsonSchema } from '../shared/index.ts';
import type { DataEntitySpec, EventContractSpec, ExternalPortSpec, StoragePortSpec, WorkflowStateMachineSpec } from '../backend/types.ts';
import { entityRowJsonSchema } from '../backend/schema.ts';
import type { ComponentSpec } from '../frontend/types.ts';

function pascalCase(input: string): string {
  const cleaned = input.replace(/[^A-Za-z0-9]+/g, ' ').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  const joined = words.map((w) => (w.length <= 3 && w === w.toUpperCase() && /[A-Z]/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join('');
  const result = joined || 'Generated';
  return /^[0-9]/.test(result) ? `T${result}` : result;
}

function propKey(key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
}

/** JSON Schema 子集 → TypeScript 类型表达式字符串（对象/可选键/枚举/const/数组/联合/allOf/additionalProperties/$ref）。 */
export function schemaToTsType(schema: JsonSchema, root: JsonSchema = schema): string {
  if (schema.$ref) {
    const seg = schema.$ref.split('/').pop() ?? 'Ref';
    void root;
    return pascalCase(seg);
  }
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum && schema.enum.length > 0) return schema.enum.map((e) => JSON.stringify(e)).join(' | ');
  if (schema.allOf && schema.allOf.length > 0) {
    return schema.allOf.map((s) => {
      const part = schemaToTsType(s, root);
      return part.includes(' | ') ? `(${part})` : part;
    }).join(' & ');
  }
  if (schema.anyOf && schema.anyOf.length > 0) return schema.anyOf.map((s) => schemaToTsType(s, root)).join(' | ');
  if (schema.oneOf && schema.oneOf.length > 0) return schema.oneOf.map((s) => `(${schemaToTsType(s, root)})`).join(' | ');

  const t = schema.type;
  if (Array.isArray(t)) return t.map((x) => schemaToTsType({ ...schema, type: x }, root)).join(' | ');

  switch (t) {
    case 'string': return 'string';
    case 'number':
    case 'integer': return 'number';
    case 'boolean': return 'boolean';
    case 'null': return 'null';
    case 'array': return `ReadonlyArray<${schema.items ? schemaToTsType(schema.items, root) : 'unknown'}>`;
    case 'object': {
      const props = Object.entries(schema.properties ?? {});
      const addl = schema.additionalProperties;
      if (props.length === 0) {
        if (addl && typeof addl === 'object') return `Record<string, ${schemaToTsType(addl, root)}>`;
        return 'Record<string, unknown>';
      }
      const req = new Set(schema.required ?? []);
      const fields = props.map(([k, sub]) => `readonly ${propKey(k)}${req.has(k) ? '' : '?'}: ${schemaToTsType(sub, root)};`).join(' ');
      const base = `{ ${fields} }`;
      if (addl && typeof addl === 'object') return `${base} & Record<string, ${schemaToTsType(addl, root)}>`;
      if (addl === true) return `${base} & Record<string, unknown>`;
      return base;
    }
    default:
      if (schema.properties || schema.allOf || schema.additionalProperties !== undefined) {
        return schemaToTsType({ ...schema, type: 'object' }, root);
      }
      return 'unknown';
  }
}

/** 从任意 JSON Schema 生成完整可编译的 TS 类型声明文件内容（含顶层 $defs 定义）。 */
export function generateSchemaTypeFile(schema: JsonSchema, exportedName: string): string {
  const lines: string[] = [
    '/** 由平台规范模型代码生成引擎自动生成（Schema-First），请勿手工编辑。 */',
  ];
  if (schema.$defs) {
    for (const [defName, sub] of Object.entries(schema.$defs)) {
      lines.push(`export type ${pascalCase(defName)} = ${schemaToTsType(sub, schema)};`);
    }
    lines.push('');
  }
  lines.push(`export type ${exportedName} = ${schemaToTsType(schema, schema)};`, '');
  return lines.join('\n');
}

/** 从数据实体规范集合生成实体行类型映射文件（类型单一事实源为 entityRowJsonSchema）。 */
export function generateEntityRowTypesFile(entities: readonly DataEntitySpec[]): string {
  const ordered = [...entities].sort((a, b) => (a.entityId < b.entityId ? -1 : a.entityId > b.entityId ? 1 : 0));
  const lines: string[] = [
    '/** 由平台规范模型代码生成引擎自动生成（Schema-First，源自 DataEntitySpec），请勿手工编辑。',
    ' * 重新生成命令：node platform/model/backend/scripts/generate-entity-types.ts',
    ' */',
  ];
  for (const entity of ordered) {
    const typeName = `${pascalCase(entity.entityId)}EntityRow`;
    lines.push(`/** ${entity.tableName}：${entity.businessMeaning} */`);
    lines.push(`export type ${typeName} = ${schemaToTsType(entityRowJsonSchema(entity))};`, '');
  }
  lines.push('export interface EntityRowByEntityId {');
  for (const entity of ordered) {
    lines.push(`  readonly ${propKey(entity.entityId)}: ${pascalCase(entity.entityId)}EntityRow;`);
  }
  lines.push('}', '');
  return lines.join('\n');
}

/** 从存储端口或外部端口规范生成 TypeScript Port Interface（Ports & Adapters 标准契约代码）。 */
export function generatePortInterface(port: StoragePortSpec | ExternalPortSpec): string {
  const baseName = pascalCase(port.portId.split('.').pop()!);
  const interfaceName = baseName.endsWith('Port') ? baseName : `${baseName}Port`;
  const lines: string[] = [
    `/** ${port.businessMeaning} */`,
    `export interface ${interfaceName} {`,
  ];
  for (const op of port.operations) {
    lines.push(`  /** ${op.semantics} */`);
    lines.push(`  ${op.name}(input: ${schemaToTsType(op.inputSchema)}): ${schemaToTsType(op.outputSchema)};`);
  }
  lines.push('}', '');
  return lines.join('\n');
}

/** 由数据实体/组件 Props JSON Schema 直接生成 Props 类型或行类型。 */
export function generatePropsType(schema: JsonSchema, componentName: string): string {
  return generateSchemaTypeFile(schema, `${pascalCase(componentName)}Props`);
}

/** 从 JSON Schema 生成合法的非空示例值（纯函数，供 TCK 与契约样例复用）。 */
export function sampleValueForSchema(schema: JsonSchema): unknown {
  if (schema.const !== undefined) return schema.const;
  if (schema.enum && schema.enum.length > 0) return schema.enum[0];
  if (schema.default !== undefined) return schema.default;
  if (schema.anyOf && schema.anyOf.length > 0) return sampleValueForSchema(schema.anyOf[0]!);
  if (schema.oneOf && schema.oneOf.length > 0) return sampleValueForSchema(schema.oneOf[0]!);
  if (schema.allOf && schema.allOf.length > 0) {
    const merged = schema.allOf.filter((s) => s.type === 'object' || s.properties).reduce<Record<string, unknown>>((acc, s) => {
      const v = sampleValueForSchema(s);
      return v && typeof v === 'object' && !Array.isArray(v) ? { ...acc, ...(v as Record<string, unknown>) } : acc;
    }, {});
    if (Object.keys(merged).length > 0) return merged;
    return sampleValueForSchema(schema.allOf[0]!);
  }
  const t = Array.isArray(schema.type) ? schema.type.find((x) => x !== 'null') ?? 'string' : schema.type;
  switch (t) {
    case 'string': return '示例文本';
    case 'number':
    case 'integer': return Math.max(1, schema.minimum ?? 1);
    case 'boolean': return false;
    case 'array': {
      const count = Math.max(1, schema.minItems ?? 1);
      return Array.from({ length: count }, () => sampleValueForSchema(schema.items ?? { type: 'object' }));
    }
    case 'object':
    default: {
      const out: Record<string, unknown> = {};
      const props = schema.properties ?? {};
      for (const key of schema.required ?? []) {
        if (props[key]) out[key] = sampleValueForSchema(props[key]!);
      }
      return out;
    }
  }
}

/** 由组件 propsSchema 生成行为测试样本 Props：仅取必填键与 label 可读名称键，正文 children 由渲染插槽参数承载。 */
export function samplePropsForComponentSchema(schema: JsonSchema): { props: Record<string, unknown>; passTextChild: boolean } {
  const props: Record<string, unknown> = {};
  const allProps = schema.properties ?? {};
  for (const key of Object.keys(allProps).sort()) {
    if (key === 'children' || key.startsWith('on') || key.startsWith('aria-')) continue;
    const inRequired = (schema.required ?? []).includes(key);
    if (inRequired || key === 'label') props[key] = sampleValueForSchema(allProps[key]!);
  }
  const passTextChild = 'children' in allProps && !('label' in props) && !('title' in props);
  return { props, passTextChild };
}

export interface ComponentTckGenOptions {
  /** 直接内嵌到生成测试代码里的绑定模块 file:// URL；若同时设置环境变量 KAIWU_TCK_ENTRY_URL 则环境变量优先。 */
  readonly bindingEntryUrl?: string;
  /** 绑定的调用形态：默认渲染组件；hook 形态（如 useCascadeNav）在测试组件内部调用并断言状态视图。 */
  readonly bindingKind?: 'component' | 'hook';
  /** 固定要调用的绑定工厂导出名；缺省时按 createReact 或 createVue 前缀排序取首个函数导出。 */
  readonly factoryName?: string;
  /** 组件模式下额外断言渲染 HTML 包含的特征片段（如 role="dialog"）。 */
  readonly expectedHtmlIncludes?: string;
  /** hook 模式下传给 Hook 的级联声明基础参数（options 函数由生成代码构造，避免手写函数夹具）。 */
  readonly sampleHookLevels?: ReadonlyArray<{ id: string; ariaLabel: string; action: 'browse' | 'open' }>;
}

/**
 * 生成组件绑定的真实行为契约测试代码（不是断言常量非空的骨架）：
 * 动态加载真实绑定模块、调用真实绑定工厂、用 React SSR 或 Vue SSR 渲染/执行，并校验输出 HTML 与结构契约。
 * 运行时环境变量：KAIWU_TCK_ENTRY_URL（绑定模块 file:// URL）、可选 KAIWU_TCK_REPO_ROOT（解析 react/vue 用）。
 */
export function generateComponentBindingContractTest(spec: ComponentSpec, framework: 'react' | 'vue', options: ComponentTckGenOptions = {}): string {
  const bindingKind = options.bindingKind ?? 'component';
  const factoryName = options.factoryName ?? '';
  const preferredPrefix = framework === 'react' ? 'createReact' : 'createVue';
  const expectedSlice = options.expectedHtmlIncludes ?? '';

  const lines: string[] = [
    `/** ${spec.title}（${spec.aria.patternName}）${framework} 绑定真实行为契约测试（由规范模型 Codegen 生成） */`,
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import path from 'node:path';",
    "import { createRequire } from 'node:module';",
    '',
    `test('${spec.componentId}-${framework}: 绑定工厂可调用且真实渲染/状态结果满足契约', async () => {`,
    `  const entryUrl = process.env.KAIWU_TCK_ENTRY_URL || ${JSON.stringify(options.bindingEntryUrl ?? '')};`,
    "  assert.ok(entryUrl, '必须设置 KAIWU_TCK_ENTRY_URL 指向被测绑定模块');",
    "  const repoRequire = createRequire(path.join(process.env.KAIWU_TCK_REPO_ROOT || process.cwd(), 'package.json'));",
    "  const mod: Record<string, any> = await import(entryUrl);",
    `  const preferred = ${JSON.stringify(factoryName)};`,
    `  const prefix = ${JSON.stringify(preferredPrefix)};`,
    "  const key = preferred || Object.keys(mod).sort().find((k) => k.startsWith(prefix) && typeof mod[k] === 'function') || '';",
    "  assert.ok(key.length > 0 && typeof mod[key] === 'function', `模块未导出可用的 ${prefix}* 绑定工厂`);",
  ];

  if (framework === 'react') {
    lines.push("  const ReactApi: any = repoRequire('react');");
    lines.push("  const { renderToStaticMarkup }: { renderToStaticMarkup: (node: unknown) => string } = repoRequire('react-dom/server');");
    lines.push('  const comp: any = mod[key](ReactApi);');
    lines.push("  assert.ok(comp !== null && comp !== undefined, '绑定工厂必须返回非空组件定义');");
    if (bindingKind === 'hook') {
      lines.push(`  const levels: unknown[] = ${JSON.stringify(options.sampleHookLevels ?? [{ id: 'l1', ariaLabel: '一级', action: 'open' }])}.map((lv: { id: string; ariaLabel: string; action: 'browse' | 'open' }) => ({ ...lv, options: () => [{ id: 'o1', label: '示例选项' }] }));`);
      lines.push('  let hookResult: Record<string, unknown> | null = null;');
      lines.push("  const Probe = (): unknown => { hookResult = (comp as (...args: unknown[]) => unknown)(levels) as Record<string, unknown>; return ReactApi.createElement('div', { 'data-hook': 'ok' }, String(Object.keys(hookResult ?? {}).length)); };");
      lines.push('  const html = renderToStaticMarkup(ReactApi.createElement(Probe));');
      lines.push("  assert.ok(html.includes('data-hook=\"ok\"') && hookResult !== null, `Hook 未返回有效视图状态: ${html}`);");
      lines.push("  assert.ok('view' in (hookResult as object), '级联导航 Hook 结果必须包含 view 视图模型');");
    } else {
      const { props, passTextChild } = samplePropsForComponentSchema(spec.propsSchema);
      const finalProps = passTextChild ? { ...props, children: '示例正文' } : props;
      lines.push(`  const sampleProps: Record<string, unknown> = ${JSON.stringify(finalProps)};`);
      const reactCall = 'ReactApi.createElement(comp, sampleProps)';
      lines.push(`  const html: string = renderToStaticMarkup(${reactCall});`);
      lines.push('  assert.ok(typeof html === \'string\' && html.startsWith(\'<\') && html.length > 10, `组件真实渲染输出不是有效 HTML: ${html.slice(0, 120)}`);');
      if (expectedSlice) lines.push(`  assert.ok(html.includes(${JSON.stringify(expectedSlice)}), \`渲染 HTML 缺少契约特征 ${expectedSlice}，实际: \${html.slice(0, 200)}\`);`);
    }
  } else {
    lines.push("  const VueApi: any = repoRequire('vue');");
    lines.push("  const { renderToString }: { renderToString: (app: unknown) => Promise<string> } = repoRequire('@vue/server-renderer');");
    lines.push('  const comp: any = mod[key](VueApi);');
    lines.push("  assert.ok(comp !== null && comp !== undefined, '绑定工厂必须返回非空组件定义');");
    if (bindingKind === 'hook') {
      lines.push(`  const levels: unknown[] = ${JSON.stringify(options.sampleHookLevels ?? [{ id: 'l1', ariaLabel: '一级', action: 'open' }])}.map((lv: { id: string; ariaLabel: string; action: 'browse' | 'open' }) => ({ ...lv, options: () => [{ id: 'o1', label: '示例选项' }] }));`);
      lines.push('  let hookResult: Record<string, unknown> | null = null;');
      lines.push("  const app = VueApi.createSSRApp({ setup: () => { hookResult = (comp as (...args: unknown[]) => unknown)(levels) as Record<string, unknown>; return (): unknown => VueApi.h('div', String(Object.keys(hookResult ?? {}).length)); } });");
      lines.push('  const html: string = await renderToString(app);');
      lines.push('  assert.ok(hookResult !== null && \'view\' in (hookResult as object), `Vue Hook 未返回有效视图状态: ${html}`);');
    } else {
      const { props, passTextChild } = samplePropsForComponentSchema(spec.propsSchema);
      const finalProps = passTextChild ? { ...props, children: '示例正文' } : props;
      lines.push(`  const sampleProps: Record<string, unknown> = ${JSON.stringify(finalProps)};`);
      const renderExpr = 'VueApi.h(comp, sampleProps)';
      lines.push(`  const app = VueApi.createSSRApp(() => ${renderExpr});`);
      lines.push('  const html: string = await renderToString(app);');
      lines.push('  assert.ok(typeof html === \'string\' && html.startsWith(\'<\') && html.length > 10, `组件真实渲染输出不是有效 HTML: ${html.slice(0, 120)}`);');
      if (expectedSlice) lines.push(`  assert.ok(html.includes(${JSON.stringify(expectedSlice)}), \`渲染 HTML 缺少契约特征 ${expectedSlice}，实际: \${html.slice(0, 200)}\`);`);
    }
  }
  lines.push('});', '');
  return lines.join('\n');
}

function camelCaseIdent(pascal: string): string {
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

/** 由事件契约规范生成事件载荷 TS 类型文件（含按 topic 索引的 EventDetailByTopic 映射接口）。 */
export function generateEventContractTypesFile(contracts: readonly EventContractSpec[]): string {
  const ordered = [...contracts].sort((a, b) => (a.contractId < b.contractId ? -1 : a.contractId > b.contractId ? 1 : 0));
  const seenTopics = new Set<string>();
  const lines: string[] = [
    '/** 由平台事件契约规范模型自动生成（Schema-First），请勿手工编辑。',
    ' * 重新生成命令：node platform/model/backend/scripts/generate-contract-types.ts',
    ' */',
  ];
  for (const c of ordered) {
    if (seenTopics.has(c.topic)) throw new Error(`事件契约 topic 重复，无法生成唯一索引类型：${c.topic}`);
    seenTopics.add(c.topic);
    lines.push(`/** ${c.topic}：${c.businessMeaning} */`);
    lines.push(`export type ${pascalCase(c.contractId)}EventDetail = ${schemaToTsType(c.payloadSchema)};`, '');
  }
  lines.push('export interface EventDetailByTopic {');
  for (const c of ordered) lines.push(`  readonly ${propKey(c.topic)}: ${pascalCase(c.contractId)}EventDetail;`);
  lines.push('}', '');
  return lines.join('\n');
}

/** 由工作流状态机规范生成状态联合、事件联合、迁移表常量与确定性 nextStateFor 迁移函数。 */
export function generateWorkflowStateMachinesFile(machines: readonly WorkflowStateMachineSpec[]): string {
  const ordered = [...machines].sort((a, b) => (a.machineId < b.machineId ? -1 : a.machineId > b.machineId ? 1 : 0));
  const lines: string[] = [
    '/** 由平台工作流状态机规范模型自动生成（Schema-First），请勿手工编辑。',
    ' * 重新生成命令：node platform/model/backend/scripts/generate-contract-types.ts',
    ' */',
  ];
  for (const m of ordered) {
    const p = pascalCase(m.machineId);
    const events: string[] = [];
    for (const t of m.transitions) if (!events.includes(t.event)) events.push(t.event);
    lines.push(`/** ${m.title}：${m.businessMeaning} */`);
    lines.push(`export type ${p}State = ${m.states.map((s) => JSON.stringify(s)).join(' | ')};`);
    lines.push(`export type ${p}Event = ${events.map((e) => JSON.stringify(e)).join(' | ')};`);
    lines.push(`export interface ${p}Transition { readonly from: ${p}State; readonly event: ${p}Event; readonly to: ${p}State }`);
    lines.push(`export const ${camelCaseIdent(p)}Transitions: readonly ${p}Transition[] = ${JSON.stringify(m.transitions.map((t) => ({ from: t.from, event: t.event, to: t.to })))};`);
    lines.push(`export function nextStateFor${p}(from: ${p}State, event: ${p}Event): ${p}State {`);
    lines.push('  switch (from) {');
    for (const state of m.states) {
      const outgoing = m.transitions.filter((t) => t.from === state);
      if (outgoing.length === 0) continue;
      lines.push(`    case ${JSON.stringify(state)}:`);
      lines.push('      switch (event) {');
      for (const t of outgoing) lines.push(`        case ${JSON.stringify(t.event)}: return ${JSON.stringify(t.to)};`);
      lines.push('      }');
      lines.push('      break;');
    }
    lines.push('  }');
    lines.push(`  throw new Error('非法状态迁移: ' + from + ' --' + event + '-->');`);
    lines.push('}', '');
  }
  return lines.join('\n');
}
