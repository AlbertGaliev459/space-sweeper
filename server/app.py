"""
SPACE SWEEPER — сервер приложений (средний уровень трёхуровневой архитектуры)

  Клиент (браузер)  ⇄  HTTP / REST API (JSON)  ⇄  этот сервер  ⇄  SQL (ODBC)  ⇄  SQL Server

Запуск:
    pip install -r server/requirements.txt
    python server/app.py
    открыть http://localhost:5000

Строку подключения можно переопределить переменной окружения SPACE_SWEEPER_DB.
Адрес и порт сервера — переменными SPACE_SWEEPER_HOST и SPACE_SWEEPER_PORT.
"""
import json
import math
import mimetypes
import os
import re
import secrets
import sys
import threading
import traceback
from contextlib import closing, contextmanager
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pyodbc

HOST = os.environ.get("SPACE_SWEEPER_HOST", "localhost")
PORT = int(os.environ.get("SPACE_SWEEPER_PORT", "5000"))
CONN_STR = os.environ.get(
    "SPACE_SWEEPER_DB",
    "DRIVER={ODBC Driver 17 for SQL Server};SERVER=.;DATABASE=SpaceSweeperDB;"
    "Trusted_Connection=yes;TrustServerCertificate=yes",
)

GAME_ROOT = Path(__file__).resolve().parent.parent      # папка с index.html
STATIC_ALLOWED = ("index.html", "css", "js", "characters")  # что разрешено раздавать
RANK_NAMES = ["D", "C", "B", "A", "S", "SS", "SSS"]
MAX_BODY_BYTES = 128 * 1024
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
DEFAULT_SETTINGS = {"musicVolume": 0.6, "sfxVolume": 0.8, "theme": "dark"}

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


@contextmanager
def transaction():
    """Подключение с явной транзакцией: commit при успехе, rollback при ошибке."""
    conn = pyodbc.connect(CONN_STR, autocommit=False)
    try:
        yield conn
        conn.commit()
    except Exception:
        try:
            conn.rollback()
        except pyodbc.Error:
            pass
        raise
    finally:
        conn.close()


def error_text(e: pyodbc.Error) -> str:
    """Текст ошибки SQL Server без обёртки ODBC."""
    return str(e.args[1]) if len(e.args) > 1 else str(e)


def sql_error_message(e: pyodbc.Error):
    """Достаёт номер и текст ошибки из THROW в хранимой процедуре."""
    text = error_text(e)
    num = re.search(r"\((\d+)\)\s*\(SQLExecDirectW\)", text)
    msg = re.search(r"\[SQL Server\](.*?)\s*\(\d+\)\s*\(SQLExecDirectW\)", text, re.S)
    return (int(num.group(1)) if num else 0), (msg.group(1).strip() if msg else text)


def issue_token(player_id: int, nickname: str):
    token = secrets.token_hex(24)
    with TOKENS_LOCK:
        TOKENS[token] = player_id
    return {"token": token, "playerId": player_id, "nickname": nickname}


# ------------------------------------------------------------------ валидация

def _iso(value):
    """Дата/время SQL Server -> строка ISO 8601 для JSON."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat(timespec="seconds")
    return str(value)


def _text_value(value, label, min_len, max_len, *, strip=True):
    if not isinstance(value, str):
        raise ApiError(400, f"Поле «{label}» должно быть строкой")
    if strip:
        value = value.strip()
    if not min_len <= len(value) <= max_len:
        raise ApiError(400, f"Поле «{label}» должно содержать от {min_len} до {max_len} символов")
    return value


def _int_value(value, label, minimum, maximum):
    if isinstance(value, bool):
        raise ApiError(400, f"Поле «{label}» должно быть целым числом")
    if isinstance(value, float):
        if not math.isfinite(value) or not value.is_integer():
            raise ApiError(400, f"Поле «{label}» должно быть целым числом")
        value = int(value)
    elif isinstance(value, str):
        text = value.strip()
        if not re.fullmatch(r"[+-]?\d{1,10}", text):
            raise ApiError(400, f"Поле «{label}» должно быть целым числом")
        value = int(text)
    elif not isinstance(value, int):
        raise ApiError(400, f"Поле «{label}» должно быть целым числом")
    if not minimum <= value <= maximum:
        raise ApiError(400, f"Поле «{label}» должно быть в диапазоне от {minimum} до {maximum}")
    return value


def _int_field(body, key, label, minimum, maximum, *, required=True, default=None):
    if key not in body or body[key] is None:
        if required:
            raise ApiError(400, f"Не указано поле «{label}»")
        return default
    return _int_value(body[key], label, minimum, maximum)


def _float_value(value, label, minimum, maximum):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ApiError(400, f"Поле «{label}» должно быть числом")
    value = float(value)
    if not math.isfinite(value) or not minimum <= value <= maximum:
        raise ApiError(400, f"Поле «{label}» должно быть в диапазоне от {minimum} до {maximum}")
    return value


def _bool_value(value, label):
    if isinstance(value, bool):
        return value
    if isinstance(value, int) and value in (0, 1):
        return bool(value)
    raise ApiError(400, f"Поле «{label}» должно быть логическим")


def _rank_id(body):
    raw = body.get("maxRank", "D")
    if raw is None:
        raw = "D"
    if not isinstance(raw, str):
        raise ApiError(400, "Поле «maxRank» должно быть строкой")
    rank = raw.strip().upper()
    if rank not in RANK_NAMES:
        raise ApiError(400, "Некорректный ранг")
    return RANK_NAMES.index(rank)


def _platform(body):
    raw = body.get("platform", "desktop")
    if raw is None:
        raw = "desktop"
    if not isinstance(raw, str):
        raise ApiError(400, "Поле «platform» должно быть строкой")
    platform = raw.strip().lower()
    if platform not in ("desktop", "touch"):
        raise ApiError(400, "Некорректная платформа")
    return platform


# ------------------------------------------------------------------ сессии

def _detail_list(body, key, label, max_items):
    value = body.get(key)
    if value is None:
        return []
    if not isinstance(value, list):
        raise ApiError(400, f"Поле «{label}» должно быть массивом")
    if len(value) > max_items:
        raise ApiError(400, f"Поле «{label}»: максимум {max_items} записей")
    for i, item in enumerate(value, 1):
        if not isinstance(item, dict):
            raise ApiError(400, f"Элемент {i} поля «{label}» должен быть объектом")
    return value


def _parse_details(body):
    """Разбирает необязательную детальную статистику забега."""
    details = {"styles": [], "weapons": [], "bonuses": [], "bossFights": []}

    seen = set()
    for item in _detail_list(body, "styles", "styles", 16):
        code = _text_value(item.get("styleCode"), "styleCode", 1, 20)
        if code in seen:
            raise ApiError(400, f"Стиль «{code}» указан дважды")
        seen.add(code)
        details["styles"].append({
            "styleCode": code,
            "timeUsedSec": _int_field(item, "timeUsedSec", "timeUsedSec", 0, 10_000_000,
                                      required=False, default=0),
            "switchCount": _int_field(item, "switchCount", "switchCount", 0, 10_000_000,
                                      required=False, default=0),
        })

    seen = set()
    for item in _detail_list(body, "weapons", "weapons", 64):
        weapon_id = _int_field(item, "weaponId", "weaponId", 1, 255)
        if weapon_id in seen:
            raise ApiError(400, f"Оружие {weapon_id} указано дважды")
        seen.add(weapon_id)
        details["weapons"].append({
            "weaponId": weapon_id,
            "shotsFired": _int_field(item, "shotsFired", "shotsFired", 0, 10_000_000,
                                     required=False, default=0),
            "kills": _int_field(item, "kills", "kills", 0, 10_000_000,
                                required=False, default=0),
        })

    seen = set()
    for item in _detail_list(body, "bonuses", "bonuses", 32):
        code = _text_value(item.get("bonusCode"), "bonusCode", 1, 20)
        if code in seen:
            raise ApiError(400, f"Бонус «{code}» указан дважды")
        seen.add(code)
        details["bonuses"].append({
            "bonusCode": code,
            "pickedCount": _int_field(item, "pickedCount", "pickedCount", 0, 10_000_000,
                                      required=False, default=0),
        })

    seen = set()
    for item in _detail_list(body, "bossFights", "bossFights", 200):
        boss_id = _int_field(item, "bossId", "bossId", 1, 255)
        fight_number = _int_field(item, "fightNumber", "fightNumber", 1, 255)
        if fight_number in seen:
            raise ApiError(400, f"Бой с боссом №{fight_number} указан дважды")
        seen.add(fight_number)
        parries = _int_field(item, "parries", "parries", 0, 10_000_000, required=False, default=0)
        perfect = _int_field(item, "perfectParries", "perfectParries", 0, 10_000_000,
                             required=False, default=0)
        if perfect > parries:
            raise ApiError(400, "perfectParries не может превышать parries")
        defeated = item.get("isDefeated", False)
        details["bossFights"].append({
            "bossId": boss_id,
            "fightNumber": fight_number,
            "isDefeated": _bool_value(defeated, "isDefeated"),
            "durationSec": _int_field(item, "durationSec", "durationSec", 0, 86_400,
                                      required=False, default=0),
            "phaseReached": _int_field(item, "phaseReached", "phaseReached", 1, 3,
                                       required=False, default=1),
            "parries": parries,
            "perfectParries": perfect,
        })

    return details


def _insert_details(conn, session_id, details):
    """Сохраняет детальную статистику сессии (только если она передана)."""
    if not any(details.values()):
        return

    try:
        if details["styles"]:
            ids = {r.StyleCode: int(r.StyleID)
                   for r in conn.execute("SELECT StyleCode, StyleID FROM dbo.Styles").fetchall()}
            for item in details["styles"]:
                style_id = ids.get(item["styleCode"])
                if style_id is None:
                    raise ApiError(400, f"Неизвестный стиль: {item['styleCode']}")
                conn.execute(
                    "INSERT INTO dbo.SessionStyles (SessionID, StyleID, TimeUsedSec, SwitchCount) "
                    "VALUES (?, ?, ?, ?)",
                    session_id, style_id, item["timeUsedSec"], item["switchCount"],
                )

        if details["weapons"]:
            known = {int(r.WeaponID) for r in conn.execute("SELECT WeaponID FROM dbo.Weapons").fetchall()}
            for item in details["weapons"]:
                if item["weaponId"] not in known:
                    raise ApiError(400, f"Неизвестное оружие: {item['weaponId']}")
                conn.execute(
                    "INSERT INTO dbo.SessionWeapons (SessionID, WeaponID, ShotsFired, Kills) "
                    "VALUES (?, ?, ?, ?)",
                    session_id, item["weaponId"], item["shotsFired"], item["kills"],
                )

        if details["bonuses"]:
            ids = {r.BonusCode: int(r.BonusTypeID)
                   for r in conn.execute("SELECT BonusCode, BonusTypeID FROM dbo.BonusTypes").fetchall()}
            for item in details["bonuses"]:
                bonus_id = ids.get(item["bonusCode"])
                if bonus_id is None:
                    raise ApiError(400, f"Неизвестный бонус: {item['bonusCode']}")
                conn.execute(
                    "INSERT INTO dbo.SessionBonuses (SessionID, BonusTypeID, PickedCount) "
                    "VALUES (?, ?, ?)",
                    session_id, bonus_id, item["pickedCount"],
                )

        if details["bossFights"]:
            known = {int(r.BossID) for r in conn.execute("SELECT BossID FROM dbo.Bosses").fetchall()}
            for item in details["bossFights"]:
                if item["bossId"] not in known:
                    raise ApiError(400, f"Неизвестный босс: {item['bossId']}")
                conn.execute(
                    "INSERT INTO dbo.BossFights (SessionID, BossID, FightNumber, IsDefeated, "
                    "DurationSec, PhaseReached, Parries, PerfectParries) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    session_id, item["bossId"], item["fightNumber"],
                    1 if item["isDefeated"] else 0, item["durationSec"],
                    item["phaseReached"], item["parries"], item["perfectParries"],
                )
    except (pyodbc.IntegrityError, pyodbc.DataError) as e:
        # Повтор строки, нарушение CHECK или переполнение столбца
        raise ApiError(400, "Некорректная статистика сессии") from e


def _read_settings(conn, player_id):
    row = conn.execute(
        "SELECT MusicVolume, SfxVolume, Theme FROM dbo.PlayerSettings WHERE PlayerID=?",
        player_id,
    ).fetchone()
    if not row:
        return dict(DEFAULT_SETTINGS)
    return {
        "musicVolume": round(float(row.MusicVolume), 2),
        "sfxVolume": round(float(row.SfxVolume), 2),
        "theme": str(row.Theme),
    }


def _read_stats(conn, player_id):
    row = conn.execute(
        "SELECT GamesPlayed, HighScore, TotalScore, TotalPlaySec, BossesDefeated "
        "FROM dbo.vw_PlayerStats WHERE PlayerID=?",
        player_id,
    ).fetchone()
    stats = {
        "gamesPlayed": int(row.GamesPlayed) if row else 0,
        "highScore": int(row.HighScore) if row else 0,
        "totalScore": int(row.TotalScore) if row else 0,
        "totalPlaySec": int(row.TotalPlaySec) if row else 0,
        "bossesDefeated": int(row.BossesDefeated) if row else 0,
    }
    balance_row = conn.execute(
        "SELECT Balance FROM dbo.vw_PlayerBalance WHERE PlayerID=?", player_id
    ).fetchone()
    balance = int(balance_row.Balance) if balance_row else 0
    return stats, balance


# ------------------------------------------------------------------ API

def api_health(_body, _pid, _query=None):
    with db() as c:
        c.execute("SELECT 1").fetchone()
    return {"ok": True}


def api_register(body, _pid, _query=None):
    nick_raw = body.get("nickname")
    pwd_raw = body.get("password")
    if not isinstance(nick_raw, str) or not isinstance(pwd_raw, str):
        raise ApiError(400, "Укажите ник и пароль")
    nick = nick_raw.strip()
    pwd = pwd_raw
    if not 3 <= len(nick) <= 30:
        raise ApiError(400, "Ник должен быть от 3 до 30 символов")
    if any(ord(ch) < 32 for ch in nick):
        raise ApiError(400, "Ник содержит недопустимые символы")
    if not 4 <= len(pwd) <= 100:
        raise ApiError(400, "Пароль должен быть от 4 до 100 символов")

    email = None
    email_raw = body.get("email")
    if email_raw is not None:
        if not isinstance(email_raw, str):
            raise ApiError(400, "Поле «email» должно быть строкой")
        email = email_raw.strip() or None
        if email is not None and (len(email) > 100 or not EMAIL_RE.fullmatch(email)):
            raise ApiError(400, "Некорректный email")

    try:
        with db() as c:
            row = c.execute(
                "EXEC dbo.sp_RegisterPlayer @Nickname=?, @Email=?, @Password=?",
                nick, email, pwd,
            ).fetchone()
    except pyodbc.IntegrityError as e:
        if "Players_Email" in error_text(e):
            raise ApiError(409, "Этот email уже используется")
        raise ApiError(409, "Такой ник уже занят")
    if not row:
        raise ApiError(500, "Не удалось создать игрока")
    return issue_token(int(row.PlayerID), nick)


def api_login(body, _pid, _query=None):
    nick_raw = body.get("nickname")
    pwd_raw = body.get("password")
    if not isinstance(nick_raw, str) or not isinstance(pwd_raw, str):
        raise ApiError(400, "Укажите ник и пароль")
    nick = nick_raw.strip()
    pwd = pwd_raw
    if not nick or not pwd:
        raise ApiError(400, "Укажите ник и пароль")
    if len(pwd) > 100:
        raise ApiError(400, "Слишком длинный пароль")

    with db() as c:
        row = c.execute(
            "EXEC dbo.sp_LoginPlayer @Nickname=?, @Password=?", nick, pwd
        ).fetchone()
    if not row:
        raise ApiError(401, "Неверный ник или пароль")
    return issue_token(int(row.PlayerID), row.Nickname)


def api_logout(_body, _pid, _query=None):
    # Удаление токена выполняет обработчик запроса до вызова этого метода.
    return {"ok": True}


def api_me(_body, pid, _query=None):
    with db() as c:
        row = c.execute(
            "SELECT Nickname, RegisteredAt FROM dbo.Players WHERE PlayerID=?", pid
        ).fetchone()
        if not row:
            raise ApiError(401, "Игрок не найден")
        settings = _read_settings(c, pid)
        stats, balance = _read_stats(c, pid)
    return {
        "playerId": pid,
        "nickname": row.Nickname,
        "registeredAt": _iso(row.RegisteredAt),
        "settings": settings,
        "stats": stats,
        "balance": balance,
    }


def api_get_settings(_body, pid, _query=None):
    with db() as c:
        return _read_settings(c, pid)


def api_save_settings(body, pid, _query=None):
    with db() as c:
        current = _read_settings(c, pid)
        changed = False

        for primary, alias, key in (("musicVolume", "music", "musicVolume"),
                                    ("sfxVolume", "sfx", "sfxVolume")):
            if primary not in body and alias not in body:
                continue
            raw = body[primary] if primary in body else body[alias]
            if raw is None:
                continue
            current[key] = round(_float_value(raw, key, 0, 1), 2)
            changed = True

        if "theme" in body and body["theme"] is not None:
            raw = body["theme"]
            if not isinstance(raw, str):
                raise ApiError(400, "Поле «theme» должно быть строкой")
            theme = raw.strip().lower()
            if theme not in ("dark", "light"):
                raise ApiError(400, "Тема должна быть dark или light")
            current["theme"] = theme
            changed = True

        if not changed:
            raise ApiError(400, "Не передано ни одного параметра настроек")

        c.execute(
            "EXEC dbo.sp_SaveSettings @PlayerID=?, @MusicVolume=?, @SfxVolume=?, @Theme=?",
            pid, current["musicVolume"], current["sfxVolume"], current["theme"],
        )
        return _read_settings(c, pid)


def api_stats(_body, pid, _query=None):
    with db() as c:
        stats, balance = _read_stats(c, pid)
    return {**stats, "balance": balance}


def api_shop(_body, pid, _query=None):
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


def api_buy(body, pid, _query=None):
    code = body.get("upgradeCode")
    if not isinstance(code, str) or not code.strip():
        raise ApiError(400, "Не указан код улучшения")
    code = _text_value(code, "upgradeCode", 1, 20)
    try:
        with db() as c:
            row = c.execute(
                "EXEC dbo.sp_BuyUpgrade @PlayerID=?, @UpgradeCode=?", pid, code
            ).fetchone()
    except pyodbc.Error as e:
        num, msg = sql_error_message(e)
        if 50001 <= num <= 50004:
            raise ApiError(400, msg)
        raise
    if not row:
        raise ApiError(500, "Не удалось выполнить покупку")
    return {"level": int(row.NewLevel), "balance": int(row.Balance)}


def _result_fields(body):
    score = _int_field(body, "score", "score", 0, 100_000, required=False, default=0)
    duration = _int_field(body, "durationSec", "durationSec", 0, 86_400,
                          required=False, default=0)
    return score, duration, _rank_id(body), _platform(body), _parse_details(body)


def api_save_session(body, pid, _query=None):
    score, duration, rank_id, platform, details = _result_fields(body)

    with transaction() as c:
        cur = c.execute(
            "EXEC dbo.sp_SaveGameResult @PlayerID=?, @Score=?, @MaxRankID=?, "
            "@DurationSec=?, @Platform=?",
            pid, score, rank_id, duration, platform,
        )
        row = cur.fetchone()
        cur.close()
        if not row:
            raise ApiError(500, "Не удалось сохранить результат")
        session_id = int(row.SessionID)
        _insert_details(c, session_id, details)

    return {"sessionId": session_id, "creditsEarned": score}


def api_start_session(body, pid, _query=None):
    platform = _platform(body)
    with db() as c:
        cur = c.execute("EXEC dbo.sp_StartSession @PlayerID=?, @Platform=?", pid, platform)
        row = cur.fetchone()
        cur.close()
        if not row:
            raise ApiError(500, "Не удалось начать сессию")
        session_id = int(row.SessionID)
        started = c.execute(
            "SELECT StartedAt FROM dbo.GameSessions WHERE SessionID=?", session_id
        ).fetchone()
    return {
        "sessionId": session_id,
        "platform": platform,
        "startedAt": _iso(started.StartedAt) if started else None,
    }


def api_finish_session(body, pid, _query=None):
    session_id = _int_field(body, "sessionId", "sessionId", 1, 2_147_483_647)
    score = _int_field(body, "score", "score", 0, 100_000, required=False, default=0)
    rank_id = _rank_id(body)
    details = _parse_details(body)

    with transaction() as c:
        row = c.execute(
            "SELECT PlayerID, EndedAt FROM dbo.GameSessions WITH (UPDLOCK, HOLDLOCK) "
            "WHERE SessionID=?",
            session_id,
        ).fetchone()
        if not row or int(row.PlayerID) != pid:
            raise ApiError(404, "Сессия не найдена")
        if row.EndedAt is not None:
            raise ApiError(409, "Сессия уже завершена")

        c.execute(
            "EXEC dbo.sp_FinishSession @SessionID=?, @Score=?, @MaxRankID=?",
            session_id, score, rank_id,
        )
        _insert_details(c, session_id, details)

        final = c.execute(
            "SELECT Score, DATEDIFF(SECOND, StartedAt, EndedAt) AS DurationSec, EndedAt "
            "FROM dbo.GameSessions WHERE SessionID=?",
            session_id,
        ).fetchone()

    return {
        "sessionId": session_id,
        "score": int(final.Score),
        "creditsEarned": int(final.Score),
        "durationSec": int(final.DurationSec),
        "endedAt": _iso(final.EndedAt),
    }


def api_session_history(_body, pid, query=None):
    query = query or {}
    limit = _int_field(query, "limit", "limit", 1, 100, required=False, default=20)
    offset = _int_field(query, "offset", "offset", 0, 1_000_000, required=False, default=0)

    with db() as c:
        total_row = c.execute(
            "SELECT COUNT(*) AS TotalCount FROM dbo.GameSessions "
            "WHERE PlayerID=? AND EndedAt IS NOT NULL",
            pid,
        ).fetchone()
        rows = c.execute(
            "SELECT gs.SessionID, gs.StartedAt, gs.EndedAt, gs.Score, r.RankName AS MaxRank, "
            "gs.Platform, DATEDIFF(SECOND, gs.StartedAt, gs.EndedAt) AS DurationSec "
            "FROM dbo.GameSessions gs "
            "JOIN dbo.Ranks r ON r.RankID = gs.MaxRankID "
            "WHERE gs.PlayerID=? AND gs.EndedAt IS NOT NULL "
            "ORDER BY gs.StartedAt DESC, gs.SessionID DESC "
            "OFFSET ? ROWS FETCH NEXT ? ROWS ONLY",
            pid, offset, limit,
        ).fetchall()

    return {
        "items": [{
            "sessionId": int(r.SessionID),
            "startedAt": _iso(r.StartedAt),
            "endedAt": _iso(r.EndedAt),
            "score": int(r.Score),
            "maxRank": r.MaxRank,
            "platform": r.Platform,
            "durationSec": int(r.DurationSec),
        } for r in rows],
        "limit": limit,
        "offset": offset,
        "total": int(total_row.TotalCount) if total_row else 0,
    }


def api_session_detail(_body, pid, query=None):
    session_id = _int_field(query or {}, "sessionId", "sessionId", 1, 2_147_483_647)

    with db() as c:
        row = c.execute(
            "SELECT gs.SessionID, gs.StartedAt, gs.EndedAt, gs.Score, r.RankName AS MaxRank, "
            "gs.Platform, CASE WHEN gs.EndedAt IS NOT NULL "
            "THEN DATEDIFF(SECOND, gs.StartedAt, gs.EndedAt) END AS DurationSec "
            "FROM dbo.GameSessions gs "
            "JOIN dbo.Ranks r ON r.RankID = gs.MaxRankID "
            "WHERE gs.SessionID=? AND gs.PlayerID=?",
            session_id, pid,
        ).fetchone()
        if not row:
            raise ApiError(404, "Сессия не найдена")

        styles = c.execute(
            "SELECT s.StyleCode, s.StyleName, ss.TimeUsedSec, ss.SwitchCount "
            "FROM dbo.SessionStyles ss JOIN dbo.Styles s ON s.StyleID = ss.StyleID "
            "WHERE ss.SessionID=? ORDER BY s.StyleID",
            session_id,
        ).fetchall()
        weapons = c.execute(
            "SELECT w.WeaponID, w.WeaponName, sw.ShotsFired, sw.Kills "
            "FROM dbo.SessionWeapons sw JOIN dbo.Weapons w ON w.WeaponID = sw.WeaponID "
            "WHERE sw.SessionID=? ORDER BY w.WeaponID",
            session_id,
        ).fetchall()
        bonuses = c.execute(
            "SELECT b.BonusCode, b.BonusName, sb.PickedCount "
            "FROM dbo.SessionBonuses sb JOIN dbo.BonusTypes b ON b.BonusTypeID = sb.BonusTypeID "
            "WHERE sb.SessionID=? ORDER BY b.BonusTypeID",
            session_id,
        ).fetchall()
        fights = c.execute(
            "SELECT bf.FightID, bf.BossID, b.BossName, bf.FightNumber, bf.IsDefeated, "
            "bf.DurationSec, bf.PhaseReached, bf.Parries, bf.PerfectParries "
            "FROM dbo.BossFights bf JOIN dbo.Bosses b ON b.BossID = bf.BossID "
            "WHERE bf.SessionID=? ORDER BY bf.FightNumber, bf.FightID",
            session_id,
        ).fetchall()

    return {
        "sessionId": int(row.SessionID),
        "startedAt": _iso(row.StartedAt),
        "endedAt": _iso(row.EndedAt),
        "score": int(row.Score),
        "maxRank": row.MaxRank,
        "platform": row.Platform,
        "durationSec": None if row.DurationSec is None else int(row.DurationSec),
        "status": "finished" if row.EndedAt is not None else "in_progress",
        "styles": [{
            "styleCode": r.StyleCode,
            "styleName": r.StyleName,
            "timeUsedSec": int(r.TimeUsedSec),
            "switchCount": int(r.SwitchCount),
        } for r in styles],
        "weapons": [{
            "weaponId": int(r.WeaponID),
            "weaponName": r.WeaponName,
            "shotsFired": int(r.ShotsFired),
            "kills": int(r.Kills),
        } for r in weapons],
        "bonuses": [{
            "bonusCode": r.BonusCode,
            "bonusName": r.BonusName,
            "pickedCount": int(r.PickedCount),
        } for r in bonuses],
        "bossFights": [{
            "fightId": int(r.FightID),
            "bossId": int(r.BossID),
            "bossName": r.BossName,
            "fightNumber": int(r.FightNumber),
            "isDefeated": bool(r.IsDefeated),
            "durationSec": int(r.DurationSec),
            "phaseReached": int(r.PhaseReached),
            "parries": int(r.Parries),
            "perfectParries": int(r.PerfectParries),
        } for r in fights],
    }


def api_leaderboard(_body, _pid, _query=None):
    with db() as c:
        rows = c.execute("SELECT Nickname, Score, MaxRank, PlayDate FROM dbo.vw_Top10").fetchall()
    return [{"nickname": r.Nickname, "score": int(r.Score), "maxRank": r.MaxRank,
             "date": r.PlayDate.strftime("%d.%m.%Y")} for r in rows]


# (метод, путь) -> (обработчик, нужен ли вход)
ROUTES = {
    ("GET", "/api/health"): (api_health, False),
    ("POST", "/api/register"): (api_register, False),
    ("POST", "/api/login"): (api_login, False),
    ("POST", "/api/logout"): (api_logout, False),
    ("GET", "/api/me"): (api_me, True),
    ("GET", "/api/settings"): (api_get_settings, True),
    ("POST", "/api/settings"): (api_save_settings, True),
    ("PUT", "/api/settings"): (api_save_settings, True),
    ("GET", "/api/stats"): (api_stats, True),
    ("GET", "/api/shop"): (api_shop, True),
    ("POST", "/api/shop/buy"): (api_buy, True),
    ("POST", "/api/sessions"): (api_save_session, True),
    ("POST", "/api/sessions/start"): (api_start_session, True),
    ("POST", "/api/sessions/finish"): (api_finish_session, True),
    ("GET", "/api/sessions/history"): (api_session_history, True),
    ("GET", "/api/sessions/detail"): (api_session_detail, True),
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
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
        self.send_header("Access-Control-Max-Age", "600")

    def _json(self, status, data, extra_headers=None):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for name, value in (extra_headers or {}).items():
            self.send_header(name, value)
        self._cors()
        self.end_headers()
        self.wfile.write(payload)

    def _token(self):
        header = self.headers.get("Authorization", "")
        match = re.match(r"^Bearer\s+(\S+)\s*$", header, re.I)
        return match.group(1) if match else None

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")

    def do_PUT(self):
        self._handle("PUT")

    def _handle(self, method):
        parsed = urlparse(self.path)
        path = parsed.path
        if path.startswith("/api/"):
            query = {k: v[-1] for k, v in parse_qs(parsed.query, keep_blank_values=True).items()}
            self._api(method, path, query)
        elif method == "GET":
            self._static(path)
        else:
            self._json(404, {"error": "Не найдено"})

    def _read_body(self):
        header = self.headers.get("Content-Length")
        if header is None:
            return {}
        try:
            length = int(header)
        except ValueError:
            raise ApiError(400, "Некорректный Content-Length")
        if length < 0:
            raise ApiError(400, "Некорректный Content-Length")
        if length > MAX_BODY_BYTES:
            raise ApiError(413, "Слишком большое тело запроса")
        if length == 0:
            return {}
        raw = self.rfile.read(length)
        if len(raw) != length:
            raise ApiError(400, "Неполное тело запроса")
        try:
            body = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            raise ApiError(400, "Некорректный JSON")
        if not isinstance(body, dict):
            raise ApiError(400, "Тело запроса должно быть JSON-объектом")
        return body

    def _api(self, method, path, query=None):
        route = ROUTES.get((method, path))
        if not route:
            allowed = sorted({m for (m, p) in ROUTES if p == path})
            if allowed:
                self._json(405, {"error": "Метод не поддерживается"},
                           {"Allow": ", ".join(allowed)})
            else:
                self._json(404, {"error": "Не найдено"})
            return

        handler, need_auth = route
        try:
            body = self._read_body() if method in ("POST", "PUT") else {}
        except ApiError as e:
            self._json(e.status, {"error": e.message})
            return

        token = self._token()
        with TOKENS_LOCK:
            pid = TOKENS.get(token) if token else None
            if path == "/api/logout" and token:
                TOKENS.pop(token, None)
        if need_auth and pid is None:
            self._json(401, {"error": "Требуется вход"})
            return

        try:
            result = handler(body, pid, query)
        except ApiError as e:
            self._json(e.status, {"error": e.message})
        except pyodbc.Error as e:
            print("Ошибка БД:", e)
            self._json(503, {"error": "Ошибка базы данных. Проверьте, что SQL Server запущен."})
        except Exception:
            traceback.print_exc()
            self._json(500, {"error": "Внутренняя ошибка сервера"})
        else:
            self._json(200, result)

    def _static(self, path):
        rel = "index.html" if path in ("", "/") else path.lstrip("/")
        parts = Path(rel).parts
        first = parts[0] if parts else ""
        target = (GAME_ROOT / rel).resolve()

        if not parts or any(part == ".." for part in parts):
            self.send_error(404)
            return

        if first == "index.html":
            inside = target == (GAME_ROOT / "index.html").resolve()
        else:
            # Проверяем уже разрешённый путь: так нельзя выйти из js/ или css/
            # через «..», обратные слэши или символические ссылки.
            inside = first in STATIC_ALLOWED and (GAME_ROOT / first).resolve() in target.parents
        if not inside or not target.is_file():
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
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)


class SweeperHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main():
    # В консоли Windows кодировка может не поддерживать эмодзи/некоторые символы.
    try:
        sys.stdout.reconfigure(errors="replace")
    except (AttributeError, ValueError):
        pass
    mimetypes.add_type("application/javascript", ".js")
    try:
        api_health(None, None)
        print("[OK] Подключение к SpaceSweeperDB установлено")
    except pyodbc.Error as e:
        print("[!] Нет подключения к БД:", e)
    server = SweeperHTTPServer((HOST, PORT), Handler)
    print(f"Игра: http://{HOST}:{PORT}   (Ctrl+C — остановить)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nОстановка сервера...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
