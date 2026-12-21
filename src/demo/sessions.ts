import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, utimesSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { Sandbox } from './sandbox.ts';

/*
 * One private copy of the demo data per visitor, so anything a visitor clicks (picking jobs, sending
 * applications, removing cards) changes only their own copy. A copy is made from the seed on the
 * visitor's first request for data and removed after it sits unused; the oldest go first when
 * there are too many, which also bounds the disk a flood of visitors can use.
 */

export const SESSION_COOKIE = 'demo_session';
const ID = /^[A-Za-z0-9_-]{20,64}$/;

export class DemoSessions {
  constructor(
    readonly root: string,
    readonly seedDir: string,
    readonly opts: { maxSessions: number; idleMs: number } = { maxSessions: 200, idleMs: 6 * 3_600_000 },
  ) {
    mkdirSync(root, { recursive: true });
  }

  static newId(): string {
    return randomBytes(18).toString('base64url');
  }

  static valid(id: string | undefined): id is string {
    return Boolean(id && ID.test(id));
  }

  /** The visitor's sandbox, made from the seed the first time. */
  open(id: string): Sandbox {
    if (!DemoSessions.valid(id)) throw new Error('invalid demo session');
    const dir = path.join(this.root, id);
    if (!existsSync(dir)) {
      this.sweep();
      cpSync(this.seedDir, dir, { recursive: true });
      // Saved paths point into the seed: point them at this copy, so the copy stands alone.
      const db = new Database(path.join(dir, 'data', 'scout.db'));
      try {
        db.prepare('UPDATE applications SET dir = ? || substr(dir, ?) WHERE substr(dir, 1, ?) = ?').run(
          dir, this.seedDir.length + 1, this.seedDir.length, this.seedDir,
        );
      } finally {
        db.close();
      }
    } else {
      const now = new Date();
      utimesSync(dir, now, now);
    }
    return { id, configDir: path.join(dir, 'config'), dataDir: path.join(dir, 'data') };
  }

  /** Removes idle sandboxes, then the oldest ones beyond the limit (leaving room for one more). */
  sweep(now = Date.now()): string[] {
    const all = readdirSync(this.root)
      .filter((name) => DemoSessions.valid(name))
      .map((name) => ({ name, used: statSync(path.join(this.root, name)).mtimeMs }))
      .sort((a, b) => b.used - a.used);
    const gone = all.filter((s, i) => now - s.used > this.opts.idleMs || i >= this.opts.maxSessions - 1);
    for (const s of gone) rmSync(path.join(this.root, s.name), { recursive: true, force: true });
    return gone.map((s) => s.name);
  }
}
