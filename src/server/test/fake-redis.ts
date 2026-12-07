/**
 * An in-memory fake of the Redis subset in RedisPort, for tests. It follows
 * Devvit's limits: strings, hashes, sorted sets, bitfields (u1 set only) and
 * WATCH/MULTI/EXEC; no lists, no sets, no hMGet; zRange by score refuses a
 * count above 1000. Every call yields to the event loop first, so concurrent
 * requests interleave as they would against a real server.
 */
import type { RedisPort, RedisTx, ZMember, ZRangeOptions } from '../core/ports';

type Entry = { type: 'string'; v: Buffer } | { type: 'hash'; v: Map<string, string> } | { type: 'zset'; v: Map<string, number> };

const yieldTurn = (): Promise<void> => new Promise((r) => setImmediate(r));

export class FakeRedis implements RedisPort {
  private data = new Map<string, Entry>();
  private expiry = new Map<string, number>();
  private versions = new Map<string, number>();

  constructor(private clock: () => number = () => Date.now()) {}

  /** Live keys, for tests. */
  keys(): string[] {
    return [...this.data.keys()].filter((k) => this.live(k) !== undefined).sort();
  }

  /** Seconds left before a key expires, or undefined without expiry. For tests. */
  ttl(key: string): number | undefined {
    const at = this.expiry.get(key);
    return at === undefined ? undefined : Math.round((at - this.clock()) / 1000);
  }

  private live(key: string): Entry | undefined {
    const at = this.expiry.get(key);
    if (at !== undefined && at <= this.clock()) {
      this.data.delete(key);
      this.expiry.delete(key);
      this.bump(key);
    }
    return this.data.get(key);
  }

  private bump(key: string): void {
    this.versions.set(key, (this.versions.get(key) ?? 0) + 1);
  }

  private typed<T extends Entry['type']>(key: string, type: T, create: boolean): Extract<Entry, { type: T }> | undefined {
    const e = this.live(key);
    if (e === undefined) {
      if (!create) return undefined;
      const fresh = (type === 'string' ? { type, v: Buffer.alloc(0) } : { type, v: new Map() }) as Extract<Entry, { type: T }>;
      this.data.set(key, fresh);
      return fresh;
    }
    if (e.type !== type) throw new Error(`WRONGTYPE ${key} is a ${e.type}, not a ${type}`);
    return e as Extract<Entry, { type: T }>;
  }

  private removeIfEmpty(key: string): void {
    const e = this.data.get(key);
    if (e !== undefined && e.type !== 'string' && e.v.size === 0) {
      this.data.delete(key);
      this.expiry.delete(key);
    }
  }

  // --- synchronous cores (used directly by EXEC) ---

  private setSync(key: string, value: string): string {
    this.data.set(key, { type: 'string', v: Buffer.from(value, 'utf8') });
    this.expiry.delete(key);
    this.bump(key);
    return 'OK';
  }

  private hSetSync(key: string, fv: Record<string, string>): number {
    const h = this.typed(key, 'hash', true)!;
    let added = 0;
    for (const [f, v] of Object.entries(fv)) {
      if (!h.v.has(f)) added++;
      h.v.set(f, v);
    }
    this.bump(key);
    return added;
  }

  private zAddSync(key: string, members: ZMember[]): number {
    const z = this.typed(key, 'zset', true)!;
    let added = 0;
    for (const m of members) {
      if (!Number.isFinite(m.score)) throw new Error('zAdd score must be finite');
      if (!z.v.has(m.member)) added++;
      z.v.set(m.member, m.score);
    }
    this.bump(key);
    return added;
  }

  private expireSync(key: string, seconds: number): void {
    if (this.live(key) === undefined) return;
    this.expiry.set(key, this.clock() + seconds * 1000);
  }

  private sorted(key: string): ZMember[] {
    const z = this.typed(key, 'zset', false);
    if (z === undefined) return [];
    return [...z.v.entries()]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => a.score - b.score || (a.member < b.member ? -1 : a.member > b.member ? 1 : 0));
  }

  // --- RedisPort ---

  async get(key: string): Promise<string | undefined> {
    await yieldTurn();
    return this.typed(key, 'string', false)?.v.toString('utf8');
  }

  async getBuffer(key: string): Promise<Buffer | undefined> {
    await yieldTurn();
    const s = this.typed(key, 'string', false);
    return s === undefined ? undefined : Buffer.from(s.v);
  }

  async set(key: string, value: string): Promise<string> {
    await yieldTurn();
    return this.setSync(key, value);
  }

  async del(...keys: string[]): Promise<void> {
    await yieldTurn();
    for (const k of keys) {
      this.data.delete(k);
      this.expiry.delete(k);
      this.bump(k);
    }
  }

  async expire(key: string, seconds: number): Promise<void> {
    await yieldTurn();
    this.expireSync(key, seconds);
  }

  async incrBy(key: string, value: number): Promise<number> {
    await yieldTurn();
    const s = this.typed(key, 'string', false);
    const n = (s === undefined ? 0 : Number(s.v.toString('utf8'))) + value;
    if (!Number.isInteger(n)) throw new Error('ERR value is not an integer');
    const at = this.expiry.get(key);
    this.setSync(key, String(n));
    if (at !== undefined) this.expiry.set(key, at);
    return n;
  }

  async hGet(key: string, field: string): Promise<string | undefined> {
    await yieldTurn();
    return this.typed(key, 'hash', false)?.v.get(field);
  }

  async hSet(key: string, fieldValues: Record<string, string>): Promise<number> {
    await yieldTurn();
    return this.hSetSync(key, fieldValues);
  }

  async hSetNX(key: string, field: string, value: string): Promise<number> {
    await yieldTurn();
    const h = this.typed(key, 'hash', true)!;
    if (h.v.has(field)) return 0;
    h.v.set(field, value);
    this.bump(key);
    return 1;
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    await yieldTurn();
    return Object.fromEntries(this.typed(key, 'hash', false)?.v ?? []);
  }

  async hDel(key: string, fields: string[]): Promise<number> {
    await yieldTurn();
    const h = this.typed(key, 'hash', false);
    if (h === undefined) return 0;
    let n = 0;
    for (const f of fields) if (h.v.delete(f)) n++;
    this.bump(key);
    this.removeIfEmpty(key);
    return n;
  }

  async hKeys(key: string): Promise<string[]> {
    await yieldTurn();
    return [...(this.typed(key, 'hash', false)?.v.keys() ?? [])];
  }

  async hIncrBy(key: string, field: string, value: number): Promise<number> {
    await yieldTurn();
    const h = this.typed(key, 'hash', true)!;
    const n = Number(h.v.get(field) ?? 0) + value;
    h.v.set(field, String(n));
    this.bump(key);
    return n;
  }

  async zAdd(key: string, ...members: ZMember[]): Promise<number> {
    await yieldTurn();
    return this.zAddSync(key, members);
  }

  async zRem(key: string, members: string[]): Promise<number> {
    await yieldTurn();
    const z = this.typed(key, 'zset', false);
    if (z === undefined) return 0;
    let n = 0;
    for (const m of members) if (z.v.delete(m)) n++;
    this.bump(key);
    this.removeIfEmpty(key);
    return n;
  }

  async zScore(key: string, member: string): Promise<number | undefined> {
    await yieldTurn();
    return this.typed(key, 'zset', false)?.v.get(member);
  }

  async zRank(key: string, member: string): Promise<number | undefined> {
    await yieldTurn();
    const i = this.sorted(key).findIndex((m) => m.member === member);
    return i < 0 ? undefined : i;
  }

  async zCard(key: string): Promise<number> {
    await yieldTurn();
    return this.typed(key, 'zset', false)?.v.size ?? 0;
  }

  async zRange(key: string, start: number | string, stop: number | string, options?: ZRangeOptions): Promise<ZMember[]> {
    await yieldTurn();
    const by = options?.by ?? 'rank';
    const all = this.sorted(key);
    if (by === 'rank') {
      const list = options?.reverse === true ? all.reverse() : all;
      const n = list.length;
      const norm = (x: number): number => (x < 0 ? n + x : x);
      return list.slice(norm(Number(start)), norm(Number(stop)) + 1);
    }
    if (by === 'score') {
      if (options?.reverse === true) throw new Error('fake: reverse by score is not modelled');
      const count = options?.limit?.count ?? 1000;
      if (count > 1000) throw new Error('zRange by score: count is capped at 1000');
      const lo = Number(start);
      const hi = Number(stop);
      const offset = options?.limit?.offset ?? 0;
      return all.filter((m) => m.score >= lo && m.score <= hi).slice(offset, offset + count);
    }
    throw new Error('fake: zRange by lex is not modelled');
  }

  async bitfield(key: string, ...cmd: ['set', 'u1', number, number]): Promise<number[]> {
    await yieldTurn();
    const [op, enc, offset, value] = cmd;
    if (op !== 'set' || enc !== 'u1' || !Number.isInteger(offset) || offset < 0) throw new Error('fake: only bitfield set u1 is modelled');
    const s = this.typed(key, 'string', true)!;
    const byte = offset >> 3;
    if (s.v.length <= byte) {
      const grown = Buffer.alloc(byte + 1);
      s.v.copy(grown);
      s.v = grown;
    }
    const mask = 0x80 >> (offset & 7);
    const old = (s.v[byte]! & mask) !== 0 ? 1 : 0;
    s.v[byte] = value === 1 ? s.v[byte]! | mask : s.v[byte]! & ~mask;
    this.bump(key);
    return [old];
  }

  async watch(...keys: string[]): Promise<RedisTx> {
    await yieldTurn();
    const seen = new Map(keys.map((k) => [k, this.versions.get(k) ?? 0]));
    const queue: (() => unknown)[] = [];
    let queuing = false;
    let done = false;
    const enqueue = (fn: () => unknown): Promise<RedisTx> => {
      if (!queuing) throw new Error('fake: transaction writes need multi() first');
      queue.push(fn);
      return Promise.resolve(tx);
    };
    const tx: RedisTx = {
      multi: async () => {
        queuing = true;
      },
      exec: async () => {
        await yieldTurn();
        if (done) throw new Error('fake: transaction already finished');
        done = true;
        // Watched keys that changed (or expired) since WATCH abort the transaction.
        for (const k of seen.keys()) this.live(k);
        for (const [k, v] of seen) if ((this.versions.get(k) ?? 0) !== v) return null;
        return queue.map((fn) => fn());
      },
      discard: async () => {
        done = true;
      },
      unwatch: async () => {
        done = true;
        return tx;
      },
      hSet: (key, fv) => enqueue(() => this.hSetSync(key, fv)),
      zAdd: (key, ...m) => enqueue(() => this.zAddSync(key, m)),
      expire: (key, s) => enqueue(() => this.expireSync(key, s)),
    };
    return tx;
  }
}
