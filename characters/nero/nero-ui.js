/* ==============================================================
   НЕРО — HUD способностей
   Exceed, заряд Blue Rose, Devil Breakers и тач-кнопки.
   ============================================================== */
const NeroHUD = (() => {
  let root = null;
  let refs = null;
  let touchRefs = null;
  let initialized = false;

  function isNero() {
    return typeof CharacterRegistry !== 'undefined'
      && CharacterRegistry.getCurrentId() === 'nero';
  }

  function build() {
    root = document.getElementById('neroHud');
    if (!root) return;

    const breakerButtons = NeroCharacter.breakers.map((breaker, index) => `
      <button type="button" class="nero-breaker-chip" data-breaker="${index}"
              title="${breaker.name} · ${breaker.id}">
        <span class="nero-breaker-key">${index + 1}</span>
        <span class="nero-breaker-icon">${breaker.icon}</span>
        <span class="nero-breaker-name">${breaker.name}</span>
        <span class="nero-breaker-uses" data-uses="${index}"></span>
      </button>`).join('');

    root.innerHTML = `
      <div class="nero-hud-title">
        <span class="nero-hud-name">${NeroCharacter.displayName}</span>
        <span class="nero-hud-sub">Red Queen · Blue Rose</span>
      </div>
      <div class="nero-hud-row">
        <span class="nero-hud-label">EXCEED</span>
        <span class="nero-pips" id="neroExceedPips"></span>
        <span class="nero-hud-key">C</span>
      </div>
      <div class="nero-hud-row">
        <span class="nero-hud-label">BLUE ROSE</span>
        <span class="nero-charge"><span class="nero-charge-fill" id="neroChargeFill"></span></span>
        <span class="nero-charge-text" id="neroChargeText">—</span>
        <span class="nero-hud-key">SPACE</span>
      </div>
      <div class="nero-breakers" id="neroBreakers">${breakerButtons}</div>
      <div class="nero-hud-hint">V — протез · Z — сменить · 1–3 — выбор</div>`;

    refs = {
      pips: root.querySelector('#neroExceedPips'),
      chargeFill: root.querySelector('#neroChargeFill'),
      chargeText: root.querySelector('#neroChargeText'),
      breakers: root.querySelector('#neroBreakers'),
      breakerChips: Array.from(root.querySelectorAll('.nero-breaker-chip')),
      breakerUses: Array.from(root.querySelectorAll('.nero-breaker-uses'))
    };

    refs.pips.innerHTML = Array.from(
      { length: NeroCharacter.exceed.maxLevel },
      () => '<span class="nero-pip"></span>'
    ).join('');

    const chipHandler = (event) => {
      event.preventDefault();
      const index = Number(event.currentTarget.dataset.breaker);
      if (typeof Game !== 'undefined' && Game.selectNeroBreaker) {
        Game.selectNeroBreaker(index);
      }
    };
    refs.breakerChips.forEach(chip => chip.addEventListener('click', chipHandler));

    buildTouchActions();
  }

  function buildTouchActions() {
    const touchRoot = document.getElementById('neroTouchActions');
    if (!touchRoot) return;

    touchRoot.innerHTML = `
      <button type="button" class="nero-touch-btn" data-nero-action="exceed">
        <span class="nero-touch-key">C</span>EXCEED
      </button>
      <button type="button" class="nero-touch-btn" data-nero-action="breaker">
        <span class="nero-touch-key">V</span>BREAK
      </button>
      <button type="button" class="nero-touch-btn" data-nero-action="cycle">
        <span class="nero-touch-key">Z</span>NEXT
      </button>`;

    touchRefs = {
      exceed: touchRoot.querySelector('[data-nero-action="exceed"]'),
      breaker: touchRoot.querySelector('[data-nero-action="breaker"]'),
      cycle: touchRoot.querySelector('[data-nero-action="cycle"]')
    };

    touchRoot.querySelectorAll('.nero-touch-btn').forEach(button => {
      button.addEventListener('click', (event) => {
        event.preventDefault();
        if (typeof Game === 'undefined') return;
        const action = button.dataset.neroAction;
        if (action === 'exceed' && Game.revExceed) Game.revExceed();
        if (action === 'breaker' && Game.useNeroBreaker) Game.useNeroBreaker();
        if (action === 'cycle' && Game.cycleNeroBreaker) Game.cycleNeroBreaker();
      });
    });
  }

  function init() {
    if (initialized) return;
    initialized = true;
    build();
    update();
  }

  function update() {
    if (!initialized || !refs) return;

    const parryBtn = document.getElementById('parryBtn');
    if (!isNero() || typeof Game === 'undefined') return;

    const st = Game.publicState.nero;
    if (!st) return;

    // Exceed: заполненные деления
    refs.pips.querySelectorAll('.nero-pip').forEach((pip, index) => {
      pip.classList.toggle('on', index < st.exceed);
      pip.classList.toggle('next', index === st.exceed && st.exceed < st.exceedMax);
    });

    // Blue Rose: полоса заряда и его уровень
    const ratio = st.blueChargeMax > 0
      ? Math.min(1, st.blueCharge / st.blueChargeMax) : 0;
    refs.chargeFill.style.width = (ratio * 100).toFixed(1) + '%';

    let chargeColor = NeroCharacter.baseShot.color;
    let chargeLabel = '—';
    if (st.blueChargeLevel > 0) {
      const shot = NeroCharacter.blueRose.chargeLevels[st.blueChargeLevel - 1];
      chargeColor = shot.color;
      chargeLabel = 'L' + st.blueChargeLevel;
    }
    refs.chargeFill.style.background = chargeColor;
    refs.chargeFill.style.boxShadow = '0 0 8px ' + chargeColor;
    refs.chargeText.textContent = chargeLabel;
    refs.chargeText.style.color = chargeColor;
    root.classList.toggle('charging', st.blueCharging);

    // Devil Breakers: активный, прочность и восстановление
    st.breakers.forEach((breaker, index) => {
      const chip = refs.breakerChips[index];
      const usesEl = refs.breakerUses[index];
      if (!chip || !usesEl) return;

      chip.classList.toggle('active', breaker.active);
      chip.classList.toggle('broken', breaker.uses <= 0);
      if (breaker.uses <= 0) {
        usesEl.textContent = Math.ceil(breaker.recharge) + 'с';
      } else {
        usesEl.textContent = '●'.repeat(breaker.uses) + '○'.repeat(breaker.maxUses - breaker.uses);
      }
    });

    // Кнопка Red Queen использует тот же таймер, что и удар
    if (parryBtn) {
      if (st.slashCooldown > 0) {
        const ratioReady = 1 - st.slashCooldown / st.slashCooldownMax;
        parryBtn.classList.add('cooldown');
        parryBtn.style.setProperty('--cd', Math.max(0, ratioReady).toFixed(2));
      } else {
        parryBtn.classList.remove('cooldown');
        parryBtn.style.setProperty('--cd', '1');
      }
    }

    // Подсветка тач-кнопок
    if (touchRefs) {
      if (touchRefs.exceed) {
        touchRefs.exceed.classList.toggle('depleted', st.exceed >= st.exceedMax);
      }
      if (touchRefs.breaker) {
        const active = st.breakers[st.activeBreaker];
        touchRefs.breaker.classList.toggle('depleted',
          !active || active.uses <= 0 || st.breakerCooldown > 0);
      }
    }
  }

  return { init, update };
})();
