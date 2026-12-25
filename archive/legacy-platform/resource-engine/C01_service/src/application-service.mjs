/**
 * C01 应用服务层 · 应用服务基类（纯编排，零 IO / 零外部依赖）
 *
 * 层卡锚：resource-engine/C01_service/README.md——「一个请求按顺序调哪些领域能力（用例）；
 * 不写业务规则；不 import 适配器/框架；不直接做 IO；副作用经端口；可用假端口（内存实现）单测」。
 *
 * 用法：依赖（端口）全部经构造器注入并冻结；子类只写 execute(input) 的编排步骤，
 * 规则判定一律调 D_domain，读写一律调 D08 端口。
 */
export class ApplicationService {
  constructor(deps = {}, name = 'ApplicationService') {
    if (deps === null || typeof deps !== 'object' || Array.isArray(deps)) {
      throw new TypeError(`${name} 的依赖必须是对象`);
    }
    this.serviceName = name;
    this.deps = Object.freeze({ ...deps });
  }

  async execute(_input) {
    throw new Error(`${this.serviceName}.execute 必须由具体用例实现`);
  }
}

/** 函数式用例写法（不需要类继承时用）：把依赖冻结后交给 handler。 */
export function defineService(name, deps, handler) {
  if (typeof handler !== 'function') throw new TypeError(`${name}.handler 必须是函数`);
  const frozenDeps = Object.freeze({ ...deps });
  return Object.freeze({
    name,
    deps: frozenDeps,
    execute: (input) => handler(input, frozenDeps),
  });
}
