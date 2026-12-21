const ID_RE = /^[a-z][a-z0-9_-]*:[^\s#]+$/;
const RELATION_RE = /^[a-z][a-z0-9_]*$/;
const USERSET_RE = /^([a-z][a-z0-9_-]*:[^\s#]+)#([a-z][a-z0-9_]*)$/;
export function isValidTuple(tuple) {
    const user = tuple.user;
    const plainUser = USERSET_RE.test(user) || ID_RE.test(user);
    return plainUser && RELATION_RE.test(tuple.relation) && ID_RE.test(tuple.object);
}
/** 建立索引：O(n)，之后 check / listObjects 都是查表 + 受限递归 */
export function buildIndex(tuples) {
    const index = new Map();
    for (const tuple of tuples) {
        if (!isValidTuple(tuple))
            continue;
        const key = `${tuple.object}#${tuple.relation}`;
        const bucket = index.get(key);
        if (bucket)
            bucket.push(tuple.user);
        else
            index.set(key, [tuple.user]);
    }
    return { index };
}
function toIndex(tuples) {
    return Array.isArray(tuples) ? buildIndex(tuples) : tuples;
}
function check(built, subject, relation, object, depth, seen) {
    const key = `${object}#${relation}`;
    if (seen.has(key))
        return false;
    seen.add(key);
    for (const entry of built.index.get(key) ?? []) {
        if (entry === subject)
            return true;
        const userset = USERSET_RE.exec(entry);
        if (userset && depth > 0) {
            if (check(built, subject, userset[2], userset[1], depth - 1, seen))
                return true;
        }
    }
    return false;
}
/** `subject` 是否与 `object` 有 `relation`（支持 userset 展开，默认最多 2 层） */
export function hasRelation(tuples, subject, relation, object, options = {}) {
    return check(toIndex(tuples), subject, relation, object, options.depth ?? 2, new Set());
}
/** 反查：某主体在 `relation` 下能看到哪些 `type` 的对象（返回对象 id，按 id 排序） */
export function listObjects(tuples, subject, relation, type, options = {}) {
    const built = toIndex(tuples);
    const depth = options.depth ?? 2;
    const out = new Set();
    for (const key of built.index.keys()) {
        const [object, rel] = key.split('#');
        if (rel !== relation)
            continue;
        if (!object.startsWith(`${type}:`))
            continue;
        if (!check(built, subject, relation, object, depth, new Set()))
            continue;
        out.add(object.slice(type.length + 1));
    }
    return [...out].sort();
}
/** 关系结果 → 数据范围主体（两个内核模块的接缝：各自不认识对方的数据来源） */
export function subjectWithMemberships(subject, memberships) {
    return { actorId: subject.id, global: subject.global, memberships };
}
/** 从数据范围声明推出关系名与对象类型（`{kind:'member', dimension:'project'}` → `member` / `project`） */
export function relationOfScope(scope) {
    if (!scope || scope.kind !== 'member')
        return null;
    return { relation: 'member', type: scope.dimension ?? 'project' };
}
