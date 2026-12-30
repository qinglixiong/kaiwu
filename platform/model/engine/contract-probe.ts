/**
 * 接口行为契约探针（Behavioral Contract Probe）：向真实运行的 HTTP 服务发起请求，
 * 用 `ApiOperationSpec` 的状态码集合、成功响应 JSON Schema 与错误响应 JSON Schema 验证真实返回体。
 * 只使用平台无关的全局 fetch 与纯 JSON Schema 校验器，不依赖 node:fs，既可在测试中驱动本地服务也可用于部署后探针。
 */
import { validateValueAgainstSchema, type JsonSchema } from '../shared/index.ts';
import type { ApiOperationSpec } from '../backend/types.ts';

export interface OperationProbeOptions {
  /** 原始请求体字符串（表单编码或 JSON 字符串，由调用方按 requestContentType 编码）。 */
  readonly body?: string;
  /** 默认取 statusCodes 中第一个 2xx；验证错误分支时显式传入（如 400）。 */
  readonly expectedStatus?: number;
  /** 默认 2xx 用 responseSchema、非 2xx 优先用 errorResponseSchema，可显式覆盖。 */
  readonly expectedSchema?: JsonSchema;
}

export interface OperationProbeResult {
  readonly operationId: string;
  readonly method: string;
  readonly url: string;
  readonly ok: boolean;
  readonly actualStatus: number;
  readonly expectedStatus: number;
  readonly schemaErrors: readonly string[];
  readonly bodyPreview: string;
}

/** 对单个接口规范执行一次真实 HTTP 探针并返回可机读的契约验证结果。 */
export async function probeApiOperation(
  baseUrl: string,
  operation: ApiOperationSpec,
  options: OperationProbeOptions = {},
): Promise<OperationProbeResult> {
  const expectedStatus = options.expectedStatus ?? operation.statusCodes.find((s) => s >= 200 && s < 300) ?? operation.statusCodes[0] ?? 200;
  const expectedSchema = options.expectedSchema ?? (
    expectedStatus >= 200 && expectedStatus < 300
      ? operation.responseSchema
      : operation.errorResponseSchema ?? operation.responseSchema
  );
  const url = `${baseUrl.replace(/\/+$/, '')}${operation.path}`;
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['content-type'] = operation.requestContentType ?? 'application/json';
  }
  const response = await fetch(url, { method: operation.method, ...(options.body !== undefined ? { headers, body: options.body } : {}) });
  const text = await response.text();
  let parsed: unknown = text;
  try {
    parsed = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  const schemaErrors = validateValueAgainstSchema(parsed, expectedSchema);
  const statusOk = response.status === expectedStatus;
  return {
    operationId: operation.operationId,
    method: operation.method,
    url,
    ok: statusOk && schemaErrors.length === 0,
    actualStatus: response.status,
    expectedStatus,
    schemaErrors,
    bodyPreview: text.slice(0, 240),
  };
}
