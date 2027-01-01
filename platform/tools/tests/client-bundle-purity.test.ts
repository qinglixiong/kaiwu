/**
 * 浏览器包纯净度：界面代码一旦值引入 Node 专属模块，`/client.js` 会 500，整页交互全死。
 * 这类错不该靠人眼发现——打包一次，看实际纳入了哪些源码文件。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildAppClient } from '../build-app-client.ts';

/** Node 专属：读盘、进程、宿主与装配层。界面代码只许按类型引用，不许值引入。 */
const NODE_ONLY = /\/app\/(fs-track|registry|context|shell|render|layout-consumers|layout-carriage)\.ts$/;

describe('浏览器包纯净度', () => {
  it('统一应用的客户端包不含 Node 专属模块', async () => {
    const result = await buildAppClient();
    const leaked = result.inputs.filter((file) => NODE_ONLY.test(file));
    assert.deepEqual(leaked, [], `客户端包混入了 Node 专属模块：${leaked.join('、')}`);
  });
});
