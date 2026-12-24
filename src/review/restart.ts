import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, openSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/*
 * `npm run review -- restart`: stops every process of this app that's still running (review pages
 * Scout started in the background, Scout or Archiver runs, an `npm run review` in another terminal),
 * then starts a fresh review page in the background and returns, so new code and .env are loaded.
 */

export interface AppProcess {
  pid: number;
  command: string;
}

/** PIDs listening on this TCP port, via lsof (macOS, Linux). Empty if none, or without lsof. */
export function listeners(port: number): number[] {
  try {
    const out = execFileSync('lsof', [`-tiTCP:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return [...new Set(out.split('\n').map(Number).filter((pid) => pid > 0))];
  } catch {
    return []; // lsof exits 1 when nothing listens
  }
}

/** A process's working folder, or '' if it's gone or can't be read. */
function cwdOf(pid: number): string {
  try {
    const out = execFileSync('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split('\n').find((l) => l.startsWith('n'))?.slice(1) ?? '';
  } catch {
    return '';
  }
}

// A script given relative to the working folder: `src/review/server.ts`, `./src/cli.ts`.
const RELATIVE_SCRIPT = /(^|\s)(\.\/)?src\/\S+\.ts(\s|$)/;

/**
 * Whether a command line is a node process running one of this app's scripts (src/*.ts). Scout's
 * background launches give the absolute path; `npm run review` and manual launches give `src/...`
 * relative to their working folder, so those count only when `cwd` is this project.
 */
export function isAppProcess(command: string, cwd: string, root: string): boolean {
  const [exe = ''] = command.split(/\s+/);
  if (path.basename(exe) !== 'node') return false;
  if (command.includes(path.join(root, 'src') + path.sep)) return true;
  return RELATIVE_SCRIPT.test(command) && cwd === root;
}

/** Every running process of this app in `root`, except this one and the npm/tsx processes that started it. */
export function appProcesses(root: string): AppProcess[] {
  let table: string;
  try {
    table = execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  } catch {
    return []; // no ps (Windows)
  }
  const rows = table.split('\n').flatMap((line) => {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
    return m ? [{ pid: Number(m[1]), ppid: Number(m[2]), command: m[3] ?? '' }] : [];
  });
  const parent = new Map(rows.map((r) => [r.pid, r.ppid]));
  const self = new Set<number>();
  for (let pid: number | undefined = process.pid; pid && !self.has(pid); pid = parent.get(pid)) self.add(pid);

  const realRoot = path.resolve(root);
  const srcDir = path.join(realRoot, 'src') + path.sep;
  return rows
    .filter((r) => !self.has(r.pid))
    // Looking up the working folder costs an lsof call, so only for relative `src/...` command lines.
    .filter((r) => isAppProcess(r.command, !r.command.includes(srcDir) && RELATIVE_SCRIPT.test(r.command) ? cwdOf(r.pid) : '', realRoot))
    .map(({ pid, command }) => ({ pid, command }));
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Stops every process of this app (SIGTERM, then SIGKILL after 5 s) and waits until they're gone. */
export async function stopAll(root: string, log: (msg: string) => void = console.log): Promise<AppProcess[]> {
  const procs = appProcesses(root);
  if (!procs.length) {
    log('Nothing of this app was running.');
    return procs;
  }
  for (const p of procs) {
    log(`Stopping PID ${p.pid}: ${p.command}`);
    try {
      process.kill(p.pid, 'SIGTERM');
    } catch {
      // already gone
    }
  }
  const deadline = Date.now() + 5000;
  while (procs.some((p) => alive(p.pid))) {
    if (Date.now() > deadline) {
      for (const p of procs.filter((p) => alive(p.pid))) process.kill(p.pid, 'SIGKILL');
      await sleep(200);
      break;
    }
    await sleep(100);
  }
  return procs;
}

/** Starts the review page detached (it outlives this process), logging to `logFile`; resolves with its PID once it answers. */
export async function startInBackground(root: string, port: number, logFile: string): Promise<number> {
  mkdirSync(path.dirname(logFile), { recursive: true });
  const out = openSync(logFile, 'a');
  const child = spawn(process.execPath, ['--import', 'tsx', path.join(root, 'src', 'review', 'server.ts')], {
    cwd: root,
    detached: true,
    stdio: ['ignore', out, out],
    env: process.env,
  });
  let exited: number | null = null;
  child.on('exit', (code) => (exited = code ?? 1));
  child.unref();

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (exited !== null) throw new Error(`The review page stopped right after starting (exit ${exited}). See ${logFile}`);
    // Any answer means it's listening (with phone access on, / may answer 403 without the key).
    const up = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false);
    if (up) return child.pid!;
    await sleep(250);
  }
  throw new Error(`The review page didn't answer within 30 s. See ${logFile}`);
}
