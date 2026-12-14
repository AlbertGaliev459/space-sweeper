/* ==============================================================
   БОСС И ЕГО АТАКИ
   Появление Vergil, фазы, приёмы и вражеские снаряды.
   ============================================================== */

function createGameBoss(G) {
  const S = G.S;
  const { W, H, BOSS_SCORE_TRIGGER, BOSS_SCORE_REPEAT, BOSS_BASE_HP, BOSS_HP_STEP } = G.config;
  const isNero = G.isNero;

  function spawnBoss() {
    const bossIndex = Math.floor((S.score - BOSS_SCORE_TRIGGER) / BOSS_SCORE_REPEAT);
    const hp = BOSS_BASE_HP + bossIndex * BOSS_HP_STEP;

    S.boss = {
      x: W + 80, y: H / 2, r: 45,
      hp, maxHp: hp, vx: -1.5, targetX: W - 130,
      entering: true, bobTime: 0, phase: 1,
      stateTimer: 0, state: 'idle', shootTimer: 1.0,
      teleportAlpha: 1, slashDir: 0,
      attackDelay: 0, judgementTimer: 0,
      flashAlpha: 0, dying: false, deathTimer: 1.5,
      phaseTransition: 0,          // таймер анимации (0 = нет перехода)
      phaseTransitionMax: 0.6,     // сколько длится неуязвимость и вспышка
      invulnerable: false,         // флаг неуязвимости
      transitionLabel: '',         // текст «PHASE II»
      transitionAlpha: 0           // прозрачность текста
    };
    S.bossNextTrigger = S.score + BOSS_SCORE_REPEAT;

    S.bossQuotes.push({
      text: 'You are not worthy as my opponent',
      life: 2.2, color: '#7fdcff'
    });

    Sound.vergilAppear();

    // Rebellion появляется только у Данте. У Неро Red Queen доступен всегда.
    if (!isNero()) {
      S.swordActive = true;
      S.swordSwingTimer = 0; S.swordCooldown = 0; S.swordVulnerable = 0;
      S.swordFlashAlpha = 0.8;
      Sound.swordSummon();
      G.effects.emitParticles(S.player.x, S.player.y, '#ff3344', 20, 1.5);
      G.effects.emitParticles(S.player.x, S.player.y, '#ffffff', 12, 1.8);
      document.getElementById('parryBtn').classList.add('visible');
    }

    S.bossQuotes.push({
      text: S.hero.battleQuote || S.hero.name,
      life: 1.5, color: '#ff3344'
    });
  }

  function triggerBossDeath() {
    if (!S.boss) return;
    S.boss.dying = true; S.boss.deathTimer = 1.5;
    Sound.vergilDeath();
    G.effects.emitParticles(S.boss.x, S.boss.y, '#7fdcff', 40, 2);
    G.effects.emitParticles(S.boss.x, S.boss.y, '#ffffff', 30, 2.5);
    const bonus = Math.round(25 * StyleRank.getMultiplier());
    G.addScore(bonus, false);
    StyleRank.addStyle(200);
  }

  function spawnBlueSword(x, y, angle, speed = 4.5) {
    S.enemyBullets.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 4, r: 6, type: 'vergilSword',
      angle, spin: 0.15
    });
  }

  function performSpiralSwords() {
    if (!S.boss) return;
    const angleToPlayer = Math.atan2(S.player.y - S.boss.y, S.player.x - S.boss.x);
    for (let k = -2; k <= 2; k++) {
      spawnBlueSword(S.boss.x - S.boss.r * 0.3, S.boss.y, angleToPlayer + k * 0.22, 4.5);
    }
    Sound.vergilSlash();
  }

  function performJudgementCut() {
    if (!S.boss) return;
    const nx = Math.max(80, Math.min(W - 80, S.player.x + (Math.random() > 0.5 ? 120 : -120)));
    const ny = Math.max(60, Math.min(H - 60, S.player.y + (Math.random() - 0.5) * 100));
    G.effects.emitParticles(S.boss.x, S.boss.y, '#7fdcff', 20, 1.5);
    Sound.vergilTeleport();

    S.boss.x = nx; S.boss.y = ny; S.boss.teleportAlpha = 0;
    S.boss.judgementTimer = 0.12;
  }

  function fireJudgementBurst() {
    if (!S.boss || S.boss.dying) return;
    for (let k = 0; k < 8; k++) {
      spawnBlueSword(S.boss.x, S.boss.y, (Math.PI * 2 / 8) * k, 3.5);
    }
    Sound.vergilJudgement();
    G.effects.emitParticles(S.boss.x, S.boss.y, '#7fdcff', 15, 1.2);
  }

  function performRapidSlash() {
    if (!S.boss) return;
    S.boss.slashDir = Math.random() > 0.5 ? 1 : -1;
    Sound.vergilSlash();
    G.effects.emitParticles(S.boss.x, S.boss.y, '#7fdcff', 20, 1.5);
    for (let k = -1; k <= 1; k++) {
      spawnBlueSword(
        S.boss.x, S.boss.y,
        S.boss.slashDir > 0 ? k * 0.3 : Math.PI + k * 0.3,
        5.5
      );
    }
  }

  function performPunish() {
    if (!S.boss) return;
    const angle = Math.atan2(S.player.y - S.boss.y, S.player.x - S.boss.x);
    for (let k = -1; k <= 1; k++) {
      spawnBlueSword(S.boss.x, S.boss.y, angle + k * 0.12, 6.5);
    }
    Sound.vergilJudgement();
    S.bossQuotes.push({ text: 'Pathetic.', life: 1.2, color: '#7fdcff' });
  }

  function updateBoss(dt) {
    if (!S.boss) return;
    S.boss.bobTime += dt;

    if (S.boss.flashAlpha > 0) S.boss.flashAlpha -= dt * 2;
    if (S.boss.teleportAlpha < 1) {
      S.boss.teleportAlpha = Math.min(1, S.boss.teleportAlpha + dt * 6);
    }

    if (S.boss.entering) {
      S.boss.x += S.boss.vx;
      if (S.boss.x <= S.boss.targetX) {
        S.boss.x = S.boss.targetX;
        S.boss.entering = false;
        S.boss.state = 'idle';
        S.boss.stateTimer = 1.5;
      }
      return;
    }

    if (S.boss.dying) {
      S.boss.deathTimer -= dt;
      if (Math.random() < 0.6) {
        G.effects.emitParticles(
          S.boss.x + (Math.random() - 0.5) * S.boss.r * 1.6,
          S.boss.y + (Math.random() - 0.5) * S.boss.r * 1.6,
          '#7fdcff', 3, 1.5
        );
      }
      if (S.boss.deathTimer <= 0) {
        G.effects.emitParticles(S.boss.x, S.boss.y, '#ffffff', 25, 2);
        S.bossQuotes.push({
          text: "You can't handle this power",
          life: 2.5, color: '#7fdcff'
        });
        S.boss = null;
        if (S.hero.id === 'dante') {
          S.swordActive = false;
          document.getElementById('parryBtn').classList.remove('visible');
        }
      }
      return;
    }

        const hpPct = S.boss.hp / S.boss.maxHp;
    const newPhase = hpPct < 0.33 ? 3 : (hpPct < 0.66 ? 2 : 1);

    // === Обнаружение перехода фазы ===
    if (newPhase !== S.boss.phase && S.boss.phaseTransition <= 0) {
      S.boss.phase = newPhase;
      S.boss.phaseTransition = S.boss.phaseTransitionMax;
      S.boss.invulnerable = true;
      S.boss.transitionLabel =
        newPhase === 2 ? 'P H A S E   I I' :
        newPhase === 3 ? 'P H A S E   I I I' : '';
      S.boss.transitionAlpha = 1;

      // Рёв + визуал
      Sound.vergilPhaseRoar();
      G.effects.emitParticles(S.boss.x, S.boss.y, '#7fdcff', 30, 2);
      G.effects.emitParticles(S.boss.x, S.boss.y, '#ffffff', 20, 2.5);

      // Тряска: рисуем «вспышку» через quotes (переиспользуем систему реплик)
      S.bossQuotes.push({
        text: newPhase === 3 ? 'NOW YOU DIE' : 'NOT BAD',
        life: 1.0,
        color: '#ff3344'
      });
    }

    // === Обновление перехода ===
    if (S.boss.phaseTransition > 0) {
      S.boss.phaseTransition -= dt;
      S.boss.transitionAlpha = Math.max(0, S.boss.phaseTransition / S.boss.phaseTransitionMax);

      // Пульсирующая аура во время перехода
      if (Math.random() < 0.5) {
        G.effects.emitParticles(
          S.boss.x + (Math.random() - 0.5) * S.boss.r * 1.5,
          S.boss.y + (Math.random() - 0.5) * S.boss.r * 1.5,
          Math.random() < 0.5 ? '#7fdcff' : '#ffffff',
          2, 1.5
        );
      }

      if (S.boss.phaseTransition <= 0) {
        S.boss.invulnerable = false;
        S.boss.transitionAlpha = 0;
        S.boss.transitionLabel = '';
      }
    }

    S.boss.y = H / 2 + Math.sin(S.boss.bobTime * 1.2) * 40;
    S.boss.stateTimer -= dt;

    if (S.boss.judgementTimer > 0) {
      S.boss.judgementTimer -= dt;
      if (S.boss.judgementTimer <= 0) {
        S.boss.judgementTimer = 0;
        fireJudgementBurst();
      }
    }

    // Отложенные атаки босса — в игровом времени, а не через setTimeout.
    if (S.boss.attackDelay > 0) {
      S.boss.attackDelay -= dt;
      if (S.boss.attackDelay <= 0) {
        S.boss.attackDelay = 0;
        if (S.boss.state === 'spiral') {
          performSpiralSwords();
        } else if (S.boss.state === 'judgement') {
          performJudgementCut();
        } else if (S.boss.state === 'slash') {
          performRapidSlash();
        }
      }
    }

    if (S.swordCooldown > 0.2 && Math.random() < 0.02 && S.boss.state === 'idle') {
      performPunish();
      S.boss.shootTimer = 1.5;
    }

    S.boss.shootTimer -= dt;
    if (S.boss.state === 'idle' && S.boss.shootTimer <= 0 && S.boss.stateTimer > 0.4) {
      const angleToPlayer = Math.atan2(S.player.y - S.boss.y, S.player.x - S.boss.x);
      spawnBlueSword(S.boss.x - S.boss.r * 0.4, S.boss.y, angleToPlayer, 4);
      Sound.vergilSlash();
      S.boss.shootTimer = S.boss.phase === 3 ? 0.5 : S.boss.phase === 2 ? 0.7 : 1.0;
    }

    if (S.boss.stateTimer <= 0 && S.boss.state === 'idle') {
      const roll = Math.random();
      if (S.boss.phase === 1) {
        S.boss.state = roll < 0.6 ? 'spiral' : 'idle';
      } else if (S.boss.phase === 2) {
        S.boss.state = roll < 0.4 ? 'spiral' : roll < 0.75 ? 'slash' : 'idle';
      } else {
        S.boss.state = roll < 0.3 ? 'spiral'
                   : roll < 0.55 ? 'judgement'
                   : roll < 0.8  ? 'slash' : 'idle';
      }
      S.boss.stateTimer = S.boss.phase === 3 ? 1.2 : S.boss.phase === 2 ? 1.6 : 2.0;

      if (S.boss.state === 'spiral' || S.boss.state === 'judgement' || S.boss.state === 'slash') {
        S.boss.attackDelay = 0.2;
      }
    }
    if (S.boss.stateTimer <= 0 && S.boss.state !== 'idle') {
      S.boss.state = 'idle';
      S.boss.stateTimer = S.boss.phase === 3 ? 0.8 : S.boss.phase === 2 ? 1.2 : 1.6;
    }
  }

  function updateEnemyBullets(dt) {
    for (let i = S.enemyBullets.length - 1; i >= 0; i--) {
      const b = S.enemyBullets[i];
      b.x += b.vx; b.y += b.vy; b.life -= dt;
      if (b.spin) b.angle = (b.angle || 0) + b.spin;

      if (b.life <= 0 || b.x < -30 || b.x > W + 30 || b.y < -30 || b.y > H + 30) {
        S.enemyBullets.splice(i, 1); continue;
      }
            const d = Math.hypot(S.player.x - b.x, S.player.y - b.y);
      if (d < S.player.r + b.r) {
        if (S.dashInvulnerable > 0) {
          // Trickster-рывок: пуля пролетает сквозь, оставляя искры
          G.effects.emitParticles(b.x, b.y, '#7fdcff', 8, 1.2);
        } else if (isNero() && NeroAbilities.isGerberaActive()) {
          // Gerbera: энергетический щит гасит снаряд
          G.effects.emitParticles(b.x, b.y, '#7fdcff', 12, 1.2);
          Sound.parrySuccess();
        } else if (S.shieldTime > 0) {
          G.effects.emitParticles(b.x, b.y, '#4aa3ff', 10);
        } else {
          S.lives--;
          Sound.hit();
          G.effects.emitParticles(S.player.x, S.player.y, '#ff5555', 20);
          G.updateLivesUI();
          G.effects.triggerDamageFlash();
          StyleRank.breakCombo();
          if (S.lives <= 0) { G.endGame(); return; }
        }
        S.enemyBullets.splice(i, 1);
      }
    }
  }

  function updateBossQuotes(dt) {
    for (let i = S.bossQuotes.length - 1; i >= 0; i--) {
      S.bossQuotes[i].life -= dt;
      if (S.bossQuotes[i].life <= 0) S.bossQuotes.splice(i, 1);
    }
  }

  return {
    spawnBoss, triggerBossDeath, spawnBlueSword, performSpiralSwords,
    performJudgementCut, performRapidSlash, performPunish,
    updateBoss, updateEnemyBullets, updateBossQuotes
  };
}
