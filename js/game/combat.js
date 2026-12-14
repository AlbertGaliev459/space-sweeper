/* ==============================================================
   ОРУЖИЕ И АТАКИ
   Стрельба, мечи, снаряды и эффекты Devil Breakers.
   ============================================================== */

function createGameCombat(G) {
  const S = G.S;
  const { W, H } = G.config;
  const isNero = G.isNero;

  function shoot() {
    if (isNero()) { fireBlueRose(0); return; }

    if (S.bulletCooldown > 0) return;
    if (S.boss && S.boss.dying) return;
    if (S.boss && S.boss.entering) return;
    if (S.swordActive) return;

    // === ЛОГИКА GUNSLINGER ===
    const inGunslinger = typeof StyleSwitching !== 'undefined' && StyleSwitching.getCurrentStyle() === 'gunslinger';

    if (inGunslinger && typeof StyleEffects !== 'undefined') {
      const gunId = StyleEffects.getActiveGun();
      const gun = StyleEffects.getGunConfig();

      // --- ЛАЗЕР (Оружие 4) ---
            // --- ЛАЗЕР (Оружие 4) ---
      if (gunId === 4) {
        // Если кнопка не зажата — выключаем луч
        if (!keys['Space'] && !keys['MouseLeft']) {
          S.laserBeam = null;
          return;
        }

        // Если перегрет — не стреляем
        if (StyleEffects.isLaserOverheated()) {
          S.laserBeam = null;
          return;
        }

        const ramp = StyleEffects.getLaserRamp();
        // Урон в секунду: от 1 (0 сек) до 12 (2 сек)
        const dps = 1 + ramp * 11;
        const frameDmg = dps * 0.05 * S.mods.damageMul; // 1/20 секунды (примерный шаг)

        S.bulletCooldown = 0.05; // Обновляем кулдаун для нагрева (частота тика)
        StyleEffects.setLaserTimer(0.1); // Передаём в Gunslinger, что мы стреляем (для нагрева)

        S.laserBeam = {
          x1: S.player.x + S.player.r,
          y1: S.player.y,
          heat: StyleEffects.getLaserHeat(),
          ramp: ramp
        };

        const y1 = S.laserBeam.y1;

        // Урон боссу
        if (G.canDamageBoss()) {
          if (S.boss.x > S.laserBeam.x1 && Math.abs(S.boss.y - y1) < S.boss.r + 10) {
             S.boss.hp -= frameDmg;
             S.boss.flashAlpha = 0.2;
             if (Math.random() < 0.2) Sound.bossHit();
             if (S.boss.hp <= 0) G.boss.triggerBossDeath();
          }
        }

        // Урон астероидам и мусору
        for (let j = S.objects.length - 1; j >= 0; j--) {
          const o = S.objects[j];
          if (o.x > S.laserBeam.x1 && Math.abs(o.y - y1) < o.r + 10) {
            if (o.type === 'asteroid') {
              o.hp -= frameDmg;
              o.hitFlash = 0.1;
              if (o.hp <= 0) {
                G.effects.emitParticles(o.x, o.y, '#e53935', 14, 1.2);
                S.objects.splice(j, 1);
                G.addScore(1, true);
                StyleRank.addStyle(10);
              }
            } else if (o.type === 'trash') {
              G.addScore(1, true);
              G.effects.emitParticles(o.x, o.y, '#7df07d', 10);
              S.objects.splice(j, 1);
              StyleRank.addStyle(15);
            }
          }
        }
        return;
      }

      // --- ОСТАЛЬНЫЕ ПУШКИ (1, 2, 3) ---
      S.bulletCooldown = gun.cooldown * S.mods.cooldownMul;

      const cosT = Math.cos(S.player.tilt);
      const sinT = Math.sin(S.player.tilt);
      const bx = S.player.x + S.player.r * cosT;
      const by = S.player.y + S.player.r * sinT;

      for (let i = 0; i < gun.count; i++) {
        const spread = (Math.random() - 0.5) * gun.spread;
        const angle = S.player.tilt + spread;

        S.bullets.push({
          x: bx, y: by,
          vx: Math.cos(angle) * gun.speed,
          vy: Math.sin(angle) * gun.speed,
          life: gunId === 3 ? 3 : 1.5,
          r: gun.r,
          damage: gun.damage * S.mods.damageMul,
          color: gun.color,
          isRocket: gunId === 3,
          blastRadius: gun.blastRadius || 0,
          blastDamage: gun.blastDamage || 0
        });
      }
      Sound.shoot();
      return;
    }

    // === Базовый выстрел Данте (вне Gunslinger) ===
    S.bulletCooldown = G.config.BULLET_COOLDOWN * S.mods.cooldownMul;
    const cosT = Math.cos(S.player.tilt);
    const sinT = Math.sin(S.player.tilt);
    const bx = S.player.x + S.player.r * cosT;
    const by = S.player.y + S.player.r * sinT;
    const spread = (Math.random() - 0.5) * S.hero.baseShot.spread;
    const angle = S.player.tilt + spread;

    S.bullets.push({
      x: bx, y: by,
      vx: Math.cos(angle) * G.config.BULLET_SPEED,
      vy: Math.sin(angle) * G.config.BULLET_SPEED,
      life: S.hero.baseShot.life, r: G.config.BULLET_RADIUS,
      damage: S.hero.baseShot.damage * S.mods.damageMul,
      color: S.hero.baseShot.color
    });
    Sound.shoot();
  }

  function fireBlueRose(level) {
    if (S.bulletCooldown > 0) return false;
    if (S.boss && S.boss.dying) return false;
    if (S.boss && S.boss.entering) return false;

    const shot = NeroAbilities.getBlueRoseShot(level);
    S.bulletCooldown = shot.cooldown * S.mods.cooldownMul;

    const cosT = Math.cos(S.player.tilt);
    const sinT = Math.sin(S.player.tilt);
    const bx = S.player.x + S.player.r * cosT;
    const by = S.player.y + S.player.r * sinT;

    for (let i = 0; i < (shot.count || 1); i++) {
      const spread = (Math.random() - 0.5) * (shot.spread || 0);
      const angle = S.player.tilt + spread;
      S.bullets.push({
        x: bx, y: by,
        vx: Math.cos(angle) * shot.speed,
        vy: Math.sin(angle) * shot.speed,
        life: shot.life,
        r: shot.radius,
        damage: shot.damage * S.mods.damageMul,
        color: shot.color,
        isBlueRose: true,
        chargeLevel: level || 0,
        isRocket: !!shot.isRocket,
        blastRadius: shot.blastRadius || 0,
        blastDamage: shot.blastDamage || 0
      });
    }

    if (level > 0) {
      G.effects.emitParticles(bx, by, shot.color, 8 + level * 2, 1.2);
      Sound.parrySuccess();
    }
    Sound.shoot();
    return true;
  }

  function neroSlash() {
    const attack = NeroAbilities.trySlash();
    if (!attack) return false;

    const { level, radius, damage, reflectDamage } = attack;
    const dmg = damage * S.mods.damageMul;

    Sound.parry();
    G.effects.emitParticles(S.player.x, S.player.y, level > 0 ? '#ffb347' : '#ff3344', 10 + level * 3, 1.2);
    if (level > 0) G.effects.emitParticles(S.player.x, S.player.y, '#ffffff', 6 + level * 2, 1.8);

    // Босс
    if (G.canDamageBoss()) {
      const d = Math.hypot(S.boss.x - S.player.x, S.boss.y - S.player.y);
      if (d < radius + S.boss.r) {
        S.boss.hp -= dmg;
        S.boss.flashAlpha = 0.5;
        G.effects.emitParticles(S.boss.x, S.boss.y, level > 0 ? '#ffb347' : '#ff5566', 14, 1.4);
        Sound.bossHit();
        StyleRank.addStyle(level > 0 ? 25 : 12);
        if (S.boss.hp <= 0) G.boss.triggerBossDeath();
      }
    }

    // Мусор и астероиды
    for (let i = S.objects.length - 1; i >= 0; i--) {
      const o = S.objects[i];
      if (o.type === 'bonus') continue;
      if (Math.hypot(o.x - S.player.x, o.y - S.player.y) > radius + o.r) continue;

      if (o.type === 'asteroid') {
        o.hp -= dmg;
        o.hitFlash = 0.15;
        G.effects.emitParticles(o.x, o.y, '#e53935', 8, 1.1);
        if (o.hp <= 0) {
          G.effects.emitParticles(o.x, o.y, '#ffaa00', 12, 1.5);
          S.objects.splice(i, 1);
          G.addScore(1, true);
          StyleRank.addStyle(10);
        }
      } else if (o.type === 'trash') {
        G.effects.emitParticles(o.x, o.y, '#7df07d', 10);
        S.objects.splice(i, 1);
        G.addScore(1, true);
        StyleRank.addStyle(15);
      }
    }

    // Вражеские снаряды Red Queen отражает обратно в босса
    for (let i = S.enemyBullets.length - 1; i >= 0; i--) {
      const b = S.enemyBullets[i];
      if (Math.hypot(b.x - S.player.x, b.y - S.player.y) > radius + b.r) continue;

      const angle = S.boss ? Math.atan2(S.boss.y - b.y, S.boss.x - b.x) : 0;
      const spread = (Math.random() - 0.5) * 0.2;
      S.reflectedSwords.push({
        x: b.x, y: b.y,
        vx: Math.cos(angle + spread) * 8.5,
        vy: Math.sin(angle + spread) * 8.5,
        life: 3, r: 6, angle: angle + spread, spin: 0.4,
        damage: reflectDamage * S.mods.damageMul,
        perfect: level > 0
      });
      G.effects.emitParticles(b.x, b.y, level > 0 ? '#ffb347' : '#ff5566', 10, 1.5);
      Sound.parrySuccess();
      StyleRank.addStyle(level > 0 ? 15 : 8);
      S.enemyBullets.splice(i, 1);
    }

    return true;
  }

  function swingSword() {
    if (isNero()) { neroSlash(); return; }
    if (!S.swordActive) return;
    if (S.swordCooldown > 0) return;
    if (S.swordVulnerable > 0) return;
    if (S.swordSwingTimer > 0) return;

    S.swordSwingTimer    = G.config.SWORD_DURATION;
    S.swordCooldown      = G.config.SWORD_COOLDOWN;
    S.swordSwingStart    = Math.random() * Math.PI * 2;
    S.swordSwingStartTime = performance.now();
    S.swordFlashAlpha    = 0.6;
  }

  function updateSword(dt) {
    if (S.swordCooldown > 0) S.swordCooldown -= dt;
    if (S.swordFlashAlpha > 0) S.swordFlashAlpha -= dt * 3;
    if (S.parryPulse > 0) S.parryPulse -= dt * 2;
    if (S.swordVulnerable > 0) S.swordVulnerable -= dt;

    if (S.swordSwingTimer > 0) {
      S.swordSwingTimer -= dt;

      if (!S.boss) { S.swordSwingTimer = 0; return; }

      for (let i = S.enemyBullets.length - 1; i >= 0; i--) {
        const b = S.enemyBullets[i];
        const dist = Math.hypot(b.x - S.player.x, b.y - S.player.y);
        if (dist < G.config.SWORD_RADIUS + b.r) {
          const swingElapsed = (performance.now() - S.swordSwingStartTime) / 1000;
          const isPerfect = swingElapsed < G.config.SWORD_PERFECT_WINDOW;
          const angleToBoss = Math.atan2(S.boss.y - S.player.y, S.boss.x - S.player.x);
          const spread = (Math.random() - 0.5) * 0.2;

          S.reflectedSwords.push({
            x: b.x, y: b.y,
            vx: Math.cos(angleToBoss + spread) * 8.5,
            vy: Math.sin(angleToBoss + spread) * 8.5,
            life: 3, r: 6, angle: angleToBoss, spin: 0.4,
            damage: isPerfect ? G.config.REFLECT_DAMAGE_PERFECT : G.config.REFLECT_DAMAGE,
            perfect: isPerfect
          });

          G.effects.emitParticles(b.x, b.y, isPerfect ? '#ffeb3b' : '#cceaff', 12, 1.5);
          G.effects.emitParticles(b.x, b.y, '#ffffff', 8, 1.8);
          Sound.parry();
          Sound.parrySuccess();

          S.parryPulse = 1;
          S.swordFlashAlpha = 1;

          if (isPerfect) {
            StyleRank.addStyle(60);
            S.bossQuotes.push({ text: 'PERFECT PARRY!', life: 0.8, color: '#ffeb3b' });
          } else {
            StyleRank.addStyle(35);
          }
          S.enemyBullets.splice(i, 1);
        }
      }
      if (S.swordSwingTimer <= 0) S.swordVulnerable = G.config.SWORD_VULNERABLE;
    }
  }

  function updateBullets(dt) {
    for (let i = S.bullets.length - 1; i >= 0; i--) {
      const b = S.bullets[i];
      b.x += b.vx; b.y += b.vy; b.life -= dt;
      if (b.life <= 0 || b.x > W + 20 || b.x < -20 || b.y < -20 || b.y > H + 20) {
        S.bullets.splice(i, 1); continue;
      }
            if (S.boss && !S.boss.dying && !S.boss.entering) {
        const d = Math.hypot(S.boss.x - b.x, S.boss.y - b.y);
        if (d < S.boss.r + b.r) {
          if (S.boss.invulnerable) {
            // Пуля врезается, но не наносит урона — только искры
            G.effects.emitParticles(b.x, b.y, '#ffffff', 6, 0.8);
            Sound.bossHit();
            S.bullets.splice(i, 1);
            continue;
          }
          S.boss.hp-= (b.damage||1); Sound.bossHit(); S.boss.flashAlpha = 0.3;
          G.effects.emitParticles(b.x, b.y, '#7fdcff', 8, 0.7);
          S.bullets.splice(i, 1);
          StyleRank.addStyle(8);
          if (S.boss.hp <= 0) G.boss.triggerBossDeath();
          if (b.isRocket) {
            G.effects.spawnExplosion(b.x, b.y);
            G.effects.applyRocketBlast(b.x, b.y, b);
          }
          continue;
        }
      }
            for (let j = S.objects.length - 1; j >= 0; j--) {
        const o = S.objects[j];
        const d = Math.hypot(o.x - b.x, o.y - b.y);
        if (d < o.r + b.r) {
          if (o.type === 'asteroid') {
            // Астероид получает урон (ракета бьёт сильно)
            o.hp -= (b.damage || 1);
            o.hitFlash = 0.15;
            G.effects.emitParticles(b.x, b.y, o.hp > 0 ? '#e53935' : '#ff8a00', o.hp > 0 ? 6 : 14);
            S.bullets.splice(i, 1);

            if (o.hp <= 0) {
              G.effects.emitParticles(o.x, o.y, '#e53935', 14, 1.2);
              G.effects.emitParticles(o.x, o.y, '#ffaa00', 8, 1.5);
              S.objects.splice(j, 1);
              G.addScore(1, true);
              StyleRank.addStyle(10);
            } else {
              Sound.bossHit();
            }
          } else if (o.type === 'trash') {
            // Мусор — пуля/ракета уничтожает
            G.addScore(1, true);
            G.effects.emitParticles(o.x, o.y, '#7df07d', 10);
            S.objects.splice(j, 1);
            StyleRank.addStyle(15);
            S.bullets.splice(i, 1);
          }

          // === AoE-взрыв ракеты ===
          if (b.isRocket) {
            G.effects.spawnExplosion(b.x, b.y);
            G.effects.applyRocketBlast(b.x, b.y, b);
          }
          break;
        }
      }
    }

    for (let i = S.reflectedSwords.length - 1; i >= 0; i--) {
      const r = S.reflectedSwords[i];
      r.x += r.vx; r.y += r.vy; r.life -= dt;
      if (r.spin) r.angle += r.spin;

      if (Math.random() < 0.5) {
        S.particles.push({
          x: r.x, y: r.y,
          vx: -r.vx * 0.05, vy: -r.vy * 0.05,
          life: 0.5, color: r.perfect ? '#ffeb3b' : '#ff3344'
        });
      }
      if (r.life <= 0 || r.x < -30 || r.x > W + 30 || r.y < -30 || r.y > H + 30) {
        S.reflectedSwords.splice(i, 1); continue;
      }
            if (S.boss && !S.boss.dying && !S.boss.entering) {
        const d = Math.hypot(S.boss.x - r.x, S.boss.y - r.y);
        if (d < S.boss.r + r.r) {
          if (S.boss.invulnerable) {
            // Отражённый меч врезается и гаснет
            G.effects.emitParticles(r.x, r.y, '#ffffff', 10, 1);
            Sound.bossHit();
            S.reflectedSwords.splice(i, 1);
            continue;
          }
          S.boss.hp -= r.damage;
          Sound.bossHit(); S.boss.flashAlpha = 0.5;
          G.effects.emitParticles(r.x, r.y, r.perfect ? '#ffeb3b' : '#ff3344', 14, 1.3);
          S.reflectedSwords.splice(i, 1);
          StyleRank.addStyle(r.perfect ? 20 : 12);
          if (S.boss.hp <= 0) G.boss.triggerBossDeath();
          continue;
        }
      }
    }
  }

  function useNeroBreaker() {
    if (!isNero()) return false;
    const breaker = NeroAbilities.useBreaker();
    if (!breaker) return false;

    if (breaker.id === 'overture') {
      const radius = breaker.radius;
      const dmg = breaker.damage * S.mods.damageMul;

      if (G.canDamageBoss()) {
        if (Math.hypot(S.boss.x - S.player.x, S.boss.y - S.player.y) < radius + S.boss.r) {
          S.boss.hp -= dmg;
          S.boss.flashAlpha = 0.5;
          G.effects.emitParticles(S.boss.x, S.boss.y, '#7fdcff', 20, 1.8);
          Sound.bossHit();
          StyleRank.addStyle(20);
          if (S.boss.hp <= 0) G.boss.triggerBossDeath();
        }
      }

      for (let i = S.objects.length - 1; i >= 0; i--) {
        const o = S.objects[i];
        if (o.type === 'bonus') continue;
        if (Math.hypot(o.x - S.player.x, o.y - S.player.y) > radius + o.r) continue;

        if (o.type === 'asteroid') {
          o.hp -= breaker.objectDamage * S.mods.damageMul;
          o.hitFlash = 0.15;
          if (o.hp <= 0) {
            G.effects.emitParticles(o.x, o.y, '#ffaa00', 12, 1.5);
            S.objects.splice(i, 1);
            G.addScore(1, true);
            StyleRank.addStyle(10);
          }
        } else if (o.type === 'trash') {
          G.effects.emitParticles(o.x, o.y, '#7df07d', 10);
          S.objects.splice(i, 1);
          G.addScore(1, true);
          StyleRank.addStyle(15);
        }
      }

      for (let i = S.enemyBullets.length - 1; i >= 0; i--) {
        const b = S.enemyBullets[i];
        if (Math.hypot(b.x - S.player.x, b.y - S.player.y) <= radius + b.r) {
          G.effects.emitParticles(b.x, b.y, '#7fdcff', 10, 1.2);
          S.enemyBullets.splice(i, 1);
        }
      }

      G.effects.emitParticles(S.player.x, S.player.y, '#7fdcff', 32, 2.2);
      G.effects.emitParticles(S.player.x, S.player.y, '#ffffff', 18, 2.6);
      Sound.parrySuccess();
    } else if (breaker.id === 'gerbera') {
      G.effects.emitParticles(S.player.x, S.player.y, '#7fdcff', 24, 1.8);
      G.effects.emitParticles(S.player.x, S.player.y, '#b9c8ff', 16, 2.2);
      Sound.parrySuccess();
    } else if (breaker.id === 'punchline') {
      const angle = S.boss
        ? Math.atan2(S.boss.y - S.player.y, S.boss.x - S.player.x)
        : 0;
      const bx = S.player.x + S.player.r * 0.8;
      const by = S.player.y;
      S.bullets.push({
        x: bx, y: by,
        vx: Math.cos(angle) * breaker.speed,
        vy: Math.sin(angle) * breaker.speed,
        life: 3,
        r: breaker.radius,
        damage: breaker.damage * S.mods.damageMul,
        color: breaker.color,
        isRocket: true,
        isPunchLine: true,
        blastRadius: breaker.blastRadius,
        blastDamage: breaker.blastDamage
      });
      G.effects.emitParticles(bx, by, '#9fd8ff', 18, 1.6);
      G.effects.emitParticles(bx, by, '#ffffff', 10, 2);
      Sound.shoot();
    }

    return true;
  }

  return {
    shoot, fireBlueRose, neroSlash, swingSword,
    updateSword, updateBullets, useNeroBreaker
  };
}
