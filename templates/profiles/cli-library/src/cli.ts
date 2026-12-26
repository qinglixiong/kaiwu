import { formatTitle } from './index.ts';

const arg = process.argv[2] ?? '';
console.log(formatTitle(arg));
