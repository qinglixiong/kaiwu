export function resolveTableDisplay(display, hasCard) {
    return display === 'cards' && hasCard ? 'cards' : 'table';
}
