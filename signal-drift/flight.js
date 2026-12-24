const WIDTH = 840;
const HEIGHT = 440;
const SHIP_Y = 384;
export const WAVES = 6;
export const WAVE_TIME = 10;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function createRun(stats) {
  return {
    stats, time: 0, wave: 1, nextWave: WAVE_TIME, nextDrone: 0.25, nextShot: 0,
    x: WIDTH / 2, hull: 100, shield: stats.shield, energy: 100, score: 0,
    combo: 1, hitAt: -10, lastIntercept: -10, empty: false,
    drones: [], shots: [], flares: [], hits: 0, kills: 0, done: false,
  };
}

function spawn(run, random) {
  const first = run.time < 1;
  run.drones.push({
    x: first ? WIDTH / 2 : 45 + random() * (WIDTH - 90),
    y: -14,
    drift: first ? 0 : (random() - 0.5) * 95,
    speed: 107 + run.wave * 15,
    hp: run.wave > 2 && random() < 0.38 ? 2 : 1,
  });
  if (first) {
    run.drones.push(
      { x: WIDTH * 0.23, y: 18, drift: 19, speed: 105, hp: 1 },
      { x: WIDTH * 0.77, y: 18, drift: -19, speed: 105, hp: 1 },
    );
  }
}

function damage(run, amount) {
  const shieldHit = Math.min(run.shield, amount);
  run.shield -= shieldHit;
  run.hull = Math.max(0, run.hull - (amount - shieldHit));
  run.combo = 1;
  run.hitAt = run.time;
  run.hits++;
}

export function tick(run, input, dt, random = Math.random) {
  if (run.done) return;
  run.time += dt;
  if (run.time >= run.nextWave) {
    if (run.wave === WAVES) {
      run.done = true;
      return;
    }
    run.wave++;
    run.nextWave += WAVE_TIME;
  }
  const steer = input.target === null ? input.direction
    : clamp((input.target - run.x) / (run.stats.speed * dt), -1, 1);
  run.x = clamp(run.x + steer * run.stats.speed * dt, 22, WIDTH - 22);
  if (run.time - run.hitAt > 4) run.shield = Math.min(run.stats.shield, run.shield + 7 * dt);
  if (!input.fire || run.empty) {
    run.energy = Math.min(100, run.energy + 31 * dt);
    if (!input.fire || run.energy >= 35) run.empty = false;
  } else if (run.time >= run.nextShot) {
    if (run.energy >= 8) {
      run.shots.push({ x: run.x, y: SHIP_Y - 21 });
      run.energy -= 8;
      run.nextShot = run.time + 0.145;
    } else {
      run.empty = true;
    }
  }
  if (run.time >= run.nextDrone) {
    spawn(run, random);
    run.nextDrone = run.time + (run.time < 1 ? 1 : 1.08 - run.wave * 0.09);
  }
  for (const drone of run.drones) {
    drone.y += drone.speed * dt;
    drone.x += drone.drift * dt;
    if (drone.x < 24 || drone.x > WIDTH - 24) {
      drone.x = clamp(drone.x, 24, WIDTH - 24);
      drone.drift *= -1;
    }
  }
  for (const shot of run.shots) {
    shot.y -= 650 * dt;
    const drone = run.drones.find(candidate => candidate.hp > 0 &&
      Math.abs(shot.x - candidate.x) < 19 && Math.abs(shot.y - candidate.y) < 19);
    if (!drone) continue;
    shot.y = -30;
    drone.hp -= run.stats.damage;
    if (drone.hp > 0) continue;
    run.combo = run.time - run.lastIntercept < 2.6 && run.lastIntercept > run.hitAt ? Math.min(5, run.combo + 1) : 1;
    run.lastIntercept = run.time;
    run.score += Math.round((100 + (run.wave - 1) * 20) * run.combo * run.stats.multiplier);
    run.kills++;
    run.flares.push({ x: drone.x, y: drone.y, until: run.time + 0.23 });
  }
  run.shots = run.shots.filter(shot => shot.y > -20);
  run.drones = run.drones.filter(drone => {
    if (drone.hp <= 0) return false;
    const collision = Math.abs(drone.x - run.x) < 26 && Math.abs(drone.y - SHIP_Y) < 23;
    if (collision || drone.y >= HEIGHT) {
      damage(run, collision ? 22 : 9);
      return false;
    }
    return true;
  });
  run.flares = run.flares.filter(flare => flare.until > run.time);
  run.done = run.hull === 0;
}

export function draw(ctx, run) {
  ctx.fillStyle = '#0b222c';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.strokeStyle = '#31515e';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 20; x < WIDTH; x += 40) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, HEIGHT);
  }
  for (let y = (run.time * 90) % 40; y < HEIGHT; y += 40) {
    ctx.moveTo(0, y);
    ctx.lineTo(WIDTH, y);
  }
  ctx.stroke();
  ctx.fillStyle = '#122f39';
  ctx.fillRect(0, 0, 15, HEIGHT);
  ctx.fillRect(WIDTH - 15, 0, 15, HEIGHT);
  ctx.strokeStyle = '#547279';
  ctx.beginPath();
  for (let y = (run.time * 90) % 24; y < HEIGHT; y += 24) {
    ctx.moveTo(0, y);
    ctx.lineTo(12, y + 10);
    ctx.moveTo(WIDTH - 12, y + 10);
    ctx.lineTo(WIDTH, y);
  }
  ctx.stroke();
  ctx.strokeStyle = '#577c81';
  ctx.setLineDash([8, 7]);
  ctx.beginPath();
  ctx.moveTo(0, SHIP_Y + 32);
  ctx.lineTo(WIDTH, SHIP_Y + 32);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const drone of run.drones) {
    ctx.fillStyle = drone.hp > 1 ? '#ffd590' : '#dd766c';
    ctx.strokeStyle = '#ffc6a3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(drone.x, drone.y - 15);
    ctx.lineTo(drone.x + 18, drone.y - 1);
    ctx.lineTo(drone.x, drone.y + 15);
    ctx.lineTo(drone.x - 18, drone.y - 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6a343e';
    ctx.fillRect(drone.x - 7, drone.y - 2, 14, 4);
  }
  ctx.fillStyle = '#e8f9ba';
  for (const shot of run.shots) ctx.fillRect(shot.x - 2, shot.y - 7, 4, 13);
  for (const flare of run.flares) {
    ctx.strokeStyle = '#ffdd90';
    ctx.beginPath();
    ctx.arc(flare.x, flare.y, 9 + (0.23 - (flare.until - run.time)) * 100, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(run.x, SHIP_Y);
  const damaged = run.time - run.hitAt < 0.24;
  if (run.shield > 0) {
    ctx.strokeStyle = damaged ? '#ffd4a0' : '#7fe6e3';
    ctx.lineWidth = damaged ? 3 : 1.5;
    ctx.globalAlpha = damaged ? 1 : 0.5;
    ctx.beginPath();
    ctx.arc(0, 1, 26, Math.PI * 0.83, Math.PI * 2.17);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = damaged ? '#ffab8a' : '#62dec3';
  ctx.strokeStyle = '#c6ffed';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(22, 21);
  ctx.lineTo(5, 14);
  ctx.lineTo(0, 24);
  ctx.lineTo(-5, 14);
  ctx.lineTo(-22, 21);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f8edac';
  ctx.fillRect(-2, 7, 4, 14);
  ctx.restore();
}
