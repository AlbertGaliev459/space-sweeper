/* ==============================================================
   ДАНТЕ · STYLE EFFECTS — ДИСПЕТЧЕР
   Просто передаёт вызовы нужному стилю (Trickster/Gunslinger/...).
   Сами эффекты — в папке effects/.
   ============================================================== */
const StyleEffects = (() => {
  // Все доступные стили
  const STYLES = {
    trickster:   () => StyleTrickster,
    swordmaster: () => StyleSwordmaster,
    gunslinger:  () => StyleGunslinger,
    royalguard: () => StyleRoyalguard,
  };

  function current() {
    const id = (typeof StyleSwitching !== 'undefined' && StyleSwitching.getCurrentStyle()) || 'gunslinger';
    const getter = STYLES[id];
    return getter ? getter() : null;
  }

  function getCurrentStyle() {
    return (typeof StyleSwitching !== 'undefined' && StyleSwitching.getCurrentStyle()) || 'gunslinger';
  }

  /* --- Метаданные для HUD --- */
  let metadataCache = null;
  function getMetadata() {
    if (!metadataCache) {
      metadataCache = {};
      for (const id in STYLES) {
        const style = STYLES[id]();
        if (style && style.meta) metadataCache[id] = style.meta;
      }
    }
    return metadataCache;
  }

  /* --- Хуки --- */
  function onActivate(styleId) {
    const style = STYLES[styleId] ? STYLES[styleId]() : null;
    if (style && style.onActivate) style.onActivate();
  }

  function onDeactivate(styleId) {
    const style = STYLES[styleId] ? STYLES[styleId]() : null;
    if (style && style.onDeactivate) style.onDeactivate();
  }

  function onTick(dt, gameState) {
    for (const id in STYLES) {
      const style = STYLES[id]();
      if (style && style.onTick) style.onTick(dt, gameState);
    }
  }

  function resetAll() {
    for (const id in STYLES) {
      const style = STYLES[id]();
      if (style && style.reset) style.reset();
    }
  }

  function onDash() {
    const style = current();
    if (style && style.onDash) return style.onDash();
    return false;
  }

  /* --- Делегируем вызовы текущему стилю --- */
  function getDashDistance()      { const s = STYLES.trickster(); return s ? s.getDashDistance() : 0; }
  function getDashInvulnTime()    { const s = STYLES.trickster(); return s ? s.getDashInvulnTime() : 0; }

  function switchGun(gunId)       { const s = STYLES.gunslinger(); if (s) s.switchGun(gunId); }
  function getActiveGun()         { const s = STYLES.gunslinger(); return s ? s.getActiveGun() : 1; }
  function getGunConfig()         { const s = STYLES.gunslinger(); return s ? s.getGunConfig() : null; }
  function setLaserTimer(t)       { const s = STYLES.gunslinger(); if (s) s.setLaserTimer(t); }
  function getLaserHeat()         { const s = STYLES.gunslinger(); return s ? s.getLaserHeat() : 0; }
  function isLaserOverheated()  { const s = STYLES.gunslinger(); return s ? s.isLaserOverheated() : false; }
  function getLaserRamp()       { const s = STYLES.gunslinger(); return s ? s.getLaserRamp() : 0; }
  return {
    get metadata() { return getMetadata(); },
    getCurrentStyle,
    onActivate, onDeactivate, onTick, resetAll, onDash,
    // Trickster
    getDashDistance, getDashInvulnTime,
    // Gunslinger
    switchGun, getActiveGun, getGunConfig, setLaserTimer,
    getLaserHeat, isLaserOverheated, getLaserRamp
  };
})();
