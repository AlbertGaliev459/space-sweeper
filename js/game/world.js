/* ==============================================================
   МИР ИГРЫ
   Спавн объектов, бонусы, столкновения и запуск босса по очкам.
   ============================================================== */

function createGameWorld(G) {
  const S = G.S;
  const { W, H, BONUS_DURATION } = G.config;

  function getAsteroidMaxHp() {
    // HP зависит от сложности: чем дальше играешь — тем крепче
    // Базово 2 HP; каждые 100 очков +1; потолок 8
    return Math.min(8, 2 + Math.floor(S.score / 100));
  }

  function spawnObject() {
    const roll = Math.random();
    let type = 'trash';
    if (roll < 0.55)      type = 'trash';
    else if (roll < 0.85) type = 'asteroid';
    else                  type = 'bonus';

    const bonusKind = type === 'bonus'
      ? ['shield', 'magnet', 'x2'][Math.floor(Math.random() * 3)]
      : null;

    const obj = {
      x: W + 30,
      y: 40 + Math.random() * (H - 80),
      r: type === 'asteroid' ? 18 : 12,
      type, bonusKind,
      speed: 1.5 + Math.random() * 1.5 + S.score * 0.02,
      missed: false
    };

    // Астероиды получают HP
    if (type === 'asteroid') {
      obj.maxHp = getAsteroidMaxHp();
      obj.hp = obj.maxHp;
      obj.hitFlash = 0;   // вспышка при попадании
    }

    S.objects.push(obj);
  }

  function update(dt) {
    if (!S.boss) {
      S.spawnTimer += dt * 60;
      if (S.spawnTimer >= S.spawnInterval) {
        S.spawnTimer = 0;
        spawnObject();
        S.spawnInterval = Math.max(20, 60 - S.score * 0.5);
      }
    }

    if (!S.boss && S.score >= S.bossNextTrigger) G.boss.spawnBoss();

    for (let i = S.objects.length - 1; i >= 0; i--) {
      const o = S.objects[i];
      o.x -= o.speed;

      // Затухание вспышки от попадания
      if (o.hitFlash > 0) o.hitFlash -= dt * 4;

      if (S.magnetTime > 0 && o.type === 'trash') {
        const dxm = S.player.x - o.x;
        const dym = S.player.y - o.y;
        const dist = Math.hypot(dxm, dym) || 1;
        if (dist < 150) {
          o.x += (dxm / dist) * 2;
          o.y += (dym / dist) * 2;
        }
      }
      const d = Math.hypot(S.player.x - o.x, S.player.y - o.y);
      if (d < S.player.r + o.r) {
        if (o.type === 'trash') {
          const baseGain = S.x2Time > 0 ? 2 : 1;
          const gain = Math.round(baseGain * StyleRank.getMultiplier());
          G.addScore(gain, true);
          G.effects.emitParticles(o.x, o.y, '#7df07d', 10);
          StyleRank.addStyle(15);
        } else if (o.type === 'asteroid') {
          const gerbera = G.isNero() && NeroAbilities.isGerberaActive();
          if (S.shieldTime > 0 || gerbera) {
            G.effects.emitParticles(o.x, o.y, gerbera ? '#7fdcff' : '#4aa3ff', 12);
            Sound.pickup();
            StyleRank.addStyle(5);
          } else {
            S.lives--;
            Sound.hit();
            G.effects.emitParticles(S.player.x, S.player.y, '#ff5555', 20);
            G.updateLivesUI();
            G.effects.triggerDamageFlash();
            StyleRank.breakCombo();
            if (S.lives <= 0) { G.endGame(); return; }
          }
        } else if (o.type === 'bonus') {
          const bonusSec = BONUS_DURATION + S.mods.bonusExtraSec;
          if (o.bonusKind === 'shield') S.shieldTime = bonusSec;
          if (o.bonusKind === 'magnet') S.magnetTime = bonusSec;
          if (o.bonusKind === 'x2')     S.x2Time     = bonusSec;
          Sound.pickup();
          G.effects.emitParticles(o.x, o.y, '#ffe14a', 12);
          StyleRank.addStyle(20);
        }
        S.objects.splice(i, 1);
        continue;
      }
      if (o.x < -40) {
        if (o.type === 'trash' && !o.missed) {
          o.missed = true;
          StyleRank.loseStyle(5);
        }
        S.objects.splice(i, 1);
      }
    }
  }

  return { spawnObject, update };
}
