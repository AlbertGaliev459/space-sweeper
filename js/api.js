/* ==============================================================
   API — связь с сервером приложений (REST, JSON)
   Сервер: python server/app.py -> http://localhost:5000
   ============================================================== */
const Api = (() => {
  // Если игра открыта через сервер — тот же адрес; если файлом (file://) — localhost:5000
  const BASE = location.protocol.startsWith('http') ? '' : 'http://localhost:5000';
  const KEY_AUTH = 'spaceSweeper.auth';

  let auth = null;
  try { auth = JSON.parse(localStorage.getItem(KEY_AUTH)); } catch (e) { auth = null; }

  function saveAuth(a) {
    auth = a;
    if (a) localStorage.setItem(KEY_AUTH, JSON.stringify(a));
    else   localStorage.removeItem(KEY_AUTH);
    document.dispatchEvent(new CustomEvent('auth-changed'));
  }

  async function request(method, url, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (auth && auth.token) headers['Authorization'] = 'Bearer ' + auth.token;

    let res;
    try {
      res = await fetch(BASE + url, {
        method, headers,
        body: body ? JSON.stringify(body) : undefined
      });
    } catch (e) {
      const err = new Error('Сервер недоступен. Запустите: python server/app.py');
      err.offline = true;
      throw err;
    }

    let data = null;
    try { data = await res.json(); } catch (e) { /* пустой ответ */ }

    if (!res.ok) {
      // Токен устарел (например, сервер перезапускался) — выходим
      if (res.status === 401 && auth && url !== '/api/login') saveAuth(null);
      const err = new Error((data && data.error) || ('Ошибка сервера: ' + res.status));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  return {
    get user()       { return auth; },
    isLoggedIn()     { return !!(auth && auth.token); },

    async register(nickname, password) {
      saveAuth(await request('POST', '/api/register', { nickname, password }));
      return auth;
    },
    async login(nickname, password) {
      saveAuth(await request('POST', '/api/login', { nickname, password }));
      return auth;
    },
    logout() {
      request('POST', '/api/logout').catch(() => {});
      saveAuth(null);
    },

    getShop()            { return request('GET',  '/api/shop'); },
    buy(upgradeCode)     { return request('POST', '/api/shop/buy', { upgradeCode }); },
    saveSession(result)  { return request('POST', '/api/sessions', result); },
    getLeaderboard()     { return request('GET',  '/api/leaderboard'); }
  };
})();
