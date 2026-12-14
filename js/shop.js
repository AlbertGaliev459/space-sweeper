/* ==============================================================
   МАГАЗИН УЛУЧШЕНИЙ + АККАУНТ ИГРОКА
   Данные берутся из БД через сервер (Api). Валюта — кредиты:
   1 очко в забеге = 1 кредит.
   ============================================================== */
const Shop = (() => {
  let balance = 0;
  let upgrades = [];          // список с сервера
  let effects = {};           // code -> текущее значение эффекта
  let busy = false;
  let refreshStarted = false;
  let readyResolve;
  const readyPromise = new Promise(resolve => { readyResolve = resolve; });

  function markReady() { readyResolve(); }

  // Ожидание первой загрузки магазина. Никогда не реджектится:
  // при недоступном сервере забег просто пойдёт без улучшений.
  function whenReady() {
    if (!refreshStarted) refresh().catch(() => {});
    return readyPromise;
  }

  /* ---------- Модификаторы для игры ---------- */
  function getModifiers() {
    const e = (code) => Number(effects[code] || 0);
    return {
      extraLives:    Math.round(e('extra_life')),       // +N жизней
      speedMul:      1 + e('engine')    / 100,          // ×скорость
      cooldownMul:   1 - e('fire_rate') / 100,          // ×перезарядка
      damageMul:     1 + e('damage')    / 100,          // ×урон
      bonusExtraSec: e('bonus_time')                    // +сек к бонусам
    };
  }

  /* ---------- Загрузка с сервера ---------- */
  async function refresh() {
    refreshStarted = true;
    try {
      if (!Api.isLoggedIn()) {
        balance = 0; upgrades = []; effects = {};
        return;
      }
      const data = await Api.getShop();
      balance  = data.balance;
      upgrades = data.upgrades;
      effects  = {};
      upgrades.forEach(u => { effects[u.code] = u.currentEffect; });
    } finally {
      markReady();
    }
  }

  /* ---------- Отрисовка экрана магазина ---------- */
  function fmtEffect(u, value) {
    if (u.code === 'fire_rate') return '−' + value + u.unit;
    return '+' + value + u.unit;
  }

  function setMessage(text, kind = '') {
    const el = document.getElementById('shopMessage');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'shop-message' + (kind ? ' ' + kind : '');
  }

  function renderGrid() {
    const grid = document.getElementById('shopGrid');
    document.getElementById('shopBalance').textContent = balance;

    grid.innerHTML = upgrades.map(u => {
      const pips = Array.from({ length: u.maxLevel }, (_, i) =>
        `<span class="pip ${i < u.level ? 'on' : ''}"></span>`).join('');
      const maxed = u.nextPrice == null;
      const canBuy = !maxed && balance >= u.nextPrice;

      const now  = u.level > 0 ? fmtEffect(u, u.currentEffect) : '—';
      const next = maxed ? 'МАКС.' : fmtEffect(u, u.nextEffect);

      return `
        <div class="shop-card ${maxed ? 'maxed' : ''}">
          <div class="shop-card-head">
            <span class="shop-icon">${u.icon}</span>
            <span class="shop-name">${u.name}</span>
          </div>
          <div class="shop-desc">${u.description}</div>
          <div class="shop-pips">${pips}</div>
          <div class="shop-effect">Сейчас: <b>${now}</b> → <b>${next}</b></div>
          <button class="btn ${canBuy ? 'primary' : ''} shop-buy"
                  data-code="${u.code}" ${canBuy ? '' : 'disabled'}>
            ${maxed ? '✔ КУПЛЕНО ВСЁ' : '💰 ' + u.nextPrice + ' кр.'}
          </button>
        </div>`;
    }).join('');

    grid.querySelectorAll('.shop-buy').forEach(btn =>
      btn.addEventListener('click', () => buy(btn.dataset.code)));
  }

  async function render() {
    const grid = document.getElementById('shopGrid');
    updateAccountUI();

    if (!Api.isLoggedIn()) {
      document.getElementById('shopBalance').textContent = '—';
      grid.innerHTML = `
        <div class="shop-empty">
          Магазин доступен только после входа: покупки и кредиты хранятся в базе данных.<br><br>
          <button class="btn primary" id="shopLoginBtn">👤 ВОЙТИ / РЕГИСТРАЦИЯ</button>
        </div>`;
      document.getElementById('shopLoginBtn').onclick = () => Account.open();
      setMessage('');
      return;
    }

    grid.innerHTML = '<div class="shop-empty">Загрузка…</div>';
    setMessage('');
    try {
      await refresh();
      renderGrid();
    } catch (e) {
      grid.innerHTML = `<div class="shop-empty">⚠ ${e.message}</div>`;
      if (e.status === 401) updateAccountUI();
    }
  }

  async function buy(code) {
    if (busy) return;
    busy = true;
    try {
      const r = await Api.buy(code);
      Sound.pickup();
      const u = upgrades.find(x => x.code === code);
      setMessage(`Куплено: ${u ? u.name : code}, уровень ${r.level}`, 'ok');
      await refresh();
      renderGrid();
    } catch (e) {
      Sound.hit();
      setMessage(e.message, 'err');
    } finally {
      busy = false;
    }
  }

  return { render, refresh, whenReady, getModifiers, get balance() { return balance; } };
})();

/* ==============================================================
   АККАУНТ — окно входа/регистрации и плашка игрока в меню
   ============================================================== */
const Account = (() => {
  function open() {
    document.getElementById('loginError').textContent = '';
    UI.openOverlay('login');
    setTimeout(() => document.getElementById('loginNick').focus(), 50);
  }

  function close() { UI.closeOverlay('login'); }

  async function submit(mode) {
    const nick = document.getElementById('loginNick').value.trim();
    const pass = document.getElementById('loginPass').value;
    const errEl = document.getElementById('loginError');
    errEl.textContent = '';

    if (!nick || !pass) { errEl.textContent = 'Введите ник и пароль'; return; }

    try {
      if (mode === 'register') await Api.register(nick, pass);
      else                     await Api.login(nick, pass);
      document.getElementById('loginPass').value = '';
      close();
      await Shop.refresh().catch(() => {});
      if (UI.getCurrentScreen() === 'shop') Shop.render();
    } catch (e) {
      errEl.textContent = e.message;
    }
  }

  function logout() {
    Sound.click();
    Api.logout();
    Shop.refresh();
    if (UI.getCurrentScreen() === 'shop') Shop.render();
  }

  return { open, close, submit, logout };
})();

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function updateAccountUI() {
  const bar = document.getElementById('accountBar');
  if (!bar) return;
  if (Api.isLoggedIn()) {
    bar.innerHTML = `👤 <b>${escapeHtml(Api.user.nickname)}</b>
      <button class="link-btn" id="logoutBtn">выйти</button>`;
    document.getElementById('logoutBtn').onclick = Account.logout;
  } else {
    bar.innerHTML = `<button class="link-btn" id="loginBtn">👤 Войти, чтобы копить кредиты</button>`;
    document.getElementById('loginBtn').onclick = Account.open;
  }
}

document.addEventListener('auth-changed', updateAccountUI);
