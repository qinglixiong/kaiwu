import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeSkinContract } from '../../tests/skin-contract.ts';

describeSkinContract(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
