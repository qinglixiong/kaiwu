/**
 * React 框架下的外壳绑定表。
 *
 * 现在是空的：所有外壳都走同一条路——`shells/forms/<id>/form.json` 声明 + `layouts/*.json` 算法，
 * 由 `createPartitionLayoutBinding` 现场装配。以前 `console` / `topnav` 在这里各自登记一份
 * 手写绑定，同一件事有两套做法：加一套外壳要么写代码要么写声明，槽位反而不知道该听谁的。
 *
 * 这张表仍保留：它是「框架层额外登记一套绑定」的位。真正的多套实现要落位时在这里加一行，
 * 而不是在客户端或渲染器里按 layoutId 打补丁。
 */
import type { ShellLayoutBinding } from '../../types.ts';

export const REACT_SHELL_BINDINGS: Readonly<Record<string, ShellLayoutBinding>> = Object.freeze({});
