/* ==============================================================
   ДАНТЕ — профиль персонажа
   Всё, что относится к самому Данте: корабль, меч, базовые
   параметры и ссылка на его арсенал. Общая логика игры остаётся
   в js/game.js, а стили — в characters/dante/styles/.
   ============================================================== */
const DanteCharacter = {
  id: 'dante',
  name: 'Dante',
  displayName: 'Данте',
  battleQuote: 'DE-1 · REBELLION',
  selectSubtitle: 'Стили · Rebellion · пушки',

  // Параметры корабля DE-1
  player: {
    r: 14,
    vx: 0,
    vy: 0,
    maxSpeed: 4.5,
    accel: 24,
    friction: 0.9,
    tilt: 0
  },

  // Базовый выстрел вне стиля Gunslinger
  baseShot: {
    cooldown: 0.18,
    damage: 1,
    spread: 0.15,
    speed: 9,
    radius: 3,
    life: 1.5,
    color: '#ffeb3b'
  },

  // Меч Rebellion: взмах, парирование и отражённые снаряды
  sword: {
    radius: 55,
    duration: 0.22,
    cooldown: 0.9,
    vulnerable: 0.35,
    reflectDamage: 1,
    reflectDamagePerfect: 2,
    perfectWindow: 0.1
  },

  // Палитра корабля DE-1
  palette: {
    hull: '#f5f5f5',
    hullVulnerable: '#f0f0f0',
    hullShimmer: '#a8e8ff',
    hullHurt: '#ffaaaa',
    lining: null,
    core: 'rgba(120, 200, 255, 0.9)',
    eye: null,
    cannon: '#888888',
    auraIdle: '#7df07d',
    auraSword: '#ff3344',
    dash: '#7fdcff',
    exhaust: ['#ffffff', '#88dfff', '#3a7fc4'],
    cardAccent: '#ff3344'
  },

  controls: {
    fireButton: '🔥<br>ОГОНЬ',
    actionButton: '⚔️<br>ПАРИР',
    hint: '← стрелки / WASD · стрельба: пробел →',
    touchHint: '← джойстик · ОГОНЬ / ПАРИР — справа →'
  },

  about:
    '=== ДАНТЕ · DE-1 ===\n' +
    'Корабль DE-1 (DantE). Пока VL на арене — у DE-1 материализуется меч (Rebellion).\n' +
    'Пробел (или кнопка ПАРИР) — взмах мечом. У меча есть перезарядка!\n\n' +
    '=== PERFECT PARRY ===\n' +
    'Если парировать в первые 0.1 сек взмаха — урон ×2 и больше стиля!\n\n' +
    '=== СТИЛИ ===\n' +
    'Z — Trickster, X — Swordmaster, C — Gunslinger, V — Royalguard.\n' +
    'В Gunslinger: 1–4 — смена пушки, Shift — рывок Trickster.'
};
