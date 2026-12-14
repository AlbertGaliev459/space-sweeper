/* ==============================================================
   STYLE: TRICKSTER — рывок с неуязвимостью
   ============================================================== */
const StyleTrickster = {
  id: 'trickster',
  meta: {
    name: 'Trickster',
    key: 'Z'
  },

  state: {
    dashCooldown: 0,
    get distance()    { return 150; },
    get cooldownMax() { return 1.5; },
    get invulnTime()  { return 0.4; }
  },

  onActivate() {},
  onDeactivate() {},
  reset() { this.state.dashCooldown = 0; },
  onTick(dt) {
    if (this.state.dashCooldown > 0) this.state.dashCooldown -= dt;
  },
  onShoot()     { return true; },  // не блокирует стрельбу
  onSwordSwing() {},

  onDash() {
    if (this.state.dashCooldown > 0) return false;
    this.state.dashCooldown = this.state.cooldownMax;
    return true;
  },

  getDashCooldown() { return this.state.dashCooldown; },
  getDashCooldownMax() { return this.state.cooldownMax; },
  getDashDistance() { return this.state.distance; },
  getDashInvulnTime() { return this.state.invulnTime; }
};
