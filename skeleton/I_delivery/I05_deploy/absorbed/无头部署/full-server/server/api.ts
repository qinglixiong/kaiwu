/** full-server 运行壳：项目符号只经同目录生成物进入，不依赖其它部署目标。 */
export {
  createProjectApi,
  serverProjectName,
  type ApiDeps,
} from './server.generated.ts'
export { normalizeRequest, type NormalizedRequest } from './normalize.ts'
