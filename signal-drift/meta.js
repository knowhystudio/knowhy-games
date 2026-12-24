export const META_KEY = 'knowhy.signal-drift.upgrades.v1';
export const MAX_LEVEL = 4;
export const UPGRADES = Object.freeze({
  firepower: { baseCost: 4, amount: 1 },
  speed: { baseCost: 4, amount: 25 },
  shield: { baseCost: 5, amount: 12 },
  multiplier: { baseCost: 6, amount: 15 },
});
const MAX_CREDITS = 99999;

function whole(value, maximum) {
  return Number.isInteger(value) ? Math.min(maximum, Math.max(0, value)) : 0;
}

export function normalizeProgress(value) {
  return {
    credits: whole(value?.credits, MAX_CREDITS),
    levels: Object.fromEntries(Object.keys(UPGRADES).map(key => [key, whole(value?.levels?.[key], MAX_LEVEL)])),
  };
}

export function readProgress(storage) {
  try {
    return normalizeProgress(JSON.parse(storage.getItem(META_KEY)));
  } catch {
    return normalizeProgress();
  }
}

export function saveProgress(storage, progress) {
  try {
    storage.setItem(META_KEY, JSON.stringify(normalizeProgress(progress)));
    return true;
  } catch {
    return false;
  }
}

export function upgradeCost(key, level) {
  if (!Object.hasOwn(UPGRADES, key) || level >= MAX_LEVEL) return null;
  return UPGRADES[key].baseCost + 3 * level;
}

export function buyUpgrade(progress, key) {
  const cost = upgradeCost(key, progress.levels[key]);
  if (cost === null || progress.credits < cost) return progress;
  return {
    credits: progress.credits - cost,
    levels: { ...progress.levels, [key]: progress.levels[key] + 1 },
  };
}

export function runCredits(score, wave) {
  return score > 0 ? Math.floor(score / 100) + wave : 0;
}

export function runStats(progress) {
  const { firepower, speed, shield, multiplier } = progress.levels;
  return {
    damage: 1 + firepower * UPGRADES.firepower.amount,
    speed: 260 + speed * UPGRADES.speed.amount,
    shield: 36 + shield * UPGRADES.shield.amount,
    multiplier: 1 + multiplier * UPGRADES.multiplier.amount / 100,
  };
}
