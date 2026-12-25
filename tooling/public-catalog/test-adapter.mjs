// 测试专用 fixture-only adapter：只用于受控测试与静态预览，不是生产信任来源。
// 生产构建入口不得默认调用本模块；必须通过 --preview-test-adapter 显式注入。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TEST_FIXTURES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'test-fixtures');

function readJsonDir(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

export function loadTestTrustInputs({ fixturesDir = TEST_FIXTURES_DIR } = {}) {
  return {
    registrations: readJsonDir(path.join(fixturesDir, 'registrations')),
    verifications: readJsonDir(path.join(fixturesDir, 'verifications')),
  };
}
