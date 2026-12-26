import { createRequire } from 'node:module';
import type { AnySchema, ValidateFunction } from 'ajv';

const require = createRequire(import.meta.url);
const Ajv2020 = require('ajv/dist/2020.js').default;
const addFormats = require('ajv-formats').default;

/** Minimal typed surface shared by runtime validators and contract tests. */
export interface ContractAjv {
  addSchema(schema: AnySchema): this;
  getSchema(schemaKeyRef: string): ValidateFunction | undefined;
  validateSchema(schema: AnySchema): boolean | undefined;
}

/** The single strict Draft 2020-12 Ajv configuration for platform contract tooling. */
export function createContractAjv(): ContractAjv {
  const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true, validateFormats: true }) as ContractAjv;
  addFormats(ajv);
  return ajv;
}
