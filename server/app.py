"""
SPACE SWEEPER — сервер приложений (средний уровень трёхуровневой архитектуры)

  Клиент (браузер)  ⇄  HTTP / REST API (JSON)  ⇄  этот сервер  ⇄  SQL (ODBC)  ⇄  SQL Server

Запуск:
    pip install -r server/requirements.txt
    python server/app.py
    открыть http://localhost:5000

Строку подключения можно переопределить переменной окружения SPACE_SWEEPER_DB.
"""
import json
import mimetypes
import os
import re
import secrets
import threading
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import pyodbc

HOST, PORT = "localhost", 5000
CONN_STR = os.environ.get(
    "SPACE_SWEEPER_DB",
    "DRIVER={ODBC Driver 17 for SQL Server};SERVER=.;DATABASE=SpaceSweeperDB;Trusted_Connection=yes",
)

GAME_ROOT = Path(__file__).resolve().parent.parent      # папка с index.html
STATIC_ALLOWED = ("index.html", "css", "js")              # что разрешено раздавать
RANK_NAMES = ["D", "C", "B", "A", "S", "SS", "SSS"]

# Токены входа: token -> PlayerID (в памяти; после перезапуска сервера нужно войти заново)
TOKENS: dict[str, int] = {}
TOKENS_LOCK = threading.Lock()


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def db():
    """Открывает подключение и гарантированно закрывает его после блока with."""
    return closing(pyodbc.connect(CONN_STR, autocommit=True))


def sql_error_message(e: pyodbc.Error):
    """Достаёт номер и текст ошибки из THROW в хранимой процедуре."""
    text = str(e.args[1]) if len(e.args) > 1 else str(e)
    num = re.search(r"\((\d+)\)\s*\(SQLExecDirectW\)", text)
    msg = re.search(r"\[SQL Server\](.*?)\s*\(\d+\)\s*\(SQLExecDirectW\)", text)
    return (int(num.group(1)) if num else 0), (msg.group(1).strip() if msg else text)


def issue_token(player_id: int, nickname: str):
    token = secrets.token_hex(24)
    with TOKENS_LOCK:
        TOKENS[token] = player_id
    return {"token": token, "playerId": player_id, "nickname": nickname}


# ------------------------------------------------------------------ API

def api_health(_body, _pid):
    with db() as c:
        c.execute("SELECT 1")
    return {"ok": True}


def api_register(body, _pid):
    nick = str(body.get("nickname") or "").strip()
    pwd = str(body.get("password") or "")
    if not 3 <= len(nick) <= 30:
        raise ApiError(400, "Ник должен быть от 3 до 30 символов")
    if len(pwd) < 4:
        raise ApiError(400, "Пароль должен быть не короче 4 символов")
    try:
        with db() as c:
            row = c.execute("EXEC dbo.sp_RegisterPlayer @Nickname=?, @Password=?", nick, pwd).fetchone()
    except pyodbc.IntegrityError:
        raise ApiError(409, "Такой ник уже занят")
    return issue_token(int(row.PlayerID), nick)


def api_login(body, _pid):
    nick = str(body.get("nickname") or "").strip()
    pwd = str(body.get("password") or "")
    with db() as c:
        row = c.execute("EXEC dbo.sp_LoginPlayer @Nickname=?, @Password=?", nick, pwd).fetchone()
    if not row:
        raise ApiError(401, "Неверный ник или пароль")
    return issue_token(int(row.PlayerID), row.Nickname)


def api_shop(_body, pid):
    with db() as c:
        cur = c.execute("EXEC dbo.sp_GetShop @PlayerID=?", pid)
        row = cur.fetchone()
        balance = int(row.Balance) if row else 0
        cur.nextset()
        upgrades = [{
            "code": r.UpgradeCode,
            "name": r.UpgradeName,
            "description": r.Description,
            "icon": r.Icon,
            "unit": r.EffectUnit,
            "level": int(r.CurrentLevel),
            "maxLevel": int(r.MaxLevel),
            "currentEffect": float(r.CurrentEffect),
            "nextPrice": None if r.NextPrice is None else int(r.NextPrice),
            "nextEffect": None if r.NextEffect is None else float(r.NextEffect),
        } for r in cur.fetchall()]
    return {"balance": balance, "upgrades": upgrades}


def api_buy(body, pid):
    code = str(body.get("upgradeCode") or "")
    try:
        with db() as c:
            row = c.execute("EXEC dbo.sp_BuyUpgrade @PlayerID=?, @UpgradeCode=?", pid, code).fetchone()
    except pyodbc.Error as e:
        num, msg = sql_error_message(e)
        if 50001 <= num <= 50004:
            raise ApiError(400, msg)
        raise
    return {"level": int(row.NewLevel), "balance": int(row.Balance)}


def api_save_session(body, pid):
    try:
        score = int(body.get("score", 0))
        duration = int(body.get("durationSec", 0))
    except (TypeError, ValueError):
        raise ApiError(400, "Некорректные данные")
    if not 0 <= score <= 100_000:
        raise ApiError(400, "Некорректный счёт")
    if not 0 <= duration <= 86_400:
        raise ApiError(400, "Некорректная длительность")
    rank = body.get("maxRank", "D")
    rank_id = RANK_NAMES.index(rank) if rank in RANK_NAMES else 0
    platform = "touch" if body.get("platform") == "touch" else "desktop"

    with db() as c:
        row = c.execute(
            "EXEC dbo.sp_SaveGameResult @PlayerID=?, @Score=?, @MaxRankID=?, @DurationSec=?, @Platform=?",
            pid, score, rank_id, duration, platform,
        ).fetchone()
    return {"sessionId": int(row.SessionID), "creditsEarned": score}


def api_leaderboard(_body, _pid):
    with db() as c:
        rows = c.execute("SELECT Nickname, Score, MaxRank, PlayDate FROM dbo.vw_Top10").fetchall()
    return [{"nickname": r.Nickname, "score": int(r.Score), "maxRank": r.MaxRank,
             "date": r.PlayDate.strftime("%d.%m.%Y")} for r in rows]


def api_logout(_body, _pid, token=None):
    return {"ok": True}


# (метод, путь) -> (обработчик, нужен ли вход)
ROUTES = {
    ("GET", "/api/health"): (api_health, False),
    ("POST", "/api/register"): (api_register, False),
    ("POST", "/api/login"): (api_login, False),
    ("POST", "/api/logout"): (api_logout, False),
    ("GET", "/api/shop"): (api_shop, True),
    ("POST", "/api/shop/buy"): (api_buy, True),
    ("POST", "/api/sessions"): (api_save_session, True),
    ("GET", "/api/leaderboard"): (api_leaderboard, False),
}


# ------------------------------------------------------------------ HTTP

class Handler(BaseHTTPRequestHandler):
    server_version = "SpaceSweeper/1.0"

    def log_message(self, fmt, *args):
        print("[%s] %s" % (self.log_date_time_string(), fmt % args))

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def _json(self, status, data):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self._cors()
        self.end_headers()
        self.wfile.write(payload)

    def _token(self):
        h = self.headers.get("Authorization", "")
        return h[7:].strip() if h.startswith("Bearer ") else None

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            self._api("GET", path)
        else:
            self._static(path)

    def do_POST(self):
        self._api("POST", urlparse(self.path).path)

    def _api(self, method, path):
        route = ROUTES.get((method, path))
        if not route:
            return self._json(404, {"error": "Не найдено"})
        handler, need_auth = route

        body = {}
        if method == "POST":
            length = int(self.headers.get("Content-Length") or 0)
            if length:
                try:
                    body = json.loads(self.rfile.read(length).decode("utf-8"))
                except (ValueError, UnicodeDecodeError):
                    return self._json(400, {"error": "Некорректный JSON"})
                if not isinstance(body, dict):
                    body = {}

        token = self._token()
        with TOKENS_LOCK:
            pid = TOKENS.get(token) if token else None
            if path == "/api/logout" and token:
                TOKENS.pop(token, None)
        if need_auth and pid is None:
            return self._json(401, {"error": "Требуется вход"})

        try:
            self._json(200, handler(body, pid))
        except ApiError as e:
            self._json(e.status, {"error": e.message})
        except pyodbc.Error as e:
            print("Ошибка БД:", e)
            self._json(503, {"error": "Ошибка базы данных. Проверьте, что SQL Server запущен."})

    def _static(self, path):
        rel = "index.html" if path in ("", "/") else path.lstrip("/")
        target = (GAME_ROOT / rel).resolve()
        first = Path(rel).parts[0] if Path(rel).parts else ""
        if (first not in STATIC_ALLOWED or not target.is_file()
                or GAME_ROOT not in target.parents):
            self.send_error(404)
            return
        data = target.read_bytes()
        ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "text/javascript"):
            ctype += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    mimetypes.add_type("application/javascript", ".js")
    try:
        api_health(None, None)
        print("✔ Подключение к SpaceSweeperDB установлено")
    except pyodbc.Error as e:
        print("⚠ Нет подключения к БД:", e)
    print(f"Игра: http://{HOST}:{PORT}   (Ctrl+C — остановить)")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
