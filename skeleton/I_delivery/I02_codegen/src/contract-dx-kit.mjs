/** I02 代码生成 · 契约 DX 一键流水线（S31）：表格/字段草案 → 归一化 → lint → 派生包/影响面。 */
import {
  contractDraftFromTable, renderContractSource, defineResourceContract, lintContract, analyzeContractImpact,
  deriveContractBundle, defineContractVersion, diffContractVersions,
} from '#b07';

export function contractDxPlan({ table = null, fields = null, contract = null, options = {}, tests = undefined, change = null, version = null } = {}) {
  const draft = contract ?? contractDraftFromTable(table ?? fields, options);
  const normalized = draft?.schema ? draft : defineResourceContract(draft);
  const lint = lintContract(draft, { contracts: [draft], ...(tests !== undefined ? { tests } : {}) });
  const bundle = deriveContractBundle(normalized, options);
  const impact = change ? analyzeContractImpact(normalized, change) : null;
  const versionMeta = version ? defineContractVersion({ contract: normalized, ...version }, { today: options.today ?? '2026-12-21' }) : null;
  return Object.freeze({
    draft, contract: normalized, lint, source: renderContractSource(draft), bundle, impact, version: versionMeta,
    diff: options.previous ? diffContractVersions(options.previous, normalized) : null,
  });
}
