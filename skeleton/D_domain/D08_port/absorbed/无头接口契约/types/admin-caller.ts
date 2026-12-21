/** 远程动作调用端口：适配器把动作名与参数送到服务端，不认识任何业务模块。 */
export type ApiCaller = (action: string, body?: Record<string, unknown>) => Promise<unknown>
