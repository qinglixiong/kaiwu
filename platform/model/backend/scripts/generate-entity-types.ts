/**
 * 数据实体行类型代码生成入口（Schema-First）：
 * 从 DataEntitySpec → entityRowJsonSchema → generateEntityRowTypesFile 生成 TS 类型文件，代码消费方只 import 生成类型。
 * 用法：node platform/model/backend/scripts/generate-entity-types.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_ENTITY_SPECS } from '../spec.ts';
import { generateEntityRowTypesFile } from '../../engine/codegen.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GENERATED_ENTITY_TYPES_PATH = path.resolve(HERE, '../generated/entity-rows.generated.ts');

export function generateEntityTypesToDisk(): string {
  const content = generateEntityRowTypesFile(DATA_ENTITY_SPECS);
  fs.mkdirSync(path.dirname(GENERATED_ENTITY_TYPES_PATH), { recursive: true });
  fs.writeFileSync(GENERATED_ENTITY_TYPES_PATH, content);
  return GENERATED_ENTITY_TYPES_PATH;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = generateEntityTypesToDisk();
  process.stdout.write(`已生成实体行类型文件：${out}\n`);
}
