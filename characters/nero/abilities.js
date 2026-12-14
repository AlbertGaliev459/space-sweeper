/* ==============================================================
   НЕРО — способности
   Состояние и правила Exceed, Blue Rose и Devil Breakers.
   Эффекты (урон, снаряды, частицы) применяет движок игры.
   ============================================================== */
const NeroAbilities = (() => {
  const HERO = NeroCharacter;
  const MAX_CHARGE_TIME = HERO.blueRose.chargeLevels[HERO.blueRose.chargeLevels.length - 1].time;

  const state = {
    exceed: 0,
    exceedCooldown: 0,
    blueCharge: 0,
    blueChargeLevel: 0,
    blueCharging: false,
    slashCooldown: 0,
    slashTimer: 0,
    slashLevel: 0,
    slashDuration: HERO.sword.duration,
    breakers: [],
    activeBreaker: 0,
    breakerCooldown: 0,
    gerberaTime: 0,
    dodgeCooldown: 0
  };
  let hudState = null;
  let hudBreakers = [];

  function reset() {
    state.exceed = 0;
    state.exceedCooldown = 0;
    state.blueCharge = 0;
    state.blueChargeLevel = 0;
    state.blueCharging = false;
    state.slashCooldown = 0;
    state.slashTimer = 0;
    state.slashLevel = 0;
    state.breakers = HERO.breakers.map(breaker => ({
      id: breaker.id,
      uses: breaker.uses,
      maxUses: breaker.uses,
      recharge: 0,
      rechargeMax: breaker.rechargeSec
    }));
    state.activeBreaker = 0;
    state.breakerCooldown = 0;
    state.gerberaTime = 0;
    state.dodgeCooldown = 0;
  }

  function tick(dt) {
    state.exceedCooldown = Math.max(0, state.exceedCooldown - dt);
    state.slashCooldown = Math.max(0, state.slashCooldown - dt);
    state.slashTimer = Math.max(0, state.slashTimer - dt);
    state.breakerCooldown = Math.max(0, state.breakerCooldown - dt);
    state.gerberaTime = Math.max(0, state.gerberaTime - dt);
    state.dodgeCooldown = Math.max(0, state.dodgeCooldown - dt);

    for (const breaker of state.breakers) {
      if (breaker.uses <= 0) {
        breaker.recharge = Math.max(0, breaker.recharge - dt);
        if (breaker.recharge === 0) breaker.uses = breaker.maxUses;
      }
    }
  }

  /* ---------- Exceed ---------- */
  function revExceed() {
    if (state.exceedCooldown > 0 || state.exceed >= HERO.exceed.maxLevel) return false;
    state.exceed += 1;
    state.exceedCooldown = HERO.exceed.revCooldown;
    return true;
  }

  /* ---------- Blue Rose ---------- */
  function chargeLevelFor(time) {
    let level = 0;
    for (const shot of HERO.blueRose.chargeLevels) {
      if (time >= shot.time) level = shot.level;
    }
    return level;
  }

  function updateBlueRose(dt, held) {
    if (held) {
      state.blueCharging = true;
      state.blueCharge = Math.min(MAX_CHARGE_TIME, state.blueCharge + Math.max(0, dt));
      state.blueChargeLevel = chargeLevelFor(state.blueCharge);
      return { fired: false, level: state.blueChargeLevel };
    }

    if (state.blueCharging) {
      const level = state.blueChargeLevel;
      state.blueCharging = false;
      state.blueCharge = 0;
      state.blueChargeLevel = 0;
      return { fired: true, level };
    }
    return { fired: false, level: 0 };
  }

  function cancelBlueRoseCharge() {
    state.blueCharging = false;
    state.blueCharge = 0;
    state.blueChargeLevel = 0;
  }

  function getBlueRoseShot(level) {
    if (level > 0) {
      const shot = HERO.blueRose.chargeLevels[level - 1];
      if (shot) return shot;
    }
    return HERO.baseShot;
  }

  /* ---------- Red Queen ---------- */
  function trySlash() {
    if (state.slashCooldown > 0) return null;

    const level = state.exceed;
    if (level > 0) state.exceed -= 1;

    state.slashCooldown = HERO.sword.cooldown;
    state.slashTimer = HERO.sword.duration;
    state.slashLevel = level;

    return {
      level,
      radius: HERO.sword.radius,
      damage: HERO.sword.baseDamage + level * HERO.exceed.damageBonusPerLevel,
      reflectDamage: HERO.sword.reflectDamage + level * HERO.exceed.reflectBonusPerLevel
    };
  }

  /* ---------- Devil Breakers ---------- */
  function selectBreaker(index) {
    if (!state.breakers[index]) return false;
    state.activeBreaker = index;
    return true;
  }

  function cycleBreaker() {
    if (!state.breakers.length) return 0;
    state.activeBreaker = (state.activeBreaker + 1) % state.breakers.length;
    return state.activeBreaker;
  }

  function useBreaker() {
    if (state.breakerCooldown > 0) return null;

    const index = state.activeBreaker;
    const slot = state.breakers[index];
    const def = HERO.breakers[index];
    if (!slot || !def || slot.uses <= 0) return null;

    slot.uses -= 1;
    if (slot.uses === 0) slot.recharge = def.rechargeSec;

    state.breakerCooldown = def.activationCooldown;
    if (def.id === 'gerbera') state.gerberaTime = def.duration;
    return def;
  }

  /* ---------- Уклонение ---------- */
  function tryDodge() {
    if (state.dodgeCooldown > 0) return false;
    state.dodgeCooldown = HERO.dodge.cooldown;
    return true;
  }

  function isGerberaActive() {
    return state.gerberaTime > 0;
  }

  function getHudState() {
    if (!hudState || hudBreakers.length !== state.breakers.length) {
      hudBreakers = HERO.breakers.map((breaker, index) => ({
        id: breaker.id, name: breaker.name, icon: breaker.icon,
        uses: 0, maxUses: 0, recharge: 0, rechargeMax: 0, active: false
      }));
      hudState = {
        exceed: 0, exceedMax: HERO.exceed.maxLevel,
        blueCharge: 0, blueChargeMax: MAX_CHARGE_TIME,
        blueChargeLevel: 0, blueCharging: false,
        slashCooldown: 0, slashCooldownMax: HERO.sword.cooldown,
        slashTimer: 0, slashDuration: HERO.sword.duration,
        slashLevel: 0,
        activeBreaker: 0, breakerCooldown: 0,
        gerberaTime: 0, dodgeCooldown: 0, dodgeCooldownMax: HERO.dodge.cooldown,
        breakers: hudBreakers
      };
    }

    hudState.exceed = state.exceed;
    hudState.blueCharge = state.blueCharge;
    hudState.blueChargeLevel = state.blueChargeLevel;
    hudState.blueCharging = state.blueCharging;
    hudState.slashCooldown = state.slashCooldown;
    hudState.slashTimer = state.slashTimer;
    hudState.slashLevel = state.slashLevel;
    hudState.activeBreaker = state.activeBreaker;
    hudState.breakerCooldown = state.breakerCooldown;
    hudState.gerberaTime = state.gerberaTime;
    hudState.dodgeCooldown = state.dodgeCooldown;

    for (let i = 0; i < state.breakers.length; i++) {
      const slot = state.breakers[i];
      const def = HERO.breakers[i];
      const h = hudBreakers[i];
      h.id = slot.id;
      h.name = def.name;
      h.icon = def.icon;
      h.uses = slot.uses;
      h.maxUses = slot.maxUses;
      h.recharge = slot.recharge;
      h.rechargeMax = slot.rechargeMax;
      h.active = i === state.activeBreaker;
    }
    return hudState;
  }

  reset();

  return {
    reset,
    tick,
    revExceed,
    updateBlueRose,
    cancelBlueRoseCharge,
    getBlueRoseShot,
    trySlash,
    selectBreaker,
    cycleBreaker,
    useBreaker,
    tryDodge,
    isGerberaActive,
    getHudState
  };
})();
