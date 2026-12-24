export const GAME = 'signal-drift';
export const TOP_LIMIT = 10;
export const MAX_SCORE = 1_000_000;
export const MAX_WAVE = 100;

export function sanitizeName(value) {
  if (typeof value !== 'string' || value.length > 128) return null;
  const name = value.normalize('NFKC')
    .replace(/[^\p{L}\p{N}\p{M} ._'-]/gu, '')
    .trim().replace(/ +/g, ' ');
  const size = [...name].length;
  return size >= 2 && size <= 16 && /[\p{L}\p{N}]/u.test(name) ? name : null;
}

export function validateScore(value) {
  if (!value || value.game_slug !== GAME) return null;
  const { score, wave } = value;
  const player_name = sanitizeName(value.player_name);
  if (!player_name || !Number.isInteger(score) || score < 0 || score > MAX_SCORE ||
      !Number.isInteger(wave) || wave < 1 || wave > MAX_WAVE) return null;
  return { game_slug: GAME, player_name, score, wave };
}

export function topScores(rows) {
  return [...rows].sort((a, b) => b.score - a.score || a.created_at - b.created_at ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, TOP_LIMIT);
}
