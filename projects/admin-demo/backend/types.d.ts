import type { StoredUser } from '../contracts/types.d.ts';

export interface Store {
  users: StoredUser[];
  seq: number;
  kind: 'file';
  dataFile: string;
  init(seedUsers: StoredUser[]): Promise<void>;
  load(): Promise<{ users: StoredUser[]; seq: number }>;
  save(): Promise<void>;
}

export interface ApiContext {
  state: import('./service.ts').AppState;
  entryMode: 'single' | 'split';
  serviceName: string;
}
