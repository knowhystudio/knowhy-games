import { createRun, draw, tick, WAVES } from './flight.js';
import { buyUpgrade, MAX_LEVEL, normalizeProgress, readProgress, runCredits, runStats, saveProgress, UPGRADES, upgradeCost } from './meta.js';
import { GAME, topScores, validateScore } from './score-rules.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
let language = params.get('lang');
let storage;
try {
  storage = window.localStorage;
  language ??= storage.getItem('knowhy.games.language');
} catch { /* The game remains playable without browser storage. */ }
const zh = language === 'zh-CN';
const chinese = {
  allGames: '全部游戏', mission: '守住航道，拦截六波失控无人机。', hull: '机体', shield: '护盾', energy: '能量',
  score: '得分', combo: '连击', wave: '波次', mute: '静音', unmute: '取消静音', pause: '暂停',
  launchLabel: '飞行甲板', ready: '准备出发', start: '开始挑战', publish: '提交成绩',
  hint: '← → 移动 · 空格发射 · Esc 暂停', upgrades: '局外永久强化', board: '排行榜',
  controls: '操作说明', controlsBody: '按 A/D 或方向键移动，按住空格发射，松开恢复能量。触屏按住并拖动即可移动和发射。暂停后可以提前结束并结算点数。',
  faq: '点数与排行榜', faqBody: '有得分的回合，每 100 分获得 1 点，再加上抵达波数。强化只能在回合间购买。强化和本地最佳保存在当前浏览器，主动提交后才会公开昵称、得分和波次。',
  privacy: '隐私说明', lab: 'AI 工具与教程', home: '返回 KNOWHY 主站', close: '关闭', credits: '点数',
  reset: '重置强化', resetQuestion: '清除当前浏览器的点数和强化等级？', cancel: '取消', confirmReset: '清除进度',
  local: '本地最佳', global: '全球前十', pilot: '飞行员', empty: '暂无成绩。',
  nickname: '昵称（2–16 字）', submit: '提交', paused: '挑战已暂停', resume: '继续', bank: '结束并结算点数',
};
if (zh) {
  document.documentElement.lang = 'zh-CN';
  for (const node of document.querySelectorAll('[data-copy]')) node.textContent = chinese[node.dataset.copy];
}

const say = (english, chineseCopy) => zh ? chineseCopy : english;
const canvas = $('field');
const ctx = canvas.getContext('2d');
const pausePanel = $('pause-panel');
const upgradePanel = $('upgrade-panel');
const boardPanel = $('board-panel');
const keys = new Set();
let pointerId = null;
let pointerX = null;
let progress = readProgress(storage);
let run = null;
let state = 'ready';
let previousTime = 0;
let frame = 0;
let muted = false;
let audio;
let result;
let boardMode = 'local';
let boardLoad = 0;
let submitting = false;
const BOARD_KEY = 'knowhy.signal-drift.scores.v1';
const endpoint = new URL('../api/leaderboard', import.meta.url);
let localRows = [];

try {
  const parsed = JSON.parse(storage.getItem(BOARD_KEY));
  if (Array.isArray(parsed)) {
    localRows = topScores(parsed.filter(entry => validateScore(entry) && typeof entry.id === 'string' &&
      Number.isSafeInteger(entry.created_at)));
  }
} catch { /* Keep an in-memory leaderboard if storage is unavailable. */ }

function tone(freq) {
  if (muted || audio?.state !== 'running') return;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.value = freq;
  gain.gain.setValueAtTime(0.045, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.1);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.1);
}

function enableAudio() {
  if (muted || !window.AudioContext) return;
  audio ??= new AudioContext();
  audio.resume().catch(() => {});
}

function updateHud() {
  const stats = run?.stats || runStats(progress);
  $('hull').value = run?.hull ?? 100;
  $('shield').max = stats.shield;
  $('shield').value = run?.shield ?? stats.shield;
  $('energy').value = run?.energy ?? 100;
  $('score').textContent = String(run?.score ?? 0).padStart(6, '0');
  $('combo').textContent = '×' + (run?.combo ?? 1);
  $('wave').textContent = String(run?.wave ?? 1).padStart(2, '0') + '/0' + WAVES;
  $('pause').disabled = state !== 'playing';
  $('open-upgrades').disabled = state === 'playing' || state === 'paused';
  $('open-board').disabled = state === 'playing' || state === 'paused';
  $('wallet').textContent = progress.credits;
}

function clearInput() {
  keys.clear();
  pointerId = null;
  pointerX = null;
}

function launchFrame() {
  previousTime = 0;
  frame = requestAnimationFrame(loop);
}

function loop(now) {
  if (state !== 'playing') return;
  const dt = previousTime ? Math.min((now - previousTime) / 1000, 1 / 30) : 0;
  previousTime = now;
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const { kills, hits } = run;
  if (dt) tick(run, { direction: Number(right) - Number(left), target: pointerX, fire: keys.has('Space') || pointerId !== null }, dt);
  if (run.kills !== kills) tone(610);
  else if (run.hits !== hits) tone(124);
  draw(ctx, run);
  updateHud();
  if (run.done) finish(run.hull > 0 && run.time >= run.nextWave ? 'complete' : 'lost');
  else frame = requestAnimationFrame(loop);
}

function persist() {
  progress = normalizeProgress(progress);
  $('storage-status').textContent = saveProgress(storage, progress) ? '' :
    say('Progress is available for this visit only.', '当前浏览器无法保存进度，本次访问仍可使用。');
}

function finish(reason) {
  if (state !== 'playing' && state !== 'paused') return;
  state = 'finished';
  cancelAnimationFrame(frame);
  clearInput();
  if (pausePanel.open) pausePanel.close();
  const earned = runCredits(run.score, run.wave);
  result = { score: run.score, wave: run.wave, submitted: false };
  progress.credits += earned;
  persist();
  $('launch-label').textContent = say('RUN COMPLETE', '回合结算');
  $('launch-title').textContent = {
    complete: say('Sector cleared', '航道已清空'),
    lost: say('Signal lost', '信号丢失'),
    banked: say('Run banked', '成绩已结算'),
  }[reason];
  $('run-summary').textContent = say(
    `${run.score} score · Wave ${run.wave} · +${earned} credits`,
    `${run.score} 分 · 第 ${run.wave} 波 · +${earned} 点`,
  );
  $('run-summary').hidden = false;
  $('publish').hidden = run.score === 0;
  $('start').textContent = say('Run again', '再来一局');
  $('launch').hidden = false;
  updateHud();
  $('start').focus();
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  cancelAnimationFrame(frame);
  clearInput();
  updateHud();
  pausePanel.showModal();
}

$('start').addEventListener('click', () => {
  enableAudio();
  state = 'playing';
  clearInput();
  run = createRun(runStats(progress));
  result = null;
  $('launch').hidden = true;
  updateHud();
  canvas.tabIndex = 0;
  canvas.focus({ preventScroll: true });
  launchFrame();
});
$('pause').addEventListener('click', pause);
$('end-run').addEventListener('click', () => finish('banked'));
pausePanel.addEventListener('close', () => {
  if (state !== 'paused') return;
  state = 'playing';
  updateHud();
  canvas.focus({ preventScroll: true });
  launchFrame();
});
$('mute').addEventListener('click', () => {
  muted = !muted;
  $('mute').setAttribute('aria-pressed', String(muted));
  $('mute').textContent = muted ? say('Unmute', chinese.unmute) : say('Mute', chinese.mute);
  if (!muted) enableAudio();
});
window.addEventListener('keydown', event => {
  if (state !== 'playing') return;
  if (event.code === 'Escape') {
    event.preventDefault();
    pause();
    return;
  }
  if (!['ArrowLeft', 'ArrowRight', 'Space', 'KeyA', 'KeyD'].includes(event.code) ||
      event.target.closest('button, a, input, summary')) return;
  event.preventDefault();
  keys.add(event.code);
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

function movePointer(event) {
  const bounds = canvas.getBoundingClientRect();
  pointerX = (event.clientX - bounds.left) / bounds.width * canvas.width;
}
canvas.addEventListener('pointerdown', event => {
  if (state !== 'playing' || pointerId !== null || event.button !== 0) return;
  pointerId = event.pointerId;
  canvas.setPointerCapture(pointerId);
  movePointer(event);
});
canvas.addEventListener('pointermove', event => {
  if (event.pointerId === pointerId) movePointer(event);
});
canvas.addEventListener('lostpointercapture', event => {
  if (event.pointerId === pointerId) clearInput();
});

for (const panel of document.querySelectorAll('dialog')) {
  panel.querySelector('[data-close]').addEventListener('click', () => panel.close());
  let pressedOutside;
  const outside = event => {
    const r = panel.getBoundingClientRect();
    return event.target === panel && (event.clientX < r.left || event.clientX > r.right ||
      event.clientY < r.top || event.clientY > r.bottom);
  };
  panel.addEventListener('pointerdown', event => { pressedOutside = outside(event); });
  panel.addEventListener('click', event => { if (pressedOutside && outside(event)) panel.close(); });
}

const upgrades = {
  firepower: [say('Firepower', '火力'), say('+1 damage per pulse / level', '每级增加 1 点脉冲伤害')],
  speed: [say('Speed', '速度'), say('+25 movement speed / level', '每级增加 25 移动速度')],
  shield: [say('Shield', '护盾'), say('+12 shield capacity / level', '每级增加 12 护盾容量')],
  multiplier: [say('Score multiplier', '得分倍率'), say('+15% base score / level', '每级增加 15% 基础得分')],
};

function renderUpgrades(focusKey) {
  $('balance').textContent = progress.credits;
  $('upgrade-list').replaceChildren();
  let focus;
  for (const key of Object.keys(UPGRADES)) {
    const level = progress.levels[key];
    const cost = upgradeCost(key, level);
    const row = document.createElement('div');
    row.className = 'upgrade-row';
    const content = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = upgrades[key][0];
    const description = document.createElement('p');
    description.textContent = upgrades[key][1];
    const pips = document.createElement('div');
    pips.className = 'pips';
    pips.setAttribute('role', 'img');
    pips.setAttribute('aria-label', say(`Level ${level} of ${MAX_LEVEL}`, `${level} / ${MAX_LEVEL} 级`));
    for (let index = 0; index < MAX_LEVEL; index++) {
      const pip = document.createElement('span');
      pip.classList.toggle('active', index < level);
      pips.append(pip);
    }
    const buy = document.createElement('button');
    buy.type = 'button';
    buy.dataset.upgrade = key;
    buy.textContent = cost === null ? say('Max', '已满') : say(`Buy · ${cost}`, `购买 · ${cost}`);
    buy.setAttribute('aria-label', `${upgrades[key][0]} · ${buy.textContent}`);
    buy.disabled = cost === null || cost > progress.credits;
    buy.addEventListener('click', () => {
      progress = buyUpgrade(progress, key);
      persist();
      renderUpgrades(key);
      updateHud();
    });
    content.append(name, description, pips);
    row.append(content, buy);
    $('upgrade-list').append(row);
    if (focusKey === key && !buy.disabled) focus = buy;
  }
  if (focusKey) (focus || upgradePanel.querySelector('[data-close]')).focus();
}

$('open-upgrades').addEventListener('click', () => {
  renderUpgrades();
  $('reset-confirm').hidden = true;
  upgradePanel.showModal();
});
$('reset').addEventListener('click', () => {
  $('reset-confirm').hidden = false;
  $('cancel-reset').focus();
});
$('cancel-reset').addEventListener('click', () => {
  $('reset-confirm').hidden = true;
  $('reset').focus();
});
$('confirm-reset').addEventListener('click', () => {
  progress = normalizeProgress();
  if (state === 'finished') run = null;
  persist();
  renderUpgrades();
  updateHud();
  $('reset-confirm').hidden = true;
  $('reset').focus();
});

function renderBoard(mode, rows) {
  boardMode = mode;
  $('board-mode').textContent = mode === 'global' ? say('Global Top 10', chinese.global) : say('Local Best', chinese.local);
  $('board-empty').hidden = rows.length > 0;
  $('board-rows').replaceChildren();
  rows.slice(0, 10).forEach((entry, index) => {
    const row = document.createElement('tr');
    for (const value of [index + 1, entry.player_name, entry.score, entry.wave]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    $('board-rows').append(row);
  });
}

async function api(path, options) {
  const response = await fetch(endpoint.href + path, {
    cache: 'no-store', signal: AbortSignal.timeout(4000), ...options,
  });
  if (response.status === 429) return { mode: 'limited', retry: response.headers.get('Retry-After') };
  if (!response.ok) return { mode: 'local' };
  const data = await response.json();
  return data.mode === 'global' && Array.isArray(data.rows) ? data : { mode: 'local' };
}

async function openBoard(publish) {
  const sequence = ++boardLoad;
  const canSubmit = Boolean(publish && result?.score && !result.submitted);
  $('score-form').hidden = !canSubmit;
  $('board-status').textContent = '';
  renderBoard('local', localRows);
  // Let the player type while the board loads, but settle the destination before sending.
  $('send-score').disabled = canSubmit;
  boardPanel.showModal();
  try {
    const data = await api('?game=' + GAME);
    if (sequence === boardLoad && data.mode === 'global') renderBoard('global', data.rows);
  } catch { /* Static and offline play use this browser's scores. */ }
  if (sequence === boardLoad) $('send-score').disabled = false;
}

$('open-board').addEventListener('click', () => openBoard(Boolean(result?.score && !result.submitted)));
$('publish').addEventListener('click', () => openBoard(true));
boardPanel.addEventListener('close', () => { boardLoad++; });
$('score-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (submitting || !result || result.submitted || $('send-score').disabled) return;
  const entry = validateScore({ game_slug: GAME, player_name: $('nickname').value, ...result });
  if (!entry) {
    $('board-status').textContent = say('Enter a nickname with 2–16 letters, numbers or permitted punctuation.', '请输入 2–16 个字符的昵称，须含文字或数字。');
    return;
  }
  const submittedRun = result;
  const sequence = boardLoad;
  submitting = true;
  $('send-score').disabled = true;
  let message;
  try {
    let data;
    if (boardMode === 'global') {
      try {
        data = await api('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry) });
      } catch { /* Keep the result locally when the server is unreachable. */ }
    }
    if (data?.mode === 'limited') {
      const seconds = Number(data.retry) || 60;
      message = say(`Too many scores. Try again in ${seconds}s.`, `提交过于频繁，请在 ${seconds} 秒后重试。`);
      return;
    }
    if (data?.mode === 'global') {
      if (sequence === boardLoad) renderBoard('global', data.rows);
      message = say(`Global rank #${data.rank}`, `全球排名第 ${data.rank} 位`);
    } else {
      const row = { ...entry, id: crypto.randomUUID(), created_at: Date.now() };
      localRows = topScores([...localRows, row]);
      let saved = false;
      try {
        storage.setItem(BOARD_KEY, JSON.stringify(localRows));
        saved = true;
      } catch { /* Keep this visit's scores available. */ }
      if (sequence === boardLoad) renderBoard('local', localRows);
      message = saved ? say('Saved on this device.', '已保存在当前设备。') :
        say('Saved for this visit.', '本次访问期间可查看。');
    }
    submittedRun.submitted = true;
    if (submittedRun === result) $('publish').hidden = true;
    if (sequence === boardLoad) $('score-form').hidden = true;
  } finally {
    submitting = false;
    $('send-score').disabled = false;
    if (sequence === boardLoad) $('board-status').textContent = message || '';
  }
});

if (language) {
  for (const link of document.querySelectorAll('a[href^="../"]')) {
    const target = new URL(link.href);
    target.searchParams.set('lang', language);
    link.href = target.href;
  }
}
updateHud();
