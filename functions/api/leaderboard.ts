import { GAME, TOP_LIMIT, validateScore } from '../../signal-drift/score-rules.js';

interface Statement {
  bind(...values: (number | string)[]): Statement;
  all(): Promise<Result>;
}
interface Result {
  results: Record<string, unknown>[];
  meta: { changes: number };
}
interface Env {
  LEADERBOARD_DB?: {
    prepare(sql: string): Statement;
    batch(statements: Statement[]): Promise<Result[]>;
  };
  LEADERBOARD_RATE_SECRET?: string;
}

const LIMIT = 5;
const WINDOW = 60_000;
const MAX_BODY = 1024;
const TOP_SQL = `SELECT id, game_slug, player_name, score, wave, created_at
  FROM leaderboard_scores WHERE game_slug = ?
  ORDER BY score DESC, created_at ASC, id ASC LIMIT ?`;

function reply(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    let body = '';
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode());
      size += value.byteLength;
      if (size > MAX_BODY) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
  } catch {
    await reader.cancel().catch(() => {});
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function clientKey(ip: string, secret?: string) {
  const encoder = new TextEncoder();
  // Store no raw addresses. A configured secret protects against reverse lookups.
  const input = encoder.encode(ip);
  const digest = secret
    ? await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), input)
    : await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function onRequest({ request, env }: { request: Request; env: Env }) {
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'POST') {
    return reply({ error: 'method_not_allowed' }, 405, { Allow: 'GET, POST' });
  }

  const db = env.LEADERBOARD_DB;
  try {
    if (request.method === 'GET') {
      if ((url.searchParams.get('game') ?? GAME) !== GAME) return reply({ error: 'invalid_game' }, 400);
      if (!db) return reply({ mode: 'local', rows: [] });
      const { results } = await db.prepare(TOP_SQL).bind(GAME, TOP_LIMIT).all();
      return reply({ mode: 'global', rows: results });
    }

    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return reply({ error: 'invalid_origin' }, 403);
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return reply({ error: 'expected_json' }, 415);
    }
    const entry = validateScore(await readBody(request));
    if (!entry) return reply({ error: 'invalid_score' }, 400);
    if (!db) return reply({ mode: 'local', rows: [] });

    // Cloudflare sets this header. A shared bucket caps writes when it is unavailable.
    const key = await clientKey(request.headers.get('CF-Connecting-IP') || 'unknown', env.LEADERBOARD_RATE_SECRET);
    const id = crypto.randomUUID();
    const now = Date.now();
    const windowStart = Math.floor(now / WINDOW) * WINDOW;
    const [,, inserted, rank, top] = await db.batch([
      db.prepare('DELETE FROM leaderboard_limits WHERE window_start < ?').bind(windowStart - WINDOW),
      db.prepare(`INSERT INTO leaderboard_limits (client_key, window_start, count, request_id)
        VALUES (?, ?, 1, ?)
        ON CONFLICT (client_key) DO UPDATE SET
          count = CASE WHEN window_start < excluded.window_start THEN 1 ELSE count + 1 END,
          window_start = excluded.window_start,
          request_id = excluded.request_id
        WHERE window_start < excluded.window_start OR (window_start = excluded.window_start AND count < ?)`)
        .bind(key, windowStart, id, LIMIT),
      db.prepare(`INSERT INTO leaderboard_scores (id, game_slug, player_name, score, wave, created_at)
        SELECT ?, ?, ?, ?, ?, ? FROM leaderboard_limits WHERE client_key = ? AND request_id = ?`)
        .bind(id, GAME, entry.player_name, entry.score, entry.wave, now, key, id),
      db.prepare(`SELECT 1 + count(*) AS rank FROM leaderboard_scores WHERE game_slug = ?
        AND (score > ? OR (score = ? AND (created_at, id) < (?, ?)))
        AND EXISTS (SELECT 1 FROM leaderboard_scores WHERE id = ?)`)
        .bind(GAME, entry.score, entry.score, now, id, id),
      db.prepare(TOP_SQL).bind(GAME, TOP_LIMIT),
    ]);
    if (!inserted.meta.changes) {
      return reply({ error: 'rate_limited' }, 429, { 'Retry-After': String(Math.ceil((windowStart + WINDOW - now) / 1000)) });
    }
    return reply({ mode: 'global', rank: rank.results[0].rank, rows: top.results }, 201);
  } catch {
    return reply({ mode: 'local', error: 'board_unavailable', rows: [] }, 503);
  }
}
