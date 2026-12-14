/* ==============================================================
   ИГРОК
   Движение, таймеры, уклонение и ввод способностей Неро.
   ============================================================== */

function createGamePlayer(G) {
  const S = G.S;
  const { W, H } = G.config;
  const isNero = G.isNero;

  function readDirection() {
    let x = 0, y = 0;
    if (keys['ArrowLeft']  || keys['KeyA']) x -= 1;
    if (keys['ArrowRight'] || keys['KeyD']) x += 1;
    if (keys['ArrowUp']    || keys['KeyW']) y -= 1;
    if (keys['ArrowDown']  || keys['KeyS']) y += 1;

    if (Joystick.state.active) {
      x = Joystick.state.dx;
      y = Joystick.state.dy;
    }
    return { x, y };
  }

  function updateMovement(dt) {
    const dir = readDirection();
    let inputX = dir.x, inputY = dir.y;
    const isDigital = Math.abs(inputX) === 1 && Math.abs(inputY) === 1;
    if (isDigital) { inputX *= 0.707; inputY *= 0.707; }

    if (inputX || inputY) {
      S.player.vx += inputX * S.player.accel * dt;
      S.player.vy += inputY * S.player.accel * dt;
    } else {
      S.player.vx *= S.player.friction;
      S.player.vy *= S.player.friction;
    }
    const speed = Math.hypot(S.player.vx, S.player.vy);
    if (speed > S.player.maxSpeed) {
      const k = S.player.maxSpeed / speed;
      S.player.vx *= k; S.player.vy *= k;
    }
    if (Math.abs(S.player.vx) < 0.02) S.player.vx = 0;
    if (Math.abs(S.player.vy) < 0.02) S.player.vy = 0;

    S.player.x += S.player.vx; S.player.y += S.player.vy;
    S.player.x = Math.max(S.player.r, Math.min(W - S.player.r, S.player.x));
    S.player.y = Math.max(S.player.r, Math.min(H - S.player.r, S.player.y));
    if (S.player.x <= S.player.r || S.player.x >= W - S.player.r) S.player.vx = 0;
    if (S.player.y <= S.player.r || S.player.y >= H - S.player.r) S.player.vy = 0;

    const targetTilt = S.player.vy * 0.06;
    S.player.tilt += (targetTilt - S.player.tilt) * 0.15;

    const currentSpeed = Math.hypot(S.player.vx, S.player.vy);
    if (currentSpeed > 0.3) {
      const chance = Math.min(currentSpeed / S.player.maxSpeed, 1);
      if (Math.random() < chance * 0.7) {
        G.effects.emitEngineParticle();
        if (Math.random() < 0.3) G.effects.emitEngineParticle();
      }
    }
  }

  function updateWeaponState(dt) {
    if (S.bulletCooldown > 0) S.bulletCooldown -= dt;

    // Таймер лазера (если мы не стреляем — луч пропадает)
    if (S.laserBeam) {
      // Если мы больше не в Gunslinger или не жмем кнопку — убираем луч
      const inGunslinger = typeof StyleSwitching !== 'undefined' && StyleSwitching.getCurrentStyle() === 'gunslinger';
      const gunId = typeof StyleEffects !== 'undefined' ? StyleEffects.getActiveGun() : 0;
      if (!inGunslinger || gunId !== 4 || (!keys['Space'] && !keys['MouseLeft'])) {
        S.laserBeam = null;
      }
    }
  }

  function handleInput(dt) {
    // === Рывок Trickster: ShiftLeft / ShiftRight ===
    if (keys['ShiftLeft'] || keys['ShiftRight']) {
      tryDash();
    }

    if (isNero()) {
      updateNeroControls(dt);
    } else {
      if (keys['Space']) {
        if (S.swordActive) G.combat.swingSword();
        else G.combat.shoot();
      }
      G.combat.updateSword(dt);
    }
  }

  function updateTimers(dt) {
    // === Таймеры Trickster ===
    if (S.dashInvulnerable > 0) S.dashInvulnerable -= dt;

    // Шлейф затухает
    for (let i = S.dashTrail.length - 1; i >= 0; i--) {
      S.dashTrail[i].life -= dt * 3;
      if (S.dashTrail[i].life <= 0) S.dashTrail.splice(i, 1);
    }

    if (S.shieldTime > 0) S.shieldTime -= dt;
    if (S.magnetTime > 0) S.magnetTime -= dt;
    if (S.x2Time > 0)     S.x2Time -= dt;
  }

  function updateNeroControls(dt) {
    const held = !!(keys['Space'] || keys['MouseLeft']);
    const blueRose = NeroAbilities.updateBlueRose(dt, held);
    if (blueRose.fired) G.combat.fireBlueRose(blueRose.level);

    if (keys['KeyC'] && !S.neroPrevKeys.KeyC) revExceed();
    if (keys['KeyX'] && !S.neroPrevKeys.KeyX) G.combat.swingSword();
    if (keys['KeyV'] && !S.neroPrevKeys.KeyV) G.combat.useNeroBreaker();
    if (keys['KeyZ'] && !S.neroPrevKeys.KeyZ) cycleNeroBreaker();

    for (let i = 0; i < 3; i++) {
      const code = 'Digit' + (i + 1);
      if (keys[code] && !S.neroPrevKeys[code]) selectNeroBreaker(i);
    }

    S.neroPrevKeys = {
      KeyC: !!keys['KeyC'],
      KeyX: !!keys['KeyX'],
      KeyV: !!keys['KeyV'],
      KeyZ: !!keys['KeyZ'],
      Digit1: !!keys['Digit1'],
      Digit2: !!keys['Digit2'],
      Digit3: !!keys['Digit3']
    };
  }

  function revExceed() {
    if (!isNero()) return false;
    const ok = NeroAbilities.revExceed();
    if (ok) Sound.click();
    return ok;
  }

  function selectNeroBreaker(index) {
    if (!isNero()) return false;
    const ok = NeroAbilities.selectBreaker(index);
    if (ok) Sound.click();
    return ok;
  }

  function cycleNeroBreaker() {
    if (!isNero()) return false;
    NeroAbilities.cycleBreaker();
    Sound.click();
    return true;
  }

  function tryDash() {
    let distance;
    let invuln;

    if (isNero()) {
      if (!NeroAbilities.tryDodge()) return false;
      distance = S.hero.dodge.distance;
      invuln = S.hero.dodge.invulnerable;
    } else {
      // Данте: проверяем через StyleEffects — он знает про стиль и кулдаун
      if (typeof StyleEffects === 'undefined') return false;
      if (typeof StyleSwitching === 'undefined') return false;
      if (!StyleEffects.onDash()) return false;
      distance = StyleEffects.getDashDistance();
      invuln = StyleEffects.getDashInvulnTime();
    }

    // Направление — по текущему вводу
    const dir = readDirection();
    let dx = dir.x, dy = dir.y;

    // Если ничего не зажато — рывок вправо (по направлению носа)
    if (!dx && !dy) { dx = 1; dy = 0; }

    // Нормализуем
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;

    const targetX = S.player.x + dx * distance;
    const targetY = S.player.y + dy * distance;

    // Не выходим за границы
    const nx = Math.max(S.player.r, Math.min(W - S.player.r, targetX));
    const ny = Math.max(S.player.r, Math.min(H - S.player.r, targetY));

    // Шлейф — от текущей позиции к новой
    const STEPS = 8;
    for (let i = 0; i < STEPS; i++) {
      const t = i / STEPS;
      S.dashTrail.push({
        x: S.player.x + (nx - S.player.x) * t,
        y: S.player.y + (ny - S.player.y) * t,
        life: 1
      });
    }

    // Мгновенно перемещаемся
    S.player.x = nx;
    S.player.y = ny;

    // Обнуляем скорость — чтобы не «вылететь» дальше
    S.player.vx *= 0.2;
    S.player.vy *= 0.2;

    // Неуязвимость
    S.dashInvulnerable = invuln;

    // Визуал — искры
    G.effects.emitParticles(S.player.x, S.player.y, (S.hero.palette && S.hero.palette.dash) || '#7fdcff', 12, 1.5);
    G.effects.emitParticles(S.player.x, S.player.y, '#ffffff', 6, 1.8);

    // Звук
    if (typeof Sound !== 'undefined' && Sound.click) {
      // В будущем — отдельный Sound.dash()
      Sound.click();
    }

    return true;
  }

  return {
    updateMovement, updateWeaponState, handleInput, updateTimers,
    tryDash, updateNeroControls, revExceed, selectNeroBreaker, cycleNeroBreaker
  };
}
