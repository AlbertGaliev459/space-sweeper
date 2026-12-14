/* ==============================================================
   ЯДРО ИГРЫ — композиционный корень
   Здесь живут общее состояние (G.S), настройки (G.config),
   жизненный цикл и публичный API Game. Части ядра — в js/game/.
   ============================================================== */
const Game = (() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const CONFIG = {
    W: 800,
    H: 450,
    BOSS_SCORE_TRIGGER: 50,
    BOSS_SCORE_REPEAT: 100,
    BOSS_BASE_HP: 30,
    BOSS_HP_STEP: 15,
    BONUS_DURATION: 5,
    NO_MODS: { extraLives: 0, speedMul: 1, cooldownMul: 1, damageMul: 1, bonusExtraSec: 0 },
    PLAYER_DEFAULTS: null,
    BULLET_SPEED: 0,
    BULLET_COOLDOWN: 0,
    BULLET_RADIUS: 0,
    SWORD_RADIUS: 0,
    SWORD_DURATION: 0,
    SWORD_COOLDOWN: 0,
    SWORD_VULNERABLE: 0,
    SWORD_PERFECT_WINDOW: 0,
    REFLECT_DAMAGE: 0,
    REFLECT_DAMAGE_PERFECT: 0
  };

  const S = {
    hero: null,
    player: null,
    objects: [],
    particles: [],
    engineParticles: [],
    bullets: [],
    enemyBullets: [],
    reflectedSwords: [],
    boss: null,
    bossNextTrigger: CONFIG.BOSS_SCORE_TRIGGER,
    swordActive: false,
    swordSwingTimer: 0,
    swordCooldown: 0,
    swordVulnerable: 0,
    swordSwingStart: 0,
    swordFlashAlpha: 0,
    parryPulse: 0,
    swordSwingStartTime: 0,
    bossQuotes: [],
    score: 0,
    lives: 3,
    spawnTimer: 0,
    spawnInterval: 60,
    bulletCooldown: 0,
    lastTime: 0,
    rafId: null,
    shieldTime: 0,
    magnetTime: 0,
    x2Time: 0,
    running: false,
    gameOver: false,
    neroPrevKeys: {},
    dashInvulnerable: 0,
    dashTrail: [],
    laserBeam: null,
    mods: { ...CONFIG.NO_MODS },
    runStartedAt: 0
  };

  const G = {
    canvas,
    ctx,
    config: CONFIG,
    S,
    isNero() { return S.hero.id === 'nero'; }
  };

  G.addScore = function addScore(amount, playPickup = true) {
    S.score += amount;
    document.getElementById('score').textContent = S.score;
    if (playPickup) Sound.pickup();
  };

  G.canDamageBoss = function canDamageBoss() {
    return S.boss && !S.boss.dying && !S.boss.entering && !S.boss.invulnerable;
  };

  const {
    W, H, BOSS_SCORE_TRIGGER, NO_MODS
  } = G.config;
  const isNero = G.isNero;

  function configureHero() {
    S.hero = (typeof CharacterRegistry !== 'undefined' && CharacterRegistry.current())
      ? CharacterRegistry.current()
      : DanteCharacter;

    G.config.PLAYER_DEFAULTS = { x: W * 0.25, y: H / 2, ...S.hero.player };

    G.config.BULLET_SPEED = S.hero.baseShot.speed;
    G.config.BULLET_COOLDOWN = S.hero.baseShot.cooldown;
    G.config.BULLET_RADIUS = S.hero.baseShot.radius;

    const sword = S.hero.sword || {};
    G.config.SWORD_RADIUS         = sword.radius != null ? sword.radius : 55;
    G.config.SWORD_DURATION       = sword.duration != null ? sword.duration : 0.22;
    G.config.SWORD_COOLDOWN       = sword.cooldown != null ? sword.cooldown : 0.9;
    G.config.SWORD_VULNERABLE     = sword.vulnerable != null ? sword.vulnerable : 0.35;
    G.config.SWORD_PERFECT_WINDOW = sword.perfectWindow != null ? sword.perfectWindow : 0.1;
    G.config.REFLECT_DAMAGE       = sword.reflectDamage != null ? sword.reflectDamage : 1;
    G.config.REFLECT_DAMAGE_PERFECT = sword.reflectDamagePerfect != null
      ? sword.reflectDamagePerfect : 2;
  }

  configureHero();
  S.player = { ...G.config.PLAYER_DEFAULTS };

  G.endGame = endGame;
  G.updateLivesUI = updateLivesUI;

  G.effects = createGameEffects(G);
  G.world = createGameWorld(G);
  G.boss = createGameBoss(G);
  G.combat = createGameCombat(G);
  G.player = createGamePlayer(G);
  G.renderEntities = createGameRenderEntities(G);
  G.render = createGameRender(G);

  // Публичные ссылки на состояние, которые использует UI
  const publicState = {
    get running()   { return S.running; },
    get gameOver()  { return S.gameOver; },
    get swordActive()   { return S.swordActive; },
    get swordSwingTimer(){ return S.swordSwingTimer; },
    get swordCooldown() { return S.swordCooldown; },
    get swordVulnerable(){ return S.swordVulnerable; },
    get shieldTime() { return S.shieldTime; },
    get magnetTime() { return S.magnetTime; },
    get x2Time()     { return S.x2Time; },
    get SWORD_COOLDOWN() { return G.config.SWORD_COOLDOWN; },
    get SWORD_VULNERABLE() { return G.config.SWORD_VULNERABLE; },
    get nero() {
      if (!isNero() || typeof NeroAbilities === 'undefined') return null;
      return NeroAbilities.getHudState();
    },
  };









  /* ---------- ОБНОВЛЕНИЕ И ЖИЗНЕННЫЙ ЦИКЛ ---------- */

  function update(dt) {
    if (!S.running || S.gameOver) return;
    StyleRank.update(dt);
    if (isNero()) NeroAbilities.tick(dt);
    if (typeof StyleSwitching !== 'undefined' && StyleSwitching.onGameTick) {
      StyleSwitching.onGameTick(dt);
    }

    G.player.updateMovement(dt);
    G.player.updateWeaponState(dt);
    G.player.handleInput(dt);
    G.player.updateTimers(dt);
    UI.updateBuffUI();

    G.world.update(dt);
    // Смерть от столкновения с объектом должна завершить кадр сразу.
    if (S.gameOver) return;

    G.combat.updateBullets(dt);
    G.boss.updateBoss(dt);
    G.boss.updateEnemyBullets(dt);
    G.boss.updateBossQuotes(dt);

    G.effects.updateParticles(dt);
  }

  function loop(ts) {
    if (!S.lastTime) S.lastTime = ts;
    const dt = Math.min((ts - S.lastTime) / 1000, 0.05);
    S.lastTime = ts;

    if (S.running && !S.gameOver) {
      update(dt);
      G.render.draw();
    }
    S.rafId = requestAnimationFrame(loop);
  }

  function updateLivesUI() {
    const el = document.getElementById('lives');
    if (el) el.textContent = '❤'.repeat(Math.max(0, S.lives));
  }

  function start() {
    G.render.resizeCanvas();
    configureHero();
    if (isNero()) NeroAbilities.reset();
    if (typeof StyleEffects !== 'undefined') StyleEffects.resetAll();
    S.neroPrevKeys = {};

    S.mods = (typeof Shop !== 'undefined') ? Shop.getModifiers() : { ...NO_MODS };
    S.player = { ...G.config.PLAYER_DEFAULTS };
    S.player.maxSpeed = G.config.PLAYER_DEFAULTS.maxSpeed * S.mods.speedMul;
    S.player.accel    = G.config.PLAYER_DEFAULTS.accel    * S.mods.speedMul;
    S.runStartedAt = Date.now();
    S.objects = []; S.particles = []; S.engineParticles = [];
    S.bullets = []; S.enemyBullets = []; S.reflectedSwords = [];
    S.bossQuotes = [];
    S.boss = null;
    S.bossNextTrigger = BOSS_SCORE_TRIGGER;

    S.swordActive = false;
    S.swordSwingTimer = 0; S.swordCooldown = 0; S.swordVulnerable = 0;
    S.swordFlashAlpha = 0; S.parryPulse = 0;

    // Сброс Trickster
    S.dashInvulnerable = 0;
    S.dashTrail = [];
    S.laserBeam = null;

    const parryBtn = document.getElementById('parryBtn');
    parryBtn.classList.remove('cooldown');
    if (isNero()) parryBtn.classList.add('visible');
    else parryBtn.classList.remove('visible');

    S.score = 0; S.lives = 3 + S.mods.extraLives;
    S.spawnTimer = 0; S.spawnInterval = 60;
    S.bulletCooldown = 0;
    S.shieldTime = S.magnetTime = S.x2Time = 0;
    S.running = true; S.gameOver = false;

    StyleRank.reset();

    document.getElementById('score').textContent = '0';
    updateLivesUI();
    UI.updateBuffUI();

    if (!S.rafId) S.rafId = requestAnimationFrame(loop);
  }

  function pause()  {
    S.running = false;
    if (isNero()) NeroAbilities.cancelBlueRoseCharge();
  }
  function resume() { if (!S.gameOver) { S.running = true; S.lastTime = 0; } }

  function endGame() {
    S.running = false; S.gameOver = true;
    Sound.gameOver();

    document.getElementById('parryBtn').classList.remove('visible');

    const high = Storage.getHighScore();
    const isRecord = S.score > high;

    document.getElementById('finalScore').textContent = S.score;
    document.getElementById('highScore').textContent  = Math.max(S.score, high);
    document.getElementById('finalRank').textContent  = StyleRank.getMaxRankName();

    Storage.addScore(S.score);
    if (isRecord) setTimeout(() => Sound.record(), 500);

    saveRunToServer();

    setTimeout(() => UI.goto('gameover'), 600);
  }

  /* --- Отправка результата в БД: очки превращаются в кредиты магазина --- */
  function saveRunToServer() {
    const el = document.getElementById('gameoverCredits');
    if (!el) return;
    if (typeof Api === 'undefined' || !Api.isLoggedIn()) {
      el.textContent = '👤 Войдите в аккаунт, чтобы получать кредиты за очки';
      el.className = 'gameover-credits muted';
      return;
    }
    el.textContent = 'Сохраняем результат…';
    el.className = 'gameover-credits muted';

    Api.saveSession({
      score: S.score,
      maxRank: StyleRank.getMaxRankName(),
      durationSec: Math.round((Date.now() - S.runStartedAt) / 1000),
      platform: window.IS_TOUCH ? 'touch' : 'desktop'
    })
      .then(r => Shop.refresh().then(() => {
        el.textContent = `💰 +${r.creditsEarned} кр. · баланс: ${Shop.balance} кр.`;
        el.className = 'gameover-credits';
      }))
      .catch(e => {
        el.textContent = '⚠ ' + e.message;
        el.className = 'gameover-credits err';
      });
  }

  return {
    start, pause, resume, endGame,
    shoot: G.combat.shoot,
    swingSword: G.combat.swingSword,
    tryDash: G.player.tryDash,
    revExceed: G.player.revExceed,
    useNeroBreaker: G.combat.useNeroBreaker,
    selectNeroBreaker: G.player.selectNeroBreaker,
    cycleNeroBreaker: G.player.cycleNeroBreaker,
    publicState
  };
})();
