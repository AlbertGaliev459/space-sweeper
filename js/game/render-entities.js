/* ==============================================================
   ОТРИСОВКА СУЩНОСТЕЙ
   Босс, полоса его HP, корабль игрока, меч и эффекты Неро.
   ============================================================== */

function createGameRenderEntities(G) {
  const S = G.S;
  const { W, H } = G.config;
  const { ctx } = G;
  const isNero = G.isNero;

  const bossBodyGrad = ctx.createLinearGradient(0, -45, 0, 45);
  bossBodyGrad.addColorStop(0, '#2a4a7a');
  bossBodyGrad.addColorStop(1, '#101828');

  const bossHpGrad = ctx.createLinearGradient(W / 2 - 120, 0, W / 2 + 120, 0);
  bossHpGrad.addColorStop(0, '#3a7fc4');
  bossHpGrad.addColorStop(0.5, '#7fdcff');
  bossHpGrad.addColorStop(1, '#4aa3ff');

  function drawVergil() {
    if (!S.boss) return;
    ctx.save();
    ctx.translate(S.boss.x, S.boss.y);

    const alpha = S.boss.teleportAlpha;
    ctx.globalAlpha = alpha;

    // Во время перехода — босс пульсирует
    let shadowColor = '#7fdcff';
    let shadowBlur  = 30;
    if (S.boss.invulnerable) {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 60);
      shadowColor = pulse > 0.5 ? '#ffffff' : '#ff3344';
      shadowBlur  = 40 + pulse * 30;
    }
    ctx.shadowColor = shadowColor;
    ctx.shadowBlur  = shadowBlur;

    ctx.fillStyle = S.boss.dying ? 'rgba(20,30,60,0.6)' : 'rgba(15,25,50,0.85)';
    ctx.beginPath();
    ctx.moveTo(-S.boss.r * 0.6, -S.boss.r * 0.4);
    ctx.lineTo(-S.boss.r * 1.4,  S.boss.r * 1.2);
    ctx.lineTo(-S.boss.r * 0.4,  S.boss.r * 0.7);
    ctx.lineTo( 0,             S.boss.r * 1.4);
    ctx.lineTo( S.boss.r * 0.4,  S.boss.r * 0.7);
    ctx.lineTo( S.boss.r * 1.4,  S.boss.r * 1.2);
    ctx.lineTo( S.boss.r * 0.6, -S.boss.r * 0.4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = bossBodyGrad;
    ctx.strokeStyle = '#7fdcff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-S.boss.r * 0.7,  0);
    ctx.lineTo(-S.boss.r * 0.5, -S.boss.r * 0.85);
    ctx.lineTo( S.boss.r * 0.5, -S.boss.r * 0.95);
    ctx.lineTo( S.boss.r * 0.85, -S.boss.r * 0.3);
    ctx.lineTo( S.boss.r * 0.85,  S.boss.r * 0.35);
    ctx.lineTo( S.boss.r * 0.5,   S.boss.r * 0.95);
    ctx.lineTo(-S.boss.r * 0.5,   S.boss.r * 0.85);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#3a5a8a';
    ctx.beginPath();
    ctx.ellipse(-S.boss.r * 0.5, -S.boss.r * 0.4, S.boss.r * 0.25, S.boss.r * 0.15, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse( S.boss.r * 0.5, -S.boss.r * 0.4, S.boss.r * 0.25, S.boss.r * 0.15,  0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath();
    ctx.arc(0, -S.boss.r * 0.6, S.boss.r * 0.22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7fdcff';
    ctx.shadowColor = '#7fdcff';
    ctx.shadowBlur = 15;
    ctx.beginPath();
    ctx.arc(-S.boss.r * 0.08, -S.boss.r * 0.62, 2.5, 0, Math.PI * 2);
    ctx.arc( S.boss.r * 0.08, -S.boss.r * 0.62, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 20;
    ctx.strokeStyle = '#7fdcff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-S.boss.r * 0.9, -S.boss.r * 0.3);
    ctx.lineTo(-S.boss.r * 1.5,  S.boss.r * 0.9);
    ctx.stroke();

    ctx.strokeStyle = '#222';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-S.boss.r * 0.9, -S.boss.r * 0.3);
    ctx.lineTo(-S.boss.r * 0.7, -S.boss.r * 0.5);
    ctx.stroke();

    if (S.boss.flashAlpha > 0) {
      ctx.globalAlpha = S.boss.flashAlpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, S.boss.r * 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha;
    }
    ctx.restore();
  }

  function drawBossBar() {
    if (S.boss && !S.boss.dying && !S.boss.entering) {
      const barW = 240, barH = 12;
      const barX = W / 2 - barW / 2, barY = 20;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(barX - 3, barY - 3, barW + 6, barH + 6);
      ctx.fillStyle = '#0a1a3a';
      ctx.fillRect(barX, barY, barW, barH);
      const pct = S.boss.hp / S.boss.maxHp;
      ctx.fillStyle = bossHpGrad;
      ctx.fillRect(barX, barY, barW * pct, barH);
      ctx.strokeStyle = '#7fdcff';
      ctx.lineWidth = 1.5;
      ctx.shadowColor = '#7fdcff';
      ctx.shadowBlur = 8;
      ctx.strokeRect(barX, barY, barW, barH);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#7fdcff';
      ctx.font = 'bold 13px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#7fdcff';
      ctx.shadowBlur = 10;
      ctx.fillText('V E R G I L', W / 2, barY - 8);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#cceaff';
      ctx.font = 'bold 11px "Courier New", monospace';
      ctx.fillText(S.boss.hp + ' / ' + S.boss.maxHp, W / 2, barY + barH + 14);
      ctx.textAlign = 'left';
    }
  }

  function drawPlayerShip() {
    const pal = S.hero.palette || {};
    ctx.save();
    ctx.translate(S.player.x, S.player.y);
    ctx.rotate(S.player.tilt);

    // === Аура Trickster во время неуязвимости ===
    if (S.dashInvulnerable > 0) {
      const dashPulse = 0.5 + 0.5 * Math.sin(performance.now() / 50);
      ctx.strokeStyle = pal.dash || '#7fdcff';
      ctx.globalAlpha = 0.6 + dashPulse * 0.4;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = pal.dash || '#7fdcff';
      ctx.shadowBlur = 25;
      ctx.beginPath();
      ctx.arc(0, 0, S.player.r + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    }

    if (S.shieldTime > 0) {
      ctx.strokeStyle = 'rgba(74,163,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, S.player.r + 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    const vulnerable = S.swordVulnerable > 0;
    ctx.fillStyle = vulnerable
      ? (pal.hullVulnerable || '#f0f0f0')
      : (pal.hull || '#f5f5f5');

    // Мерцание во время неуязвимости — синий/белый
    if (S.dashInvulnerable > 0 && Math.floor(performance.now() / 60) % 2 === 0) {
      ctx.fillStyle = pal.hullShimmer || '#a8e8ff';
    } else if (vulnerable && Math.floor(performance.now() / 100) % 2 === 0) {
      ctx.fillStyle = pal.hullHurt || '#ffaaaa';
    }

    ctx.shadowColor = S.dashInvulnerable > 0
      ? (pal.dash || '#7fdcff')
      : (S.swordActive
        ? (pal.auraSword || '#ff3344')
        : (pal.auraIdle || '#7df07d'));
    ctx.shadowBlur = S.dashInvulnerable > 0
      ? 30
      : (S.swordActive ? 22 : 15);
    ctx.beginPath();
    ctx.moveTo( S.player.r, 0);
    ctx.lineTo(-S.player.r * 0.7, -S.player.r * 0.8);
    ctx.lineTo(-S.player.r * 0.4,  0);
    ctx.lineTo(-S.player.r * 0.7,  S.player.r * 0.8);
    ctx.closePath();
    ctx.fill();

    // Внутренняя вставка-подкладка (например, красная у Неро)
    if (pal.lining) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = pal.lining;
      ctx.beginPath();
      ctx.moveTo( S.player.r * 0.45, 0);
      ctx.lineTo(-S.player.r * 0.28, -S.player.r * 0.46);
      ctx.lineTo(-S.player.r * 0.22, 0);
      ctx.lineTo(-S.player.r * 0.28,  S.player.r * 0.46);
      ctx.closePath();
      ctx.fill();
    }

    if (!S.swordActive) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = pal.cannon || '#888';
      ctx.fillRect(S.player.r * 0.3, -3, S.player.r * 0.8, 6);
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = pal.core || 'rgba(120, 200, 255, 0.9)';
    ctx.beginPath();
    ctx.arc(S.player.r * 0.15, 0, S.player.r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    if (pal.eye) {
      ctx.fillStyle = pal.eye;
      ctx.beginPath();
      ctx.arc(S.player.r * 0.2, 0, S.player.r * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSwordDE1() {
    ctx.save();
    ctx.translate(S.player.x, S.player.y);

    const isSwinging = S.swordSwingTimer > 0;
    const isVulnerable = S.swordVulnerable > 0;
    const swingProgress = isSwinging
      ? 1 - (S.swordSwingTimer / G.config.SWORD_DURATION) : 0;

    let swordAngle;
    if (isSwinging) swordAngle = S.swordSwingStart + swingProgress * Math.PI * 2;
    else swordAngle = -Math.PI * 0.15;

    const holdRadius = isSwinging ? G.config.SWORD_RADIUS * 0.85 : S.player.r + 8;
    const handX = Math.cos(swordAngle) * holdRadius;
    const handY = Math.sin(swordAngle) * holdRadius;
    const bladeDir = swordAngle + Math.PI * 0.15;

    if (isSwinging) {
      const waveAlpha = Math.max(0, 1 - swingProgress * 1.2);
      ctx.globalAlpha = waveAlpha * 0.6;
      ctx.strokeStyle = '#ff3344';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ff3344';
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(0, 0, G.config.SWORD_RADIUS * (0.8 + swingProgress * 0.4), 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = waveAlpha * 0.15;
      ctx.fillStyle = '#ff3344';
      ctx.beginPath();
      ctx.arc(0, 0, G.config.SWORD_RADIUS, 0, Math.PI * 2);
      ctx.fill();
    } else if (isVulnerable) {
      ctx.globalAlpha = 0.15;
      ctx.strokeStyle = '#666';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, G.config.SWORD_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (S.parryPulse > 0) {
      ctx.globalAlpha = S.parryPulse * 0.7;
      ctx.strokeStyle = '#ffeb3b';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#ffeb3b';
      ctx.shadowBlur = 25;
      ctx.beginPath();
      ctx.arc(0, 0, G.config.SWORD_RADIUS * (1 + (1 - S.parryPulse) * 0.5), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(bladeDir);

    const bladeColor = isSwinging ? '#ffffff' : (isVulnerable ? '#888' : '#e8e8e8');
    ctx.shadowColor = isSwinging ? '#ffeb3b' : (isVulnerable ? '#333' : '#ff3344');
    ctx.shadowBlur = isSwinging ? 25 : (isVulnerable ? 5 : 15);

    ctx.fillStyle = bladeColor;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo( 3.5, 0);
    ctx.lineTo(0, 6);
    ctx.lineTo(-3.5, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = isVulnerable ? '#666' : '#ff3344';
    ctx.fillRect(-0.8, -20, 1.6, 24);

    ctx.strokeStyle = isSwinging ? '#ffeb3b' : (isVulnerable ? '#555' : '#ff3344');
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo( 3.5, 0);
    ctx.lineTo(-3.5, 0);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#222';
    ctx.fillRect(-6, 0, 12, 3);

    ctx.fillStyle = '#444';
    ctx.fillRect(-2, 3, 4, 8);

    ctx.fillStyle = isVulnerable ? '#666' : '#ff3344';
    ctx.beginPath();
    ctx.arc(0, 12, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();

    if (S.swordFlashAlpha > 0) {
      ctx.globalAlpha = S.swordFlashAlpha * 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(S.player.x, S.player.y, S.player.r * 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawNeroEffects() {
    if (!isNero() || typeof NeroAbilities === 'undefined') return;

    const st = NeroAbilities.getHudState();
    const pal = S.hero.palette || {};
    const now = performance.now();

    // Заряженный Exceed: огненная аура вокруг корабля
    if (st.exceed > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(now / (170 + 40 * st.exceed));
      ctx.save();
      ctx.translate(S.player.x, S.player.y);
      ctx.strokeStyle = st.exceed >= 3
        ? 'rgba(255, 179, 71, 0.75)'
        : 'rgba(255, 90, 70, 0.6)';
      ctx.lineWidth = 1.5 + st.exceed * 0.4;
      ctx.shadowColor = st.exceed >= 3 ? '#ffb347' : '#ff3344';
      ctx.shadowBlur = 12 + st.exceed * 5;
      ctx.beginPath();
      ctx.arc(0, 0, S.player.r + 6 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Заряд Blue Rose
    if (st.blueCharging) {
      const shot = st.blueChargeLevel > 0
        ? NeroCharacter.blueRose.chargeLevels[st.blueChargeLevel - 1]
        : null;
      const color = shot ? shot.color : '#9fd8ff';
      const ratio = st.blueChargeMax > 0
        ? Math.min(1, st.blueCharge / st.blueChargeMax) : 0;

      ctx.save();
      ctx.translate(S.player.x, S.player.y);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.45 + ratio * 0.4;
      ctx.lineWidth = 1.5 + ratio * 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10 + ratio * 15;
      ctx.beginPath();
      ctx.arc(0, 0, S.player.r + 12 + ratio * 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Взмах Red Queen
    if (st.slashTimer > 0) {
      const duration = Math.max(0.001, st.slashDuration);
      const progress = 1 - st.slashTimer / duration;
      const start = -Math.PI * 0.85;
      const sweep = Math.PI * 1.7;
      const color = st.slashLevel > 0 ? '#ffb347' : '#ff3344';

      ctx.save();
      ctx.translate(S.player.x, S.player.y);
      ctx.rotate(S.player.tilt);
      ctx.lineCap = 'round';
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 20 + st.slashLevel * 6;
      ctx.globalAlpha = Math.max(0, 1 - progress * 0.7) * 0.9;
      ctx.lineWidth = 8 + st.slashLevel * 2;
      ctx.beginPath();
      ctx.arc(0, 0, st.slashLevel > 0 ? 72 : 62,
        start + sweep * progress * 0.55, start + sweep * progress);
      ctx.stroke();

      ctx.strokeStyle = st.slashLevel > 0 ? '#fff6d6' : '#ffd7d7';
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = Math.max(0, 1 - progress) * 0.9;
      ctx.beginPath();
      ctx.arc(0, 0, st.slashLevel > 0 ? 66 : 56,
        start + sweep * progress * 0.55, start + sweep * progress);
      ctx.stroke();
      ctx.restore();
    }

    // Щит Gerbera
    if (st.gerberaTime > 0) {
      const shieldColor = pal.eye || '#7fdcff';
      const pulse = 0.5 + 0.5 * Math.sin(now / 70);

      ctx.save();
      ctx.translate(S.player.x, S.player.y);
      ctx.strokeStyle = `rgba(127,220,255,${0.55 + pulse * 0.3})`;
      ctx.lineWidth = 3;
      ctx.shadowColor = shieldColor;
      ctx.shadowBlur = 25;
      ctx.beginPath();
      ctx.arc(0, 0, S.player.r + 22 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.12 + pulse * 0.08;
      ctx.fillStyle = shieldColor;
      ctx.beginPath();
      ctx.arc(0, 0, S.player.r + 22 + pulse * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  return { drawVergil, drawBossBar, drawPlayerShip, drawSwordDE1, drawNeroEffects };
}
