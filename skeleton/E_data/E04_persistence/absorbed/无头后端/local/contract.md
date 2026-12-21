# local 数据适配器契约

状态：冻结
一句话：IndexedDB 数据实现（底层 Dexie），纯静态部署用，只在浏览器运行。

## 行为条款
- 实现 `DataSource` 端口；库名与 store 由组合根注入（`{ dbName, store }`）。
- 数据留在用户浏览器内，不上传。

## 限制
- 依赖 `dexie` 依赖包，须先安装；仅浏览器环境（无 Node）。

## 不支持
- 不支持服务端使用；不支持跨设备同步——需要共享数据请用 remote / kv / SQL 系适配器。

## 实现
- `foundation/backends/local/data.ts`。
