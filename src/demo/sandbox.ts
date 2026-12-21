import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * In the hosted demo every visitor works on their own copy of the fictional data. The server runs
 * each request (and any agent it starts) inside this context, and resolvePaths() reads its folders
 * from here, so one visitor's clicks never change what another sees.
 */
export interface Sandbox {
  id: string;
  configDir: string;
  dataDir: string;
}

export const sandboxContext = new AsyncLocalStorage<Sandbox>();
