/* ==============================================================
   НЕРО — профиль персонажа
   Red Queen с Exceed, Blue Rose с зарядами и протезы Devil Breakers.
   Палитра: тёмно-синий плащ, красная подкладка и жилет, серебристые
   волосы, голубые глаза, коричневая кожа, чёрные/тёмно-бордовые детали.
   ============================================================== */
const NeroCharacter = {
  id: 'nero',
  name: 'Nero',
  displayName: 'Неро',
  battleQuote: 'NERO · RED QUEEN',
  selectSubtitle: 'Exceed · Blue Rose · Devil Breakers',

  // Параметры корабля Неро
  player: {
    r: 14,
    vx: 0,
    vy: 0,
    maxSpeed: 4.8,
    accel: 25,
    friction: 0.9,
    tilt: 0
  },

  // Blue Rose: быстрый выстрел (два ствола)
  baseShot: {
    name: 'Blue Rose',
    cooldown: 0.24,
    damage: 1,
    spread: 0.05,
    count: 2,
    speed: 11,
    radius: 3,
    life: 1.6,
    color: '#9fd8ff'
  },

  // Blue Rose: удержание = заряд, отпускание = выстрел
  blueRose: {
    chargeLevels: [
      {
        level: 1, time: 0.45,
        cooldown: 0.36, damage: 3, count: 2, spread: 0.03,
        speed: 12, radius: 5, life: 1.8, color: '#4aa3ff'
      },
      {
        level: 2, time: 0.95,
        cooldown: 0.42, damage: 4, count: 3, spread: 0.03,
        speed: 12, radius: 6, life: 2.0, color: '#a05cff'
      },
      {
        level: 3, time: 1.55,
        cooldown: 0.50, damage: 8, count: 1, spread: 0,
        speed: 13, radius: 10, life: 2.2, color: '#ff4f7a',
        isRocket: true, blastRadius: 78, blastDamage: 4
      }
    ]
  },

  // Red Queen: удар, отражение снарядов и базовый урон
  sword: {
    radius: 85,
    duration: 0.2,
    cooldown: 0.45,
    vulnerable: 0,
    perfectWindow: 0,
    baseDamage: 2,
    reflectDamage: 1,
    reflectDamagePerfect: 1
  },

  // Exceed: C — взвести уровень, удар тратит один заряд
  exceed: {
    maxLevel: 3,
    revCooldown: 0.16,
    damageBonusPerLevel: 2,
    reflectBonusPerLevel: 1
  },

  // Devil Breakers: у каждого протеза несколько применений
  breakers: [
    {
      id: 'overture', name: 'Overture', icon: '⚡',
      uses: 2, rechargeSec: 6, activationCooldown: 0.45,
      radius: 150, damage: 6, objectDamage: 3
    },
    {
      id: 'gerbera', name: 'Gerbera', icon: '🛡',
      uses: 2, rechargeSec: 8, activationCooldown: 0.45,
      duration: 1.2
    },
    {
      id: 'punchline', name: 'Punch Line', icon: '🥊',
      uses: 2, rechargeSec: 8, activationCooldown: 0.55,
      damage: 9, blastRadius: 90, blastDamage: 4,
      speed: 12, radius: 13, color: '#9fd8ff'
    }
  ],

  // Уклонение (Shift): короткий рывок с неуязвимостью
  dodge: {
    distance: 130,
    cooldown: 1.1,
    invulnerable: 0.32
  },

  palette: {
    hull: '#17264a',
    hullVulnerable: '#22365f',
    hullShimmer: '#c7d2ff',
    hullHurt: '#9d3a48',
    lining: '#8e1f2f',
    core: 'rgba(226, 234, 246, 0.95)',
    eye: '#7fdcff',
    cannon: '#6b4226',
    auraIdle: '#7fdcff',
    auraSword: '#ff3344',
    dash: '#b9c8ff',
    exhaust: ['#f3f6ff', '#7fa8ff', '#8e1f2f'],
    cardAccent: '#4aa3ff'
  },

  controls: {
    fireButton: '🔫<br>ROSE',
    actionButton: '⚔️<br>СЕЧЬ',
    hint: 'WASD · ПРОБЕЛ — Blue Rose · X — Red Queen · C — Exceed · V — Devil Breaker',
    touchHint: 'джойстик · ROSE / СЕЧЬ — справа · EXCEED / BREAK — слева'
  },

  about:
    '=== НЕРО ===\n' +
    'Неро — охотник на демонов. Вместо стилей у него Red Queen, Blue Rose и протезы Devil Breakers.\n\n' +
    '=== RED QUEEN · EXCEED ===\n' +
    'X (или кнопка СЕЧЬ) — удар Red Queen. Он рубит объекты и отражает вражеские снаряды.\n' +
    'C — взвести Exceed (до 3 уровней). Удар тратит один заряд и наносит больше урона.\n\n' +
    '=== BLUE ROSE ===\n' +
    'Пробел / ЛКМ — выстрел. Удерживай для заряда до 3 уровней и отпусти:\n' +
    '1 — синий, 2 — фиолетовый, 3 — взрывной красный.\n\n' +
    '=== DEVIL BREAKERS ===\n' +
    '1/2/3 — выбрать протез, Z — следующий, V — активировать.\n' +
    'Overture — электрический разряд, Gerbera — щит, Punch Line — ракетный кулак.\n' +
    'У протеза 2 применения, затем он ломается и восстанавливается.\n\n' +
    '=== УКЛОНЕНИЕ ===\n' +
    'Shift — короткий рывок с неуязвимостью.'
};
