/* ==============================================================
   ДАНТЕ · STYLE: GUNSLINGER — арсенал из 4 пушек
   Сами пушки описаны в characters/dante/guns.js (DanteGuns)
   ============================================================== */
const StyleGunslinger = {
  id: 'gunslinger',
  meta: {
    name: 'Gunslinger',
    key: 'C'
  },

    state: {
    activeGun: 1,
    laserTimer: 0,
    laserHeat: 0,     // 0..100
    laserOverheated: false,
    laserRamp: 0      // 0..1 (время разгона)
  },

  GUNS: DanteGuns,

  onActivate() {},
  onDeactivate() {
    this.reset();
  },
  reset() {
    this.state.activeGun = 1;
    this.state.laserTimer = 0;
    this.state.laserHeat = 0;
    this.state.laserOverheated = false;
    this.state.laserRamp = 0;
  },
  onTick(dt) {
    if (this.state.laserTimer > 0) this.state.laserTimer -= dt;

    // Логика нагрева лазера
    if (this.state.activeGun === 4 && !this.state.laserOverheated) {
      if (this.state.laserTimer > 0) {
        // Если стреляем — греемся
        this.state.laserHeat += dt * 25; // 4 секунды до перегрева
        this.state.laserRamp = Math.min(1, this.state.laserRamp + dt * 0.5); // разгон 2 сек
        if (this.state.laserHeat >= 100) {
          this.state.laserHeat = 100;
          this.state.laserOverheated = true;
        }
      } else {
        // Остываем
        this.state.laserHeat = Math.max(0, this.state.laserHeat - dt * 30); // 3.3 сек на остывание
        this.state.laserRamp = Math.max(0, this.state.laserRamp - dt * 2);
      }
    } else if (this.state.laserOverheated) {
      // Принудительное остывание при перегреве
      this.state.laserHeat -= dt * 35;
      this.state.laserRamp = 0;
      if (this.state.laserHeat <= 0) {
        this.state.laserHeat = 0;
        this.state.laserOverheated = false;
      }
    }
  },

  // В Gunslinger мы перехватываем стрельбу — возвращаем false (Game не стреляет базово)
  onShoot() { return false; },

  onSwordSwing() {},
  onDash() { return false; },  // рывок не относится к Gunslinger

  /* --- Переключение оружия --- */
  switchGun(gunId) {
    if (!this.GUNS[gunId]) return;
    this.state.activeGun = gunId;
    this.state.laserTimer = 0;
  },
  getActiveGun() { return this.state.activeGun; },
  getGunConfig() { return this.GUNS[this.state.activeGun]; },
  setLaserTimer(t) { this.state.laserTimer = t; },
  getLaserTimer() { return this.state.laserTimer; },
    getLaserHeat() { return this.state.laserHeat; },
  isLaserOverheated() { return this.state.laserOverheated; },
  getLaserRamp() { return this.state.laserRamp; }
};
