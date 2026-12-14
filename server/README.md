# Сервер приложений Space Sweeper

Средний уровень трёхуровневой архитектуры: браузер общается с сервером по HTTP/REST (JSON), сервер — с MS SQL Server через ODBC. Клиент не имеет прямого доступа к базе данных.

```
Браузер  ⇄  REST API (JSON)  ⇄  server/app.py  ⇄  ODBC  ⇄  SQL Server (SpaceSweeperDB)
```

## Запуск

1. Создайте базу данных: откройте [SpaceSweeperDB.sql](../database/SpaceSweeperDB.sql) в SSMS и выполните скрипт (F5).
   Если база уже создана прошлой версией скрипта, вместо пересоздания примените неразрушающее обновление [001_server_schema.sql](../database/migrations/001_server_schema.sql).
2. Установите зависимости:

   ```powershell
   pip install -r server/requirements.txt
   ```

3. Запустите сервер из корня проекта:

   ```powershell
   python server/app.py
   ```

4. Откройте <http://localhost:5000>. Сервер сам раздаёт `index.html`, `css/`, `js/` и `characters/`.

Строка подключения по умолчанию использует локальный экземпляр SQL Server и Windows-аутентификацию:

```text
DRIVER={ODBC Driver 17 for SQL Server};SERVER=.;DATABASE=SpaceSweeperDB;Trusted_Connection=yes;TrustServerCertificate=yes
```

При необходимости её можно переопределить (например, для SQL-пользователя или другого экземпляра):

```powershell
$env:SPACE_SWEEPER_DB = "DRIVER={ODBC Driver 17 for SQL Server};SERVER=.\SQLEXPRESS;DATABASE=SpaceSweeperDB;UID=sa;PWD=secret;TrustServerCertificate=yes"
python server/app.py
```

Дополнительные переменные окружения:

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `SPACE_SWEEPER_HOST` | `localhost` | Адрес, на котором слушает сервер |
| `SPACE_SWEEPER_PORT` | `5000` | Порт сервера |
| `SPACE_SWEEPER_DB` | строка выше | Строка подключения ODBC |

## Аутентификация

- `POST /api/register` и `POST /api/login` возвращают `token`.
- Дальше токен передаётся заголовком `Authorization: Bearer <token>`.
- Токены хранятся в памяти сервера. После перезапуска сервера нужно войти заново.
- `POST /api/logout` удаляет токен.

## API

Все ответы — JSON. Ошибки имеют вид `{"error": "текст"}`. Коды ответов: `200`, `400` — некорректные данные, `401` — нужен вход, `404` — не найдено, `405` — метод не поддерживается, `409` — конфликт (занятый ник/email/завершённая сессия), `413` — слишком большой запрос, `503` — нет связи с SQL Server.

| Метод | Путь | Вход | Что делает |
|---|---|---|---|
| GET | `/api/health` | — | Проверка доступности сервера и БД |
| POST | `/api/register` | `nickname`, `password`, `email?` | Регистрация, возвращает токен |
| POST | `/api/login` | `nickname`, `password` | Вход, возвращает токен |
| POST | `/api/logout` | — | Удаление текущего токена |
| GET | `/api/me` | вход | Профиль, настройки, статистика, баланс |
| GET | `/api/settings` | вход | Громкость музыки/звуков и тема |
| POST/PUT | `/api/settings` | вход; `musicVolume?`, `sfxVolume?`, `theme?` | Сохранение настроек |
| GET | `/api/stats` | вход | Статистика игрока и баланс кредитов |
| GET | `/api/shop` | вход | Баланс и витрина улучшений |
| POST | `/api/shop/buy` | вход; `upgradeCode` | Покупка следующего уровня улучшения |
| POST | `/api/sessions` | вход; результат забега | Сохранить завершённый забег одной операцией |
| POST | `/api/sessions/start` | вход; `platform?` | Начать сессию (для пошагового сохранения) |
| POST | `/api/sessions/finish` | вход; `sessionId`, `score`, `maxRank?`, детали? | Завершить ранее начатую сессию |
| GET | `/api/sessions/history` | вход; `limit?`, `offset?` | История завершённых забегов |
| GET | `/api/sessions/detail` | вход; `sessionId` | Полная статистика одной сессии |
| GET | `/api/leaderboard` | — | Общая таблица рекордов (топ-10) |

### Регистрация и вход

```http
POST /api/register
Content-Type: application/json

{"nickname": "Dante", "password": "rebellion", "email": "dante@example.com"}
```

Ответ:

```json
{"token": "…", "playerId": 4, "nickname": "Dante"}
```

Email необязателен. Пароль передаётся по HTTP только в учебном локальном запуске; при публикации следует использовать HTTPS.

### Сохранение забега

Минимальный запрос (его отправляет текущий клиент):

```json
{
  "score": 184,
  "maxRank": "SS",
  "durationSec": 420,
  "platform": "desktop"
}
```

Ответ:

```json
{"sessionId": 12, "creditsEarned": 184}
```

Дополнительно можно передать детальную статистику. Тогда она сохранится в `SessionStyles`, `SessionWeapons`, `SessionBonuses` и `BossFights` в той же транзакции, что и сама сессия:

```json
{
  "score": 184,
  "maxRank": "SS",
  "durationSec": 420,
  "platform": "desktop",
  "styles": [
    {"styleCode": "trickster", "timeUsedSec": 120, "switchCount": 5},
    {"styleCode": "gunslinger", "timeUsedSec": 250, "switchCount": 6}
  ],
  "weapons": [
    {"weaponId": 1, "shotsFired": 540, "kills": 70},
    {"weaponId": 3, "shotsFired": 25, "kills": 30}
  ],
  "bonuses": [
    {"bonusCode": "shield", "pickedCount": 4},
    {"bonusCode": "x2", "pickedCount": 5}
  ],
  "bossFights": [
    {
      "bossId": 1,
      "fightNumber": 1,
      "isDefeated": true,
      "durationSec": 48,
      "phaseReached": 3,
      "parries": 9,
      "perfectParries": 4
    }
  ]
}
```

Коды стилей и бонусов берутся из справочников (`trickster`, `shield` и т. п.), идентификаторы оружия и боссов — из `Weapons` и `Bosses`. Неизвестные коды/идентификаторы и повторяющиеся записи отклоняются с `400`, сессия при этом не сохраняется.

### Пошаговое сохранение сессии

```http
POST /api/sessions/start
```

```json
{"sessionId": 13, "platform": "desktop", "startedAt": "2026-12-14T18:00:00"}
```

```http
POST /api/sessions/finish
Content-Type: application/json

{"sessionId": 13, "score": 121, "maxRank": "A"}
```

Завершить можно только свою и ещё не завершённую сессию. `finish` принимает те же необязательные поля детальной статистики, что и `POST /api/sessions`.

### Настройки

`GET /api/settings`:

```json
{"musicVolume": 0.6, "sfxVolume": 0.8, "theme": "dark"}
```

`POST /api/settings` или `PUT /api/settings` — можно передать только изменяемые поля. Допустимы имена `music`/`sfx` как псевдонимы `musicVolume`/`sfxVolume`:

```json
{"musicVolume": 0.4, "theme": "light"}
```

### История и детали

- `GET /api/sessions/history?limit=20&offset=0` — список завершённых сессий текущего игрока.
- `GET /api/sessions/detail?sessionId=12` — сессия, её стили, оружие, бонусы и бои с боссами.
- Оба метода требуют `Authorization: Bearer <token>` и возвращают данные только текущего игрока.

### Рекорды

`GET /api/leaderboard` возвращает топ-10 завершённых сессий:

```json
[{"nickname": "Dante", "score": 184, "maxRank": "SSS", "date": "01.12.2026"}]
```

## Валидация

Сервер проверяет типы и диапазоны полей до обращения к БД: ник — 3–30 символов, пароль — 4–100, email — до 100 символов, счёт — 0–100000, длительность — 0–86400 секунд, ранг — один из `D…SSS`, платформа — `desktop`/`touch`. Размер тела запроса ограничен 128 КБ. Данные пишутся параметризованными запросами; SQL-инъекции через JSON-поля невозможны.

## Тесты

```powershell
python -m unittest discover -s server/tests -v
```

Тесты не требуют запущенного SQL Server: база данных и токены подменяются в них на тестовые двойники. Проверяется HTTP-слой (маршруты, CORS, статика) и логика валидации/обработчиков.
