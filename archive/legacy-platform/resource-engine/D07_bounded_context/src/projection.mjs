/**
 * 关系投影（纯函数，零 IO、零框架）。
 *
 * 同一条关系在列表里可以按不同用途重切，不需要为每种展示建新实体：
 *   - inherit        沿父子链继承（父行带子级摘要 / 展开子级）
 *   - aggregate      子级聚合到父级（计数 / 求和 / 极值）
 *   - reverse-lookup 反向查找（给定父 id 找子记录）
 *   - context-filter 按上下文过滤（当前项目 / 当前范围）
 *   - compose        组合若干投影步骤（左侧先执行）
 * 投影只读原行，返回新数组/新 Map，不改输入。
 */
/** inherit：按 parentId 把扁平行整理成「父行 → 子行（可多级）」；孤儿/环按根处理，保证有界 */
export function projectHierarchy(rows) {
    const byParent = new Map();
    const ids = new Set(rows.map((row) => row.id));
    for (const row of rows) {
        const parent = row.parentId && ids.has(row.parentId) ? row.parentId : '__root__';
        const list = byParent.get(parent) ?? [];
        list.push(row);
        byParent.set(parent, list);
    }
    const roots = rows.filter((row) => !row.parentId || !ids.has(row.parentId));
    const out = [];
    const seen = new Set();
    const visit = (row, depth, trail) => {
        if (trail.has(row.id))
            return [];
        const nextTrail = new Set(trail);
        nextTrail.add(row.id);
        const children = [];
        for (const child of byParent.get(row.id) ?? []) {
            if (seen.has(child.id))
                continue;
            seen.add(child.id);
            children.push({ row: child, depth });
            children.push(...visit(child, depth + 1, nextTrail));
        }
        return children;
    };
    for (const root of roots) {
        if (seen.has(root.id))
            continue;
        seen.add(root.id);
        out.push({ row: root, children: visit(root, 1, new Set()) });
    }
    // 环保护：剩下的行作为根输出
    for (const row of rows) {
        if (seen.has(row.id))
            continue;
        seen.add(row.id);
        out.push({ row, children: visit(row, 1, new Set()) });
    }
    return out;
}
/** aggregate：把子级数值聚到父级——返回 parentKey → 聚合结果 */
export function aggregateByParent(children, parentKeyOf, valueOf, reduce) {
    const groups = new Map();
    for (const child of children) {
        const key = parentKeyOf(child);
        const list = groups.get(key) ?? [];
        list.push(valueOf(child));
        groups.set(key, list);
    }
    const out = new Map();
    for (const [key, values] of groups)
        out.set(key, reduce(values));
    return out;
}
/** reverse-lookup：从子级集合按外键查找属于某个父的记录（保持原顺序） */
export function reverseLookup(children, parentKeyOf, parentId) {
    return children.filter((child) => parentKeyOf(child) === parentId);
}
/** context-filter：按上下文键值过滤（缺省的上下文键不约束该行） */
export function contextFilter(rows, context, valueOf) {
    const keys = Object.keys(context).filter((key) => context[key] !== undefined && context[key] !== null);
    if (keys.length === 0)
        return [...rows];
    return rows.filter((row) => keys.every((key) => {
        const expected = context[key];
        const actual = valueOf(row, key);
        if (Array.isArray(expected))
            return expected.includes(actual);
        return actual === expected;
    }));
}
/** compose：把若干「行集 → 行集」步骤顺序组合成一步 */
export function composeProjection(...steps) {
    return (rows) => steps.reduce((acc, step) => step(acc), rows).slice();
}
