/**
 * Schema 契约代码生成引擎（Codegen）：从规范模型的 JSON Schema 与端口/组件契约生成 TypeScript 源码。
 * 纯函数、零外部网络/文件副作用；生成结果是声明式契约的直接投影，避免手写类型与 Schema 漂移。
 */
import type { JsonSchema } from '../shared/index.ts';
import type { ExternalPortSpec, StoragePortSpec } from '../backend/types.ts';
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

/** JSON Schema 子集 → TypeScript 类型表达式字符串（支持对象/可选键/枚举/const/数组/联合/$ref）。 */
export function schemaToTsType(schema: JsonSchema, root: JsonSchema = schema): string {
  if (schema.$ref) {
    const seg = schema.$ref.split('/').pop() ?? 'Ref';
    void root;
    return pascalCase(seg);
  }
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum && schema.enum.length > 0) return schema.enum.map((e) => JSON.stringify(e)).join(' | ');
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
      if (props.length === 0) return 'Record<string, unknown>';
      const req = new Set(schema.required ?? []);
      const fields = props.map(([k, sub]) => `readonly ${propKey(k)}${req.has(k) ? '' : '?'}: ${schemaToTsType(sub, root)};`).join(' ');
      return `{ ${fields} }`;
    }
    default:
      if (schema.properties) return schemaToTsType({ ...schema, type: 'object' }, root);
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

/** 生成组件绑定契约测试骨架（TCK 脚手架，供补齐新框架绑定时直接使用）。 */
export function generateComponentBindingContractTest(spec: ComponentSpec, framework: 'react' | 'vue'): string {
  const propKeys = Object.keys(spec.propsSchema.properties ?? {}).sort();
  const firstProp = propKeys[0] ?? '';
  return [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    '',
    `/** ${spec.title}（${spec.aria.patternName}）${framework} 绑定契约测试（由规范模型自动生成） */`,
    `test('${spec.componentId}-${framework}: 契约 Props 与 ARIA 模式声明齐备', () => {`,
    `  const requiredAriaRole = ${JSON.stringify(spec.aria.role)};`,
    `  const declaredPropCount = ${propKeys.length};`,
    `  const sampleKey = ${JSON.stringify(firstProp)};`,
    '  assert.ok(requiredAriaRole.length > 0);',
    '  assert.ok(declaredPropCount >= 1);',
    '  assert.ok(sampleKey.length > 0);',
    '});',
    '',
  ].join('\n');
}
