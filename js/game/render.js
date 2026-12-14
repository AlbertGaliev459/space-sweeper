/* ==============================================================
   ОТРИСОВКА СЦЕНЫ
   Фон, объекты, снаряды, эффекты и порядок слоёв.
   ============================================================== */

function createGameRender(G) {
  const S = G.S;
  const { W, H } = G.config;
  const { canvas, ctx } = G;
  const isNero = G.isNero;

  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = W; bgCanvas.height = H;
  const bgCtx = bgCanvas.getContext('2d');
  const bgGrad = bgCtx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#0a0e1a');
  bgGrad.addColorStop(1, '#0e1a2a');
  bgCtx.fillStyle = bgGrad;
  bgCtx.fillRect(0, 0, W, H);
  bgCtx.fillStyle = 'rgba(255,255,255,0.15)';
  for (let i = 0; i < 60; i++) {
    const sx = (i * 137.5) % W;
    const sy = (i * 71.3)  % H;
    bgCtx.fillRect(sx, sy, 1.5, 1.5);
  }

  const auraGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 300);
  auraGrad.addColorStop(0, 'rgba(80, 140, 255, 0.08)');
  auraGrad.addColorStop(1, 'rgba(80, 140, 255, 0)');

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width  = rect.width  * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(
      (dpr * rect.width)  / W, 0,
      0, (dpr * rect.height) / H,
      0, 0
    );
  }

  function draw() {
    ctx.drawImage(bgCanvas, 0, 0, W, H);

    // === ШЛЕЙФ РЫВКА (Trickster) ===
    for (const t of S.dashTrail) {
      ctx.save();
      ctx.globalAlpha = t.life * 0.7;
      ctx.fillStyle = '#7fdcff';
      ctx.shadowColor = '#7fdcff';
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(t.x, t.y, S.player.r * 0.7 * t.life, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (S.boss && !S.boss.dying) {
      ctx.save();
      ctx.translate(S.boss.x, S.boss.y);
      ctx.fillStyle = auraGrad;
      ctx.fillRect(-S.boss.x, -S.boss.y, W, H);
      ctx.restore();
    }

    // === ВСПЫШКА ЭКРАНА при переходе фаз ===
    if (S.boss && S.boss.invulnerable && S.boss.transitionAlpha > 0) {
      // Расширяющееся кольцо от босса
      const ringProgress = 1 - S.boss.transitionAlpha;
      const ringRadius = ringProgress * 400;
      ctx.save();
      ctx.globalAlpha = S.boss.transitionAlpha * 0.8;
      ctx.strokeStyle = '#7fdcff';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#7fdcff';
      ctx.shadowBlur = 25;
      ctx.beginPath();
      ctx.arc(S.boss.x, S.boss.y, ringRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Второе кольцо — с задержкой
      if (ringProgress > 0.2) {
        ctx.globalAlpha = S.boss.transitionAlpha * 0.5;
        ctx.strokeStyle = '#ff3344';
        ctx.beginPath();
        ctx.arc(S.boss.x, S.boss.y, ringRadius * 0.7, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Синяя заливка экрана на пике
      if (ringProgress < 0.3) {
        ctx.globalAlpha = (0.3 - ringProgress) / 0.3 * 0.35;
        ctx.fillStyle = '#7fdcff';
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }

    for (const p of S.engineParticles) {
      ctx.globalAlpha = p.life * 0.7;
      const exhaust = (S.hero.palette && S.hero.palette.exhaust) || ['#ffffff', '#88dfff', '#3a7fc4'];
      const color = p.life > 0.6 ? exhaust[0] : (p.life > 0.3 ? exhaust[1] : exhaust[2]);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const o of S.objects) {
      ctx.save();
      ctx.translate(o.x, o.y);
      if (o.type === 'trash') {
        ctx.fillStyle = '#4caf50';
        ctx.shadowColor = '#4caf50';
        ctx.shadowBlur = 12;
        ctx.fillRect(-o.r, -o.r, o.r * 2, o.r * 2);
            } else if (o.type === 'asteroid') {
        // Цвет зависит от HP
        const hpRatio = o.hp / o.maxHp;
        let baseColor;
        if (hpRatio > 0.66)       baseColor = '#e53935';   // свежий
        else if (hpRatio > 0.33)  baseColor = '#b71c1c';   // потрёпанный
        else                      baseColor = '#7f0000';   // почти разрушен

        // Вспышка при попадании — белым
        if (o.hitFlash > 0) baseColor = '#ffffff';

        ctx.fillStyle = baseColor;
        ctx.shadowColor = '#e53935';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 0, o.r, 0, Math.PI * 2);
        ctx.fill();

        // Трещины по мере урона
        const damageLevel = 1 - hpRatio;
        if (damageLevel > 0.15) {
          ctx.save();
          ctx.strokeStyle = 'rgba(0,0,0,0.55)';
          ctx.lineWidth = 1.5;
          ctx.shadowBlur = 0;

          // Трещина 1 — левая
          if (damageLevel > 0.15) {
            ctx.beginPath();
            ctx.moveTo(-o.r * 0.6, -o.r * 0.2);
            ctx.lineTo(-o.r * 0.15, 0);
            ctx.lineTo(-o.r * 0.4, o.r * 0.5);
            ctx.stroke();
          }
          // Трещина 2 — правая
          if (damageLevel > 0.4) {
            ctx.beginPath();
            ctx.moveTo(o.r * 0.7, -o.r * 0.5);
            ctx.lineTo(o.r * 0.2, 0);
            ctx.lineTo(o.r * 0.5, o.r * 0.6);
            ctx.stroke();
          }
          // Трещина 3 — центральная
          if (damageLevel > 0.7) {
            ctx.beginPath();
            ctx.moveTo(0, -o.r * 0.7);
            ctx.lineTo(-o.r * 0.3, 0);
            ctx.lineTo(o.r * 0.2, o.r * 0.7);
            ctx.stroke();
          }
          ctx.restore();
        }

        // HP-бар — только если астероид уже повреждён
        if (o.hp < o.maxHp) {
          const barW = o.r * 2;
          const barH = 3;
          const barX = -o.r;
          const barY = -o.r - 8;

          // Фон
          ctx.fillStyle = 'rgba(0,0,0,0.6)';
          ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);

          // Заполнение
          const pct = Math.max(0, o.hp / o.maxHp);
          const col = pct > 0.66 ? '#4caf50' : pct > 0.33 ? '#ffd600' : '#e53935';
          ctx.fillStyle = col;
          ctx.fillRect(barX, barY, barW * pct, barH);
        }
      } else if (o.type === 'bonus') {
        const color = o.bonusKind === 'shield' ? '#4aa3ff'
                    : o.bonusKind === 'magnet' ? '#a05cff'
                    : '#ffd600';
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 15;
        ctx.beginPath();
        ctx.moveTo(0, -o.r);
        ctx.lineTo(o.r, 0);
        ctx.lineTo(0, o.r);
        ctx.lineTo(-o.r, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

          // === Отрисовка лазерного луча ===
        // === Отрисовка лазерного луча ===
    if (S.laserBeam) {
      const x2 = W + 100;
      const y2 = S.laserBeam.y1;
      const heatPct = S.laserBeam.heat / 100;
      const ramp = S.laserBeam.ramp;

      // Цвет от голубого до раскаленно-белого
      const coreColor = ramp > 0.7 ? '#ffffff' : (heatPct > 0.5 ? '#ffcc00' : '#ffffff');
      const glowColor = ramp > 0.7 ? '#ff5500' : '#7fdcff';

      ctx.save();
      // Внешнее свечение (толщина зависит от ramp)
      ctx.strokeStyle = glowColor;
      ctx.globalAlpha = 0.3 + ramp * 0.3;
      ctx.lineWidth = 10 + ramp * 25; // От 10 до 35 пикселей
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 20 + ramp * 30;
      ctx.beginPath();
      ctx.moveTo(S.laserBeam.x1, S.laserBeam.y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Средний слой
      ctx.strokeStyle = coreColor;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 4 + ramp * 10; // От 4 до 14 пикселей
      ctx.beginPath();
      ctx.moveTo(S.laserBeam.x1, S.laserBeam.y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Ядро (белое)
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2 + ramp * 2;
      ctx.beginPath();
      ctx.moveTo(S.laserBeam.x1, S.laserBeam.y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Вспышка на конце
      ctx.fillStyle = glowColor;
      ctx.beginPath();
      ctx.arc(S.laserBeam.x1, S.laserBeam.y1, 8 + ramp * 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

        for (const b of S.bullets) {
      ctx.save();
      ctx.translate(b.x, b.y);
      const col = b.color || '#ffeb3b';
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 12;
      ctx.beginPath();

      if (b.isPunchLine) {
        ctx.rotate(Math.atan2(b.vy, b.vx));
        ctx.fillStyle = b.color || '#9fd8ff';
        ctx.beginPath();
        ctx.rect(-b.r, -b.r * 0.8, b.r * 1.7, b.r * 1.6);
        ctx.fill();
        ctx.strokeStyle = '#e8f0ff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = '#35507a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(b.r * 0.2, -b.r * 0.8);
        ctx.lineTo(b.r * 0.2, b.r * 0.8);
        ctx.moveTo(b.r * 0.6, -b.r * 0.8);
        ctx.lineTo(b.r * 0.6, b.r * 0.8);
        ctx.stroke();
        ctx.fillStyle = '#8e1f2f';
        ctx.fillRect(-b.r * 1.3, -b.r * 0.55, b.r * 0.35, b.r * 1.1);
      } else if (b.isRocket) {
        ctx.ellipse(0, 0, b.r * 1.5, b.r * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-b.r, -b.r * 0.5);
        ctx.lineTo(-b.r * 2, 0);
        ctx.lineTo(-b.r, b.r * 0.5);
        ctx.fill();
      } else {
        ctx.arc(0, 0, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.arc(-b.vx * 1.5, -b.vy * 1.5, b.r * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    for (const b of S.enemyBullets) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate((b.angle || 0) + Math.PI / 2);
      ctx.shadowColor = '#7fdcff';
      ctx.shadowBlur = 20;
      ctx.fillStyle = '#cceaff';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo( 3, 0);
      ctx.lineTo(0, 10);
      ctx.lineTo(-3, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4aa3ff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#333';
      ctx.fillRect(-1.5, 10, 3, 3);
      ctx.restore();
    }

    for (const r of S.reflectedSwords) {
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(r.angle + Math.PI / 2);
      const color = r.perfect ? '#ffeb3b' : '#ff3344';
      ctx.shadowColor = color;
      ctx.shadowBlur = 25;
      ctx.fillStyle = r.perfect ? '#fffbe0' : '#ffe0d0';
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo( 4, 0);
      ctx.lineTo(0, 12);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#333';
      ctx.fillRect(-2, 12, 4, 4);
      ctx.restore();
    }

    for (const p of S.particles) {
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    G.renderEntities.drawVergil();

    G.renderEntities.drawBossBar();

    G.renderEntities.drawPlayerShip();

    if (S.swordActive) G.renderEntities.drawSwordDE1();
    if (isNero()) G.renderEntities.drawNeroEffects();

    if (S.magnetTime > 0) {
      ctx.save();
      ctx.translate(S.player.x, S.player.y);
      ctx.strokeStyle = `rgba(160,92,255,${0.3 + 0.2 * Math.sin(Date.now() / 150)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 150, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const q of S.bossQuotes) {
      const alpha = Math.min(1, q.life);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 18px "Courier New", monospace';
      ctx.fillStyle = q.color;
      ctx.shadowColor = q.color;
      ctx.shadowBlur = 15;
      ctx.textAlign = 'center';
      ctx.fillText(q.text, W / 2, H / 2 - 40);
      ctx.restore();
    }
    // === ТЕКСТ «PHASE II / III» при переходе ===
    if (S.boss && S.boss.transitionLabel && S.boss.transitionAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = S.boss.transitionAlpha;

      // Пульсирующий размер
      const scale = 1 + (1 - S.boss.transitionAlpha) * 0.3;
      ctx.font = `bold ${28 * scale}px "Impact", "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Тень/свечение
      ctx.shadowColor = '#ff3344';
      ctx.shadowBlur = 25;
      ctx.fillStyle = '#ff3344';
      ctx.fillText(S.boss.transitionLabel, W / 2, H / 2);

      // Второй слой — белый обвод
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.strokeText(S.boss.transitionLabel, W / 2, H / 2);

      ctx.restore();
    }
    if (Joystick.state.active) {
      const j = Joystick.state;
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(j.baseX, j.baseY, j.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#7df07d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(j.baseX, j.baseY, j.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = '#7df07d';
      ctx.beginPath();
      ctx.arc(j.knobX, j.knobY, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(j.knobX, j.knobY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  return { resizeCanvas, draw };
}
