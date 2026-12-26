import { createRequire } from 'node:module';
import type Ajv from 'ajv';

const require = createRequire(import.meta.url);
const Ajv2020 = require('ajv/dist/2020.js').default;
const addFormats = require('ajv-formats').default;

/** The single strict Draft 2020-12 Ajv configuration for platform contract tooling. */
export function createContractAjv(): Ajv {
  const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true, validateFormats: true }) as Ajv;
  addFormats(ajv);
  return ajv;
}
