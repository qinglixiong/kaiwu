export function resolveColumnSemantic(input) {
    if (input.semantic)
        return input.semantic;
    switch (input.format) {
        case 'number':
            return 'number';
        case 'code':
            return 'code';
        case 'date':
            return 'date';
        case 'dateTime':
            return 'datetime';
        case 'time':
            return 'time';
        default:
            return input.hasTone ? 'enum' : undefined;
    }
}
export function columnSemanticDefaults(input) {
    const semantic = resolveColumnSemantic(input);
    const numeric = semantic === 'number' || semantic === 'amount' || semantic === 'percent';
    const temporal = semantic === 'date' || semantic === 'time' || semantic === 'datetime';
    const codeLike = semantic === 'code';
    return {
        align: input.align ?? (numeric ? 'right' : undefined),
        muted: input.muted ?? (temporal || semantic === 'fk' ? true : undefined),
        mono: input.mono ?? (numeric || temporal || codeLike ? true : undefined),
    };
}
