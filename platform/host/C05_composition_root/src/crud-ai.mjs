/**
 * C05 装配根 · 业务装配套 AI 工具桥（S27）。
 * 契约生成 OpenAI function-calling 工具定义 → 复用 G06 工具注册表；执行走受控 dispatchAs，
 * 权限/数据范围/字段权限/租户边界仍由 C01/C05 原口径强制，不因 AI 调用放宽。
 */
import { createToolRegistry } from '#g06';
import { aiToolsFromContract } from '#b07';

export { aiToolsFromContract };

/**
 * 把资源动作注册进 G06 ToolRegistry。
 * @param {{ app: object, contracts: Array<object>, resolveActor: () => (object|null|Promise<object|null>), resolveTenant?: (ctx: {actor: object, contract: object}) => (string|undefined|Promise<string|undefined>), namePrefix?: string, approvalForWrites?: boolean }} options
 */
export function createCrudToolkit({ app, contracts, resolveActor, resolveTenant, namePrefix = '', approvalForWrites = true } = {}) {
  if (!app || typeof app.dispatchAs !== 'function') throw new TypeError('需要 C05 createCrudApplication 产物（含 dispatchAs）');
  if (!Array.isArray(contracts) || contracts.length === 0) throw new TypeError('需要 contracts 数组');
  if (typeof resolveActor !== 'function') throw new TypeError('需要 resolveActor() 工具执行上下文中的操作者');
  const registry = createToolRegistry();
  for (const contract of contracts) {
    for (const def of aiToolsFromContract(contract, { namePrefix, approvalForWrites })) {
      registry.register(def.name, {
        description: def.description,
        parameters: def.parameters,
        requiresApproval: def.requiresApproval,
        handler: async ({ payload }) => {
          const actor = await resolveActor();
          if (!actor || actor.id === undefined || actor.id === null || actor.id === '') {
            return { status: 401, body: { error: '未登录或会话已失效', code: 'UNAUTHORIZED' } };
          }
          const tenant = typeof resolveTenant === 'function' ? await resolveTenant({ actor, contract }) : undefined;
          return app.dispatchAs({ resource: contract.name, action: def.verb, actor, payload: payload ?? {}, tenant });
        },
      });
    }
  }
  return Object.freeze({
    registry,
    definitions: () => registry.definitions(),
    names: () => registry.names(),
    execute: (name, args) => registry.execute(name, args),
  });
}
