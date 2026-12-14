"""Тесты серверной части Space Sweeper.

SQL Server для запуска тестов не нужен: подключения к БД подменяются
тестовыми двойниками. Проверяются HTTP-слой, валидация и ключевые обработчики.
"""
import datetime
import http.client
import json
import sys
import threading
import unittest
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pyodbc

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server import app  # noqa: E402


class Ctx:
    """Контекстный менеджер для подмены db()/transaction()."""

    def __init__(self, value):
        self.value = value

    def __enter__(self):
        return self.value

    def __exit__(self, *exc):
        return False


class FakeCursor:
    def __init__(self, rows=None, one=None):
        self.rows = list(rows or [])
        self.one = one
        self.closed = False

    def fetchone(self):
        if self.one is not None:
            return self.one
        return self.rows[0] if self.rows else None

    def fetchall(self):
        return list(self.rows)

    def close(self):
        self.closed = True

    def nextset(self):
        return False


class DetailConnection:
    """Соединение, отвечающее на справочные SELECT-запросы при сохранении деталей."""

    def __init__(self, known=True):
        self.known = known
        self.calls = []

    def execute(self, sql, *params):
        self.calls.append((sql, params))
        if "FROM dbo.Styles" in sql:
            rows = [SimpleNamespace(StyleCode="trickster", StyleID=1)] if self.known else []
            return FakeCursor(rows)
        if "FROM dbo.Weapons" in sql:
            return FakeCursor([SimpleNamespace(WeaponID=1)] if self.known else [])
        if "FROM dbo.BonusTypes" in sql:
            return FakeCursor([SimpleNamespace(BonusCode="shield", BonusTypeID=1)] if self.known else [])
        if "FROM dbo.Bosses" in sql:
            return FakeCursor([SimpleNamespace(BossID=1)] if self.known else [])
        return FakeCursor()


class QuietHandler(app.Handler):
    def log_message(self, fmt, *args):
        pass


class ValidationTests(unittest.TestCase):
    def test_register_checks_types_and_lengths(self):
        cases = [
            ({"nickname": 123, "password": "1234"}, "Укажите"),
            ({"nickname": "ab", "password": "1234"}, "3 до 30"),
            ({"nickname": "Dante", "password": "123"}, "4 до 100"),
            ({"nickname": "Dante", "password": "1234", "email": "bad"}, "email"),
        ]
        for body, part in cases:
            with self.subTest(body=body):
                with self.assertRaises(app.ApiError) as ctx:
                    app.api_register(body, None)
                self.assertEqual(ctx.exception.status, 400)
                self.assertIn(part, ctx.exception.message)

    def test_register_accepts_trimmed_nickname(self):
        conn = MagicMock()
        conn.execute.return_value.fetchone.return_value = SimpleNamespace(PlayerID=8)
        with patch.object(app, "db", new=lambda: Ctx(conn)):
            result = app.api_register({"nickname": "  Dante  ", "password": "rebellion"}, None)
        self.assertEqual(result["playerId"], 8)
        self.assertEqual(result["nickname"], "Dante")
        self.assertTrue(result["token"])
        self.assertEqual(conn.execute.call_args.args[1], "Dante")

    def test_register_maps_duplicate_email_to_conflict(self):
        conn = MagicMock()
        conn.execute.side_effect = pyodbc.IntegrityError(
            "23000",
            "[23000] [Microsoft][ODBC Driver 17 for SQL Server][SQL Server]"
            "Violation of UNIQUE KEY constraint 'UX_Players_Email'. (2601) (SQLExecDirectW)",
        )
        with patch.object(app, "db", new=lambda: Ctx(conn)):
            with self.assertRaises(app.ApiError) as ctx:
                app.api_register(
                    {"nickname": "Dante", "password": "rebellion", "email": "dante@example.com"},
                    None,
                )
        self.assertEqual(ctx.exception.status, 409)
        self.assertIn("email", ctx.exception.message.lower())

    def test_login_returns_token_for_valid_player(self):
        conn = MagicMock()
        conn.execute.return_value.fetchone.return_value = SimpleNamespace(
            PlayerID=1, Nickname="Dante"
        )
        with patch.object(app, "db", new=lambda: Ctx(conn)):
            result = app.api_login({"nickname": "Dante", "password": "rebellion"}, None)
        self.assertEqual(result["playerId"], 1)
        self.assertEqual(result["nickname"], "Dante")
        self.assertIn(result["token"], app.TOKENS)

    def test_login_rejects_unknown_player(self):
        conn = MagicMock()
        conn.execute.return_value.fetchone.return_value = None
        with patch.object(app, "db", new=lambda: Ctx(conn)):
            with self.assertRaises(app.ApiError) as ctx:
                app.api_login({"nickname": "Nobody", "password": "rebellion"}, None)
        self.assertEqual(ctx.exception.status, 401)

    def test_rank_and_platform_are_validated(self):
        for body in ({"maxRank": "X"}, {"maxRank": 3}):
            with self.subTest(body=body):
                with self.assertRaises(app.ApiError):
                    app._rank_id(body)
        with self.assertRaises(app.ApiError):
            app._platform({"platform": "web"})
        self.assertEqual(app._rank_id({"maxRank": "ss"}), 5)
        self.assertEqual(app._platform({"platform": "TOUCH"}), "touch")

    def test_parse_details_normalizes_and_validates(self):
        details = app._parse_details({
            "styles": [{"styleCode": "trickster", "timeUsedSec": 12, "switchCount": 2}],
            "weapons": [{"weaponId": 1, "shotsFired": 30, "kills": 4}],
            "bonuses": [{"bonusCode": "shield", "pickedCount": 1}],
            "bossFights": [{
                "bossId": 1, "fightNumber": 1, "isDefeated": True,
                "durationSec": 20, "phaseReached": 2, "parries": 3, "perfectParries": 1,
            }],
        })
        self.assertEqual(details["styles"][0]["timeUsedSec"], 12)
        self.assertEqual(details["weapons"][0]["kills"], 4)
        self.assertTrue(details["bossFights"][0]["isDefeated"])

        bad_bodies = [
            {"styles": "not a list"},
            {"styles": [{"styleCode": "trickster"}, {"styleCode": "trickster"}]},
            {"weapons": [{"weaponId": "x"}]},
            {"bossFights": [{"bossId": 1, "fightNumber": 1, "parries": 1, "perfectParries": 2}]},
            {"bossFights": [{"bossId": 1, "fightNumber": 1, "isDefeated": "yes"}]},
        ]
        for body in bad_bodies:
            with self.subTest(body=body):
                with self.assertRaises(app.ApiError):
                    app._parse_details(body)

    def test_int_helpers_reject_bool_and_fraction(self):
        for value in (True, 1.5, "1.5", None, "abc"):
            with self.subTest(value=value):
                with self.assertRaises(app.ApiError):
                    app._int_value(value, "x", 0, 10)
        self.assertEqual(app._int_value("7", "x", 0, 10), 7)
        self.assertEqual(app._int_value(7.0, "x", 0, 10), 7)


class HandlerLogicTests(unittest.TestCase):
    def setUp(self):
        with app.TOKENS_LOCK:
            app.TOKENS.clear()

    def test_save_session_calls_procedure_and_returns_credits(self):
        conn = MagicMock()
        conn.execute.return_value.fetchone.return_value = SimpleNamespace(SessionID=42)
        with patch.object(app, "transaction", new=lambda: Ctx(conn)):
            result = app.api_save_session(
                {"score": 10, "durationSec": 5, "maxRank": "C", "platform": "touch"}, 7
            )
        self.assertEqual(result, {"sessionId": 42, "creditsEarned": 10})
        sql, *params = conn.execute.call_args.args
        self.assertIn("sp_SaveGameResult", sql)
        self.assertEqual(tuple(params), (7, 10, 1, 5, "touch"))

    def test_save_session_rejects_too_large_score(self):
        with self.assertRaises(app.ApiError) as ctx:
            app.api_save_session({"score": 100_001}, 7)
        self.assertEqual(ctx.exception.status, 400)

    def test_insert_details_writes_related_tables(self):
        conn = DetailConnection()
        app._insert_details(conn, 5, {
            "styles": [{"styleCode": "trickster", "timeUsedSec": 12, "switchCount": 2}],
            "weapons": [{"weaponId": 1, "shotsFired": 30, "kills": 4}],
            "bonuses": [{"bonusCode": "shield", "pickedCount": 1}],
            "bossFights": [{
                "bossId": 1, "fightNumber": 1, "isDefeated": True,
                "durationSec": 20, "phaseReached": 2, "parries": 3, "perfectParries": 1,
            }],
        })
        inserts = [(sql, params) for sql, params in conn.calls if sql.startswith("INSERT")]
        self.assertEqual(len(inserts), 4)
        self.assertIn(("SessionStyles", (5, 1, 12, 2)), [
            (sql.split("dbo.")[1].split(" ")[0], params) for sql, params in inserts
        ])
        self.assertIn((5, 1, 30, 4), [params for _, params in inserts])
        self.assertIn((5, 1, 1), [params for _, params in inserts])
        self.assertIn((5, 1, 1, 1, 20, 2, 3, 1), [params for _, params in inserts])

    def test_insert_details_rolls_back_on_unknown_style(self):
        conn = DetailConnection(known=False)
        with self.assertRaises(app.ApiError) as ctx:
            app._insert_details(conn, 5, {
                "styles": [{"styleCode": "unknown", "timeUsedSec": 1, "switchCount": 0}],
                "weapons": [], "bonuses": [], "bossFights": [],
            })
        self.assertEqual(ctx.exception.status, 400)
        self.assertFalse(any(sql.startswith("INSERT") for sql, _ in conn.calls))

    def test_finish_session_returns_final_data(self):
        lock_row = MagicMock()
        lock_row.fetchone.return_value = SimpleNamespace(PlayerID=7, EndedAt=None)
        finish_call = MagicMock()
        final_row = MagicMock()
        final_row.fetchone.return_value = SimpleNamespace(
            Score=99, DurationSec=42, EndedAt=datetime.datetime(2026, 12, 14, 18, 0, 0)
        )
        conn = MagicMock()
        conn.execute.side_effect = [lock_row, finish_call, final_row]
        with patch.object(app, "transaction", new=lambda: Ctx(conn)):
            result = app.api_finish_session({"sessionId": 13, "score": 99, "maxRank": "A"}, 7)
        self.assertEqual(result["sessionId"], 13)
        self.assertEqual(result["score"], 99)
        self.assertEqual(result["durationSec"], 42)
        self.assertIn("sp_FinishSession", conn.execute.call_args_list[1].args[0])

    def test_finish_session_does_not_touch_foreign_session(self):
        lock_row = MagicMock()
        lock_row.fetchone.return_value = SimpleNamespace(PlayerID=8, EndedAt=None)
        conn = MagicMock()
        conn.execute.side_effect = [lock_row]
        with patch.object(app, "transaction", new=lambda: Ctx(conn)):
            with self.assertRaises(app.ApiError) as ctx:
                app.api_finish_session({"sessionId": 13}, 7)
        self.assertEqual(ctx.exception.status, 404)
        self.assertEqual(conn.execute.call_count, 1)

    def test_finish_session_rejects_already_finished(self):
        lock_row = MagicMock()
        lock_row.fetchone.return_value = SimpleNamespace(
            PlayerID=7, EndedAt=datetime.datetime(2026, 12, 14, 18, 0, 0)
        )
        conn = MagicMock()
        conn.execute.side_effect = [lock_row]
        with patch.object(app, "transaction", new=lambda: Ctx(conn)):
            with self.assertRaises(app.ApiError) as ctx:
                app.api_finish_session({"sessionId": 13}, 7)
        self.assertEqual(ctx.exception.status, 409)
        self.assertEqual(conn.execute.call_count, 1)

    def test_settings_update_merges_current_values(self):
        first = MagicMock()
        first.fetchone.return_value = SimpleNamespace(
            MusicVolume=Decimal("0.60"), SfxVolume=Decimal("0.80"), Theme="dark"
        )
        after = MagicMock()
        after.fetchone.return_value = SimpleNamespace(
            MusicVolume=Decimal("0.40"), SfxVolume=Decimal("0.80"), Theme="light"
        )
        conn = MagicMock()
        conn.execute.side_effect = [first, MagicMock(), after]
        with patch.object(app, "db", new=lambda: Ctx(conn)):
            result = app.api_save_settings({"music": 0.4, "theme": "light"}, 3)
        self.assertEqual(result, {"musicVolume": 0.4, "sfxVolume": 0.8, "theme": "light"})
        params = conn.execute.call_args_list[1].args[1:]
        self.assertEqual(params, (3, 0.4, 0.8, "light"))

    def test_settings_rejects_empty_update(self):
        conn = MagicMock()
        conn.execute.return_value.fetchone.return_value = SimpleNamespace(
            MusicVolume=Decimal("0.60"), SfxVolume=Decimal("0.80"), Theme="dark"
        )
        with patch.object(app, "db", new=lambda: Ctx(conn)):
            with self.assertRaises(app.ApiError) as ctx:
                app.api_save_settings({}, 3)
        self.assertEqual(ctx.exception.status, 400)

    def test_buy_maps_procedure_throw_to_bad_request(self):
        conn = MagicMock()
        conn.execute.side_effect = pyodbc.Error(
            "42000",
            "[42000] [Microsoft][ODBC Driver 17 for SQL Server][SQL Server]"
            "Not enough credits (50004) (SQLExecDirectW)",
        )
        with patch.object(app, "db", new=lambda: Ctx(conn)):
            with self.assertRaises(app.ApiError) as ctx:
                app.api_buy({"upgradeCode": "engine"}, 1)
        self.assertEqual(ctx.exception.status, 400)
        self.assertIn("credits", ctx.exception.message)

    def test_history_returns_paginated_result(self):
        total = MagicMock()
        total.fetchone.return_value = SimpleNamespace(TotalCount=1)
        rows = MagicMock()
        rows.fetchall.return_value = [SimpleNamespace(
            SessionID=1, StartedAt=datetime.datetime(2026, 12, 1, 18, 0, 0),
            EndedAt=datetime.datetime(2026, 12, 1, 18, 7, 0), Score=184,
            MaxRank="SSS", Platform="desktop", DurationSec=420,
        )]
        conn = MagicMock()
        conn.execute.side_effect = [total, rows]
        with patch.object(app, "db", new=lambda: Ctx(conn)):
            result = app.api_session_history(None, 1, {"limit": "5", "offset": "0"})
        self.assertEqual(result["total"], 1)
        self.assertEqual(result["items"][0]["score"], 184)
        self.assertEqual(result["items"][0]["durationSec"], 420)
        self.assertEqual(result["limit"], 5)


class HttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = app.SweeperHTTPServer(("127.0.0.1", 0), QuietHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)

    def setUp(self):
        with app.TOKENS_LOCK:
            app.TOKENS.clear()

    def request(self, method, path, body=None, token=None, raw_body=None, headers=None):
        payload = None
        headers = dict(headers or {})
        if raw_body is not None:
            payload = raw_body if isinstance(raw_body, bytes) else raw_body.encode("utf-8")
            headers.setdefault("Content-Type", "application/json")
        elif body is not None:
            payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
            headers.setdefault("Content-Type", "application/json")
        if token:
            headers["Authorization"] = "Bearer " + token
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request(method, path, body=payload, headers=headers)
            response = conn.getresponse()
            data = response.read()
            return response.status, dict(response.getheaders()), data
        finally:
            conn.close()

    @staticmethod
    def json_of(data):
        return json.loads(data.decode("utf-8"))

    def test_static_index_is_served(self):
        status, headers, data = self.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", headers.get("Content-Type", ""))
        self.assertIn(b"<!DOCTYPE html>", data)

    def test_static_path_traversal_is_blocked(self):
        status, _, _ = self.request("GET", "/js/../server/app.py")
        self.assertEqual(status, 404)

    def test_character_assets_are_served(self):
        status, headers, data = self.request("GET", "/characters/dante/dante.js")
        self.assertEqual(status, 200)
        self.assertIn("javascript", headers.get("Content-Type", ""))
        self.assertIn(b"DanteCharacter", data)

        status, headers, data = self.request("GET", "/characters/dante/styles/styles.css")
        self.assertEqual(status, 200)
        self.assertIn("text/css", headers.get("Content-Type", ""))

        status, headers, data = self.request("GET", "/characters/nero/nero.js")
        self.assertEqual(status, 200)
        self.assertIn(b"NeroCharacter", data)

        status, headers, data = self.request("GET", "/characters/nero/abilities.js")
        self.assertEqual(status, 200)
        self.assertIn(b"NeroAbilities", data)

        status, headers, data = self.request("GET", "/characters/nero/nero.css")
        self.assertEqual(status, 200)
        self.assertIn("text/css", headers.get("Content-Type", ""))

        status, _, _ = self.request("GET", "/js/StyleSwitching/styles.css")
        self.assertEqual(status, 404)

    def test_unknown_api_route_returns_json_404(self):
        status, headers, data = self.request("GET", "/api/unknown")
        self.assertEqual(status, 404)
        self.assertIn("application/json", headers.get("Content-Type", ""))
        self.assertIn("error", self.json_of(data))

    def test_wrong_method_returns_405_with_allow(self):
        status, headers, data = self.request("POST", "/api/health")
        self.assertEqual(status, 405)
        self.assertEqual(headers.get("Allow"), "GET")
        self.assertIn("error", self.json_of(data))

    def test_cors_preflight(self):
        status, headers, _ = self.request("OPTIONS", "/api/shop")
        self.assertEqual(status, 204)
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), "*")
        self.assertIn("PUT", headers.get("Access-Control-Allow-Methods", ""))
        self.assertIn("Authorization", headers.get("Access-Control-Allow-Headers", ""))

    def test_protected_route_requires_token(self):
        status, _, data = self.request("GET", "/api/shop")
        self.assertEqual(status, 401)
        self.assertIn("error", self.json_of(data))

    def test_health_ok_with_fake_db(self):
        conn = MagicMock()
        with patch.object(app, "db", new=lambda: Ctx(conn)):
            status, _, data = self.request("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(self.json_of(data), {"ok": True})

    def test_health_reports_database_error(self):
        conn = MagicMock()
        conn.execute.side_effect = pyodbc.Error("08001", "database is unavailable")
        with patch.object(app, "db", new=lambda: Ctx(conn)):
            status, _, data = self.request("GET", "/api/health")
        self.assertEqual(status, 503)
        self.assertIn("error", self.json_of(data))

    def test_invalid_json_body_returns_400(self):
        status, _, data = self.request("POST", "/api/register", raw_body=b"{not json")
        self.assertEqual(status, 400)
        self.assertEqual(self.json_of(data)["error"], "Некорректный JSON")

    def test_json_body_must_be_object(self):
        status, _, data = self.request("POST", "/api/register", body=[])
        self.assertEqual(status, 400)
        self.assertIn("JSON-объектом", self.json_of(data)["error"])

    def test_register_validation_over_http(self):
        status, _, data = self.request(
            "POST", "/api/register", body={"nickname": "ab", "password": "1234"}
        )
        self.assertEqual(status, 400)
        self.assertIn("Ник", self.json_of(data)["error"])

    def test_login_sets_token_and_logout_removes_it(self):
        conn = MagicMock()
        conn.execute.return_value.fetchone.return_value = SimpleNamespace(
            PlayerID=1, Nickname="Dante"
        )
        with patch.object(app, "db", new=lambda: Ctx(conn)):
            status, _, data = self.request(
                "POST", "/api/login", body={"nickname": "Dante", "password": "rebellion"}
            )
        self.assertEqual(status, 200)
        token = self.json_of(data)["token"]
        with app.TOKENS_LOCK:
            self.assertIn(token, app.TOKENS)

        status, _, _ = self.request("POST", "/api/logout", token=token)
        self.assertEqual(status, 200)
        with app.TOKENS_LOCK:
            self.assertNotIn(token, app.TOKENS)

        status, _, _ = self.request("GET", "/api/shop", token=token)
        self.assertEqual(status, 401)


if __name__ == "__main__":
    unittest.main()
