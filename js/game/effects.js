/* ==============================================================
   ЭФФЕКТЫ И ОБЩИЕ БОЕВЫЕ ХЕЛПЕРЫ
   Частицы, взрывы, AoE-урон и вспышка урона.
   ============================================================== */

function createGameEffects(G) {
  const S = G.S;

  /* --- Ракетница: взрыв + AoE-урон --- */
  function spawnExplosion(x, y) {
    emitParticles(x, y, '#ffaa00', 18, 2);
    emitParticles(x, y, '#ff3344', 12, 1.8);
    emitParticles(x, y, '#ffffff', 10, 2.2);
    emitParticles(x, y, '#7fdcff', 6, 1.5);
    Sound.bossHit();
  }

  function applyRocketBlast(x, y, source) {
    const radius = (source && source.blastRadius) || 50;
    const dmg = ((source && source.blastDamage) || 6) * S.mods.damageMul;

    // Босс — если в радиусе
    if (G.canDamageBoss()) {
      const d = Math.hypot(S.boss.x - x, S.boss.y - y);
      if (d < radius + S.boss.r) {
        S.boss.hp -= dmg;
        S.boss.flashAlpha = 0.5;
        emitParticles(S.boss.x, S.boss.y, '#ffaa00', 10, 1.5);
        StyleRank.addStyle(10);
        if (S.boss.hp <= 0) G.boss.triggerBossDeath();
      }
    }

    // Астероиды/мусор в радиусе
    for (let j = S.objects.length - 1; j >= 0; j--) {
      const o = S.objects[j];
      const d = Math.hypot(o.x - x, o.y - y);
      if (d > radius + o.r) continue;

      if (o.type === 'asteroid') {
        o.hp -= dmg;
        o.hitFlash = 0.15;
        emitParticles(o.x, o.y, '#e53935', 6, 1.2);
        if (o.hp <= 0) {
          emitParticles(o.x, o.y, '#ffaa00', 10, 1.5);
          S.objects.splice(j, 1);
          G.addScore(1, true);
          StyleRank.addStyle(10);
        }
      } else if (o.type === 'trash') {
        emitParticles(o.x, o.y, '#7df07d', 8);
        S.objects.splice(j, 1);
        G.addScore(1, true);
        StyleRank.addStyle(10);
      }
    }
  }

  function emitParticles(x, y, color, count = 8, speedMul = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (1 + Math.random() * 3) * speedMul;
      S.particles.push({
        x, y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: 1, color
      });
    }
  }

  function emitEngineParticle() {
    const back = -S.player.r * 0.9;
    const cosT = Math.cos(S.player.tilt);
    const sinT = Math.sin(S.player.tilt);
    const px = S.player.x + back * cosT;
    const py = S.player.y + back * sinT;
    S.engineParticles.push({
      x: px, y: py,
      vx: -S.player.vx * 0.3 + (Math.random() - 0.5) * 0.8,
      vy: -S.player.vy * 0.3 + (Math.random() - 0.5) * 0.8,
      life: 1, size: 2 + Math.random() * 2
    });
  }

  function triggerDamageFlash() {
    const el = document.getElementById('damageFlash');
    if (!el) return;
    el.classList.add('active');
    setTimeout(() => el.classList.remove('active'), 120);
  }

  function updateParticles(dt) {
    for (let i = S.particles.length - 1; i >= 0; i--) {
      const p = S.particles[i];
      p.x += p.vx; p.y += p.vy;
      p.vx *= 0.95; p.vy *= 0.95;
      p.life -= dt * 2;
      if (p.life <= 0) S.particles.splice(i, 1);
    }
    for (let i = S.engineParticles.length - 1; i >= 0; i--) {
      const p = S.engineParticles[i];
      p.x += p.vx; p.y += p.vy;
      p.vx *= 0.94; p.vy *= 0.94;
      p.life -= dt * 1.8;
      if (p.life <= 0) S.engineParticles.splice(i, 1);
    }
  }

  return {
    spawnExplosion,
    applyRocketBlast,
    emitParticles,
    emitEngineParticle,
    triggerDamageFlash,
    updateParticles
  };
}
