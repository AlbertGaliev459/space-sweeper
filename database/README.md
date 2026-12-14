# База данных Space Sweeper (ЛР №3)

Скрипт: [SpaceSweeperDB.sql](SpaceSweeperDB.sql). Как запустить: открыть в SSMS → **Execute (F5)**. Скрипт пересоздаёт БД `SpaceSweeperDB`, заполняет справочники и добавляет тестовые данные.

После создания БД запустите сервер приложений из корня проекта:

```powershell
pip install -r server/requirements.txt
python server/app.py
```

Документация API: [server/README.md](../server/README.md).

Если база уже была создана предыдущей версией скрипта, пересоздавать её не обязательно: примените неразрушающее обновление [migrations/001_server_schema.sql](migrations/001_server_schema.sql) (данные игроков и сессий сохраняются).

## 1–4. Архитектура

**Выбрана трёхуровневая клиент-серверная архитектура (3-Tier).**

| Уровень | Компонент | Назначение |
|---|---|---|
| Клиент | Браузер (HTML5 Canvas + JS) | Отрисовка игры, управление, UI. С базой данных напрямую не работает. |
| Сервер приложений | [server/app.py](../server/app.py) — Python, `http.server` + `pyodbc` | Регистрация и вход, проверка результатов, сохранение сессий и настроек, выдача таблицы рекордов. |
| Сервер БД | MS SQL Server — `SpaceSweeperDB` | Хранение игроков, настроек, сессий и статистики. |

Протоколы: Клиент ⇄ Сервер приложений — HTTPS (REST API, JSON); Сервер приложений ⇄ БД — SQL (TDS).

```mermaid
flowchart LR
  A["Клиент: браузер (HTML/CSS/JS, Canvas)"] -- "HTTPS / REST API (JSON)" --> B["Сервер приложений (REST API)"]
  B -- "SQL (TDS, порт 1433)" --> C[("MS SQL Server: SpaceSweeperDB")]
```

**Почему именно 3-Tier:** игра работает в браузере, а результаты и рекорды должны быть общими для всех игроков. Если клиент не имеет доступа к БД, нельзя подделать рекорд прямым SQL-запросом: сервер сам проверяет результат перед сохранением. Логику можно обновлять на сервере, не трогая клиент.
**Почему не другие варианты:** монолит — сейчас данные хранятся только в localStorage, общей таблицы рекордов нет. 2-Tier — браузер не может безопасно подключаться к СУБД. N-Tier, SOA и микросервисы — для такой небольшой системы это слишком сложно.

## 5–6. Сущности и связи

| Таблица | Назначение | PK | FK |
|---|---|---|---|
| Ranks | Ранги стиля D…SSS, пороги, множители | RankID | — |
| Styles | Стили Данте: Trickster/Swordmaster/Gunslinger/Royalguard | StyleID | — |
| Weapons | Пистолет, дробовик, ракетница, лазер | WeaponID | StyleID → Styles |
| BonusTypes | Щит, магнит, x2 | BonusTypeID | — |
| Bosses | Босс (Vergil): HP, прирост HP | BossID | — |
| Players | Игроки | PlayerID | — |
| PlayerSettings | Громкость, тема | PlayerID | PlayerID → Players |
| GameSessions | Сыгранные партии: очки, макс. ранг | SessionID | PlayerID → Players, MaxRankID → Ranks |
| SessionStyles | Время в каждом стиле | (SessionID, StyleID) | → GameSessions, → Styles |
| SessionWeapons | Выстрелы/убийства по оружию | (SessionID, WeaponID) | → GameSessions, → Weapons |
| SessionBonuses | Подобранные бонусы | (SessionID, BonusTypeID) | → GameSessions, → BonusTypes |
| BossFights | Бои с боссом в сессии | FightID | SessionID → GameSessions, BossID → Bosses |

Связи:
- **1:1** — Players – PlayerSettings
- **1:M** — Players – GameSessions, Ranks – GameSessions, Styles – Weapons, GameSessions – BossFights, Bosses – BossFights
- **M:N** — GameSessions – Styles (через SessionStyles), GameSessions – Weapons (через SessionWeapons), GameSessions – BonusTypes (через SessionBonuses)

Типы данных всех атрибутов указаны в SQL-скрипте и на диаграмме ниже.

## 7. ER-диаграмма (Crow's Foot)

```mermaid
erDiagram
  Players ||--|| PlayerSettings : "has"
  Players ||--o{ GameSessions : "plays"
  Ranks ||--o{ GameSessions : "max rank"
  GameSessions ||--o{ SessionStyles : ""
  Styles ||--o{ SessionStyles : ""
  GameSessions ||--o{ SessionWeapons : ""
  Weapons ||--o{ SessionWeapons : ""
  Styles ||--o{ Weapons : "owns"
  GameSessions ||--o{ SessionBonuses : ""
  BonusTypes ||--o{ SessionBonuses : ""
  GameSessions ||--o{ BossFights : "contains"
  Bosses ||--o{ BossFights : ""

  Players { int PlayerID PK
    nvarchar Nickname UK
    nvarchar Email UK
    varbinary PasswordHash
    datetime2 RegisteredAt }
  PlayerSettings { int PlayerID PK,FK
    decimal MusicVolume
    decimal SfxVolume
    varchar Theme }
  Ranks { tinyint RankID PK
    nvarchar RankName UK
    int Threshold
    decimal ScoreMultiplier }
  Styles { tinyint StyleID PK
    varchar StyleCode UK
    nvarchar StyleName
    char HotKey UK
    nvarchar Description }
  Weapons { tinyint WeaponID PK
    tinyint StyleID FK
    nvarchar WeaponName UK
    decimal Cooldown
    decimal Damage
    decimal Spread
    tinyint BulletCount
    tinyint BulletSpeed
    char HotKey }
  BonusTypes { tinyint BonusTypeID PK
    varchar BonusCode UK
    nvarchar BonusName
    decimal DurationSec }
  Bosses { tinyint BossID PK
    nvarchar BossName UK
    int BaseHP
    int HPStep
    int ScoreTrigger
    nvarchar IntroQuote }
  GameSessions { int SessionID PK
    int PlayerID FK
    datetime2 StartedAt
    datetime2 EndedAt
    int Score
    tinyint MaxRankID FK
    varchar Platform }
  SessionStyles { int SessionID PK,FK
    tinyint StyleID PK,FK
    int TimeUsedSec
    int SwitchCount }
  SessionWeapons { int SessionID PK,FK
    tinyint WeaponID PK,FK
    int ShotsFired
    int Kills }
  SessionBonuses { int SessionID PK,FK
    tinyint BonusTypeID PK,FK
    int PickedCount }
  BossFights { int FightID PK
    int SessionID FK
    tinyint BossID FK
    tinyint FightNumber
    bit IsDefeated
    int DurationSec
    tinyint PhaseReached
    int Parries
    int PerfectParries }
```

> Чтобы получить диаграмму в Visio/Draw.io для отчёта, проще всего сделать её в SSMS: **SpaceSweeperDB → Database Diagrams → New Database Diagram**, добавить все таблицы и сделать скриншот.

## 8–9. Нормализация и доказательство 3НФ

**Как приводили к нормальным формам:** в старом localStorage-хранилище запись рекорда (`{score, date}`) лежала внутри одного JSON-списка, а настройки — внутри JSON-объекта.
- **1НФ:** каждое значение хранится в отдельном столбце, у каждой таблицы есть PK.
- **2НФ:** статистика по стилям, оружию и бонусам вынесена в связующие таблицы с составным ключом. Названия стилей и оружия хранятся только в справочниках.
- **3НФ:** ранг (имя и множитель) зависит от RankID, а не от сессии, поэтому он вынесен в `Ranks`. Производные значения (рекорд игрока, общее время, число побеждённых боссов) не хранятся, а считаются в представлениях `vw_PlayerStats` и `vw_Top10`.

| Таблица | 1НФ (атомарность, PK) | 2НФ (нет частичных зависимостей) | 3НФ (нет транзитивных зависимостей) |
|---|---|---|---|
| Ranks | ✔ PK RankID | ✔ простой PK | ✔ Threshold и Multiplier зависят только от RankID |
| Styles | ✔ PK StyleID | ✔ простой PK | ✔ все атрибуты описывают только стиль |
| Weapons | ✔ PK WeaponID | ✔ простой PK | ✔ название стиля не хранится, есть только FK StyleID |
| BonusTypes | ✔ PK BonusTypeID | ✔ простой PK | ✔ |
| Bosses | ✔ PK BossID | ✔ простой PK | ✔ |
| Players | ✔ PK PlayerID | ✔ простой PK | ✔ настройки вынесены в PlayerSettings |
| PlayerSettings | ✔ PK PlayerID | ✔ простой PK | ✔ атрибуты зависят только от игрока |
| GameSessions | ✔ PK SessionID | ✔ простой PK | ✔ ник игрока и название ранга не хранятся, есть только FK |
| SessionStyles | ✔ PK (SessionID, StyleID) | ✔ TimeUsed и SwitchCount зависят от всей пары | ✔ |
| SessionWeapons | ✔ PK (SessionID, WeaponID) | ✔ Shots и Kills зависят от всей пары | ✔ |
| SessionBonuses | ✔ PK (SessionID, BonusTypeID) | ✔ PickedCount зависит от всей пары | ✔ |
| BossFights | ✔ PK FightID | ✔ простой PK | ✔ HP босса не дублируется, есть только FK BossID |

## Дополнительно в скрипте
- Представления: `vw_Top10` (замена localStorage-рекордов) и `vw_PlayerStats`.
- Представления магазина: `vw_PlayerBalance`, `vw_PlayerUpgrades`.
- Процедуры: `sp_RegisterPlayer`, `sp_LoginPlayer`, `sp_StartSession`, `sp_FinishSession`, `sp_SaveGameResult`, `sp_SaveSettings`, `sp_GetShop`, `sp_BuyUpgrade`.
- Email необязателен, поэтому уникальность проверяется фильтрованным индексом `UX_Players_Email` (обычный `UNIQUE` в SQL Server разрешал бы только один `NULL`).
- `sp_RegisterPlayer` выполняет вставку игрока и его настроек в транзакции с `TRY/CATCH` и `XACT_ABORT`: при ошибке не остаётся незавершённой транзакции.
- Ограничения CHECK, UNIQUE, DEFAULT и каскадное удаление.
