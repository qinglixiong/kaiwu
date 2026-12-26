import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

export function createContractAjv() {
  const ajv = new Ajv2020({ allErrors: true, strict: true, validateFormats: true });
  addFormats(ajv);
  return ajv;
}
