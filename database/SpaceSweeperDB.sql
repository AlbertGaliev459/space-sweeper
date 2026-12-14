/* =====================================================================
   SPACE SWEEPER — база данных игры
   Лабораторная работа №3. Проектирование архитектуры и БД
   СУБД: Microsoft SQL Server (запуск в SSMS: открыть файл -> F5)
   Все таблицы приведены к 3НФ.
   ===================================================================== */

USE master;
GO

IF DB_ID(N'SpaceSweeperDB') IS NOT NULL
BEGIN
    ALTER DATABASE SpaceSweeperDB SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE SpaceSweeperDB;
END
GO

CREATE DATABASE SpaceSweeperDB;
GO

USE SpaceSweeperDB;
GO

/* =====================================================================
   1. СПРАВОЧНИКИ (данные из игровой логики)
   ===================================================================== */

-- Ранги стиля: D → C → B → A → S → SS → SSS  (styleRank.js)
CREATE TABLE dbo.Ranks (
    RankID           TINYINT       NOT NULL CONSTRAINT PK_Ranks PRIMARY KEY,
    RankName         NVARCHAR(3)   NOT NULL CONSTRAINT UQ_Ranks_Name UNIQUE,
    Threshold        INT           NOT NULL CONSTRAINT CK_Ranks_Threshold CHECK (Threshold >= 0),
    ScoreMultiplier  DECIMAL(3,1)  NOT NULL CONSTRAINT CK_Ranks_Mult CHECK (ScoreMultiplier >= 1)
);

-- Боевые стили DE-1 (characters/dante/styles/styleSwitching.js)
CREATE TABLE dbo.Styles (
    StyleID      TINYINT        NOT NULL CONSTRAINT PK_Styles PRIMARY KEY,
    StyleCode    VARCHAR(20)    NOT NULL CONSTRAINT UQ_Styles_Code UNIQUE,
    StyleName    NVARCHAR(50)   NOT NULL,
    HotKey       CHAR(1)        NOT NULL CONSTRAINT UQ_Styles_HotKey UNIQUE,
    Description  NVARCHAR(200)  NULL
);

-- Оружие (gunslinger.js). Каждое оружие принадлежит одному стилю (1:M)
CREATE TABLE dbo.Weapons (
    WeaponID     TINYINT        NOT NULL CONSTRAINT PK_Weapons PRIMARY KEY,
    StyleID      TINYINT        NOT NULL CONSTRAINT FK_Weapons_Styles REFERENCES dbo.Styles(StyleID),
    WeaponName   NVARCHAR(50)   NOT NULL CONSTRAINT UQ_Weapons_Name UNIQUE,
    Cooldown     DECIMAL(4,2)   NOT NULL CONSTRAINT CK_Weapons_Cooldown CHECK (Cooldown > 0),
    Damage       DECIMAL(4,2)   NOT NULL CONSTRAINT CK_Weapons_Damage CHECK (Damage > 0),
    Spread       DECIMAL(4,2)   NOT NULL CONSTRAINT CK_Weapons_Spread CHECK (Spread >= 0),
    BulletCount  TINYINT        NOT NULL CONSTRAINT CK_Weapons_Count CHECK (BulletCount >= 1),
    BulletSpeed  TINYINT        NOT NULL,
    HotKey       CHAR(1)        NOT NULL
);

-- Типы бонусов: щит, магнит, x2 (game.js -> spawnObject)
CREATE TABLE dbo.BonusTypes (
    BonusTypeID  TINYINT        NOT NULL CONSTRAINT PK_BonusTypes PRIMARY KEY,
    BonusCode    VARCHAR(20)    NOT NULL CONSTRAINT UQ_BonusTypes_Code UNIQUE,
    BonusName    NVARCHAR(50)   NOT NULL,
    DurationSec  DECIMAL(4,1)   NOT NULL CONSTRAINT CK_BonusTypes_Dur CHECK (DurationSec > 0)
);

-- Боссы (game.js -> spawnBoss)
CREATE TABLE dbo.Bosses (
    BossID       TINYINT        NOT NULL CONSTRAINT PK_Bosses PRIMARY KEY,
    BossName     NVARCHAR(50)   NOT NULL CONSTRAINT UQ_Bosses_Name UNIQUE,
    BaseHP       INT            NOT NULL CONSTRAINT CK_Bosses_HP CHECK (BaseHP > 0),
    HPStep       INT            NOT NULL CONSTRAINT CK_Bosses_Step CHECK (HPStep >= 0),
    ScoreTrigger INT            NOT NULL,   -- очки до первого появления
    IntroQuote   NVARCHAR(200)  NULL
);

/* =====================================================================
   2. ИГРОКИ
   ===================================================================== */

CREATE TABLE dbo.Players (
    PlayerID      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Players PRIMARY KEY,
    Nickname      NVARCHAR(30)      NOT NULL CONSTRAINT UQ_Players_Nickname UNIQUE,
    Email         NVARCHAR(100)     NULL,
    PasswordHash  VARBINARY(64)     NOT NULL,
    RegisteredAt  DATETIME2(0)      NOT NULL CONSTRAINT DF_Players_RegisteredAt DEFAULT SYSDATETIME()
);

-- Email необязателен: уникальность проверяем только для заполненных значений.
-- Обычный UNIQUE в SQL Server разрешает лишь один NULL, поэтому нужен фильтрованный индекс.
CREATE UNIQUE INDEX UX_Players_Email ON dbo.Players(Email) WHERE Email IS NOT NULL;

-- Настройки игрока (1:1 с Players). Раньше хранились в localStorage
CREATE TABLE dbo.PlayerSettings (
    PlayerID     INT           NOT NULL CONSTRAINT PK_PlayerSettings PRIMARY KEY
                               CONSTRAINT FK_PlayerSettings_Players REFERENCES dbo.Players(PlayerID) ON DELETE CASCADE,
    MusicVolume  DECIMAL(3,2)  NOT NULL CONSTRAINT DF_PS_Music DEFAULT 0.60
                               CONSTRAINT CK_PS_Music CHECK (MusicVolume BETWEEN 0 AND 1),
    SfxVolume    DECIMAL(3,2)  NOT NULL CONSTRAINT DF_PS_Sfx DEFAULT 0.80
                               CONSTRAINT CK_PS_Sfx CHECK (SfxVolume BETWEEN 0 AND 1),
    Theme        VARCHAR(5)    NOT NULL CONSTRAINT DF_PS_Theme DEFAULT 'dark'
                               CONSTRAINT CK_PS_Theme CHECK (Theme IN ('dark','light'))
);

/* =====================================================================
   3. ИГРОВЫЕ СЕССИИ И СТАТИСТИКА
   ===================================================================== */

-- Одна сыгранная партия (1 игрок : M сессий)
CREATE TABLE dbo.GameSessions (
    SessionID    INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_GameSessions PRIMARY KEY,
    PlayerID     INT               NOT NULL CONSTRAINT FK_GameSessions_Players REFERENCES dbo.Players(PlayerID) ON DELETE CASCADE,
    StartedAt    DATETIME2(0)      NOT NULL CONSTRAINT DF_GS_StartedAt DEFAULT SYSDATETIME(),
    EndedAt      DATETIME2(0)      NULL,
    Score        INT               NOT NULL CONSTRAINT DF_GS_Score DEFAULT 0 CONSTRAINT CK_GS_Score CHECK (Score >= 0),
    MaxRankID    TINYINT           NOT NULL CONSTRAINT DF_GS_MaxRank DEFAULT 0
                                   CONSTRAINT FK_GameSessions_Ranks REFERENCES dbo.Ranks(RankID),
    Platform     VARCHAR(10)       NOT NULL CONSTRAINT DF_GS_Platform DEFAULT 'desktop'
                                   CONSTRAINT CK_GS_Platform CHECK (Platform IN ('desktop','touch')),
    CONSTRAINT CK_GS_Dates CHECK (EndedAt IS NULL OR EndedAt >= StartedAt)
);
CREATE INDEX IX_GameSessions_Score  ON dbo.GameSessions(Score DESC);
CREATE INDEX IX_GameSessions_Player ON dbo.GameSessions(PlayerID);

-- Использование стилей в сессии (M:N GameSessions <-> Styles)
CREATE TABLE dbo.SessionStyles (
    SessionID    INT           NOT NULL CONSTRAINT FK_SessionStyles_Sessions REFERENCES dbo.GameSessions(SessionID) ON DELETE CASCADE,
    StyleID      TINYINT       NOT NULL CONSTRAINT FK_SessionStyles_Styles REFERENCES dbo.Styles(StyleID),
    TimeUsedSec  INT           NOT NULL CONSTRAINT DF_SS_Time DEFAULT 0 CONSTRAINT CK_SS_Time CHECK (TimeUsedSec >= 0),
    SwitchCount  INT           NOT NULL CONSTRAINT DF_SS_Switch DEFAULT 0 CONSTRAINT CK_SS_Switch CHECK (SwitchCount >= 0),
    CONSTRAINT PK_SessionStyles PRIMARY KEY (SessionID, StyleID)
);

-- Статистика по оружию в сессии (M:N GameSessions <-> Weapons)
CREATE TABLE dbo.SessionWeapons (
    SessionID    INT           NOT NULL CONSTRAINT FK_SessionWeapons_Sessions REFERENCES dbo.GameSessions(SessionID) ON DELETE CASCADE,
    WeaponID     TINYINT       NOT NULL CONSTRAINT FK_SessionWeapons_Weapons REFERENCES dbo.Weapons(WeaponID),
    ShotsFired   INT           NOT NULL CONSTRAINT DF_SW_Shots DEFAULT 0 CONSTRAINT CK_SW_Shots CHECK (ShotsFired >= 0),
    Kills        INT           NOT NULL CONSTRAINT DF_SW_Kills DEFAULT 0 CONSTRAINT CK_SW_Kills CHECK (Kills >= 0),
    CONSTRAINT PK_SessionWeapons PRIMARY KEY (SessionID, WeaponID)
);

-- Подобранные бонусы (M:N GameSessions <-> BonusTypes)
CREATE TABLE dbo.SessionBonuses (
    SessionID    INT           NOT NULL CONSTRAINT FK_SessionBonuses_Sessions REFERENCES dbo.GameSessions(SessionID) ON DELETE CASCADE,
    BonusTypeID  TINYINT       NOT NULL CONSTRAINT FK_SessionBonuses_Types REFERENCES dbo.BonusTypes(BonusTypeID),
    PickedCount  INT           NOT NULL CONSTRAINT DF_SB_Count DEFAULT 0 CONSTRAINT CK_SB_Count CHECK (PickedCount >= 0),
    CONSTRAINT PK_SessionBonuses PRIMARY KEY (SessionID, BonusTypeID)
);

-- Бои с боссом внутри сессии (1 сессия : M боёв)
CREATE TABLE dbo.BossFights (
    FightID         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_BossFights PRIMARY KEY,
    SessionID       INT               NOT NULL CONSTRAINT FK_BossFights_Sessions REFERENCES dbo.GameSessions(SessionID) ON DELETE CASCADE,
    BossID          TINYINT           NOT NULL CONSTRAINT FK_BossFights_Bosses REFERENCES dbo.Bosses(BossID),
    FightNumber     TINYINT           NOT NULL CONSTRAINT CK_BF_Number CHECK (FightNumber >= 1),
    IsDefeated      BIT               NOT NULL CONSTRAINT DF_BF_Defeated DEFAULT 0,
    DurationSec     INT               NOT NULL CONSTRAINT DF_BF_Duration DEFAULT 0 CONSTRAINT CK_BF_Duration CHECK (DurationSec >= 0),
    PhaseReached    TINYINT           NOT NULL CONSTRAINT DF_BF_Phase DEFAULT 1 CONSTRAINT CK_BF_Phase CHECK (PhaseReached BETWEEN 1 AND 3),
    Parries         INT               NOT NULL CONSTRAINT DF_BF_Parries DEFAULT 0,
    PerfectParries  INT               NOT NULL CONSTRAINT DF_BF_Perfect DEFAULT 0,
    CONSTRAINT UQ_BossFights_SessionNumber UNIQUE (SessionID, FightNumber),
    CONSTRAINT CK_BF_Parries CHECK (PerfectParries BETWEEN 0 AND Parries)
);
GO

/* =====================================================================
   3.1. МАГАЗИН УЛУЧШЕНИЙ
   Валюта — кредиты. Начисляется 1 кредит за 1 очко в завершённой сессии.
   Баланс НЕ хранится (он вычисляется: заработано − потрачено) — 3НФ.
   ===================================================================== */

-- Каталог улучшений
CREATE TABLE dbo.Upgrades (
    UpgradeID    TINYINT        NOT NULL CONSTRAINT PK_Upgrades PRIMARY KEY,
    UpgradeCode  VARCHAR(20)    NOT NULL CONSTRAINT UQ_Upgrades_Code UNIQUE,
    UpgradeName  NVARCHAR(50)   NOT NULL,
    Description  NVARCHAR(200)  NOT NULL,
    Icon         NVARCHAR(4)    NOT NULL,
    EffectUnit   NVARCHAR(10)   NOT NULL    -- как показывать эффект: '%', ' ед.', ' с'
);

-- Уровни улучшения: цена и сила эффекта (1 улучшение : M уровней)
CREATE TABLE dbo.UpgradeLevels (
    UpgradeID    TINYINT        NOT NULL CONSTRAINT FK_UpgradeLevels_Upgrades REFERENCES dbo.Upgrades(UpgradeID),
    LevelNo      TINYINT        NOT NULL CONSTRAINT CK_UL_Level CHECK (LevelNo >= 1),
    Price        INT            NOT NULL CONSTRAINT CK_UL_Price CHECK (Price > 0),
    EffectValue  DECIMAL(5,2)   NOT NULL CONSTRAINT CK_UL_Effect CHECK (EffectValue > 0),
    CONSTRAINT PK_UpgradeLevels PRIMARY KEY (UpgradeID, LevelNo)
);

-- Покупки игроков (M:N Players <-> UpgradeLevels).
-- Текущий уровень улучшения = MAX(LevelNo) по покупкам игрока.
CREATE TABLE dbo.Purchases (
    PurchaseID   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Purchases PRIMARY KEY,
    PlayerID     INT               NOT NULL CONSTRAINT FK_Purchases_Players REFERENCES dbo.Players(PlayerID) ON DELETE CASCADE,
    UpgradeID    TINYINT           NOT NULL,
    LevelNo      TINYINT           NOT NULL,
    PurchasedAt  DATETIME2(0)      NOT NULL CONSTRAINT DF_Purchases_At DEFAULT SYSDATETIME(),
    CONSTRAINT FK_Purchases_UpgradeLevels FOREIGN KEY (UpgradeID, LevelNo)
        REFERENCES dbo.UpgradeLevels(UpgradeID, LevelNo),
    CONSTRAINT UQ_Purchases_PlayerLevel UNIQUE (PlayerID, UpgradeID, LevelNo)
);
GO

/* =====================================================================
   4. ЗАПОЛНЕНИЕ СПРАВОЧНИКОВ
   ===================================================================== */

INSERT INTO dbo.Ranks (RankID, RankName, Threshold, ScoreMultiplier) VALUES
 (0, N'D',     0, 1.0),
 (1, N'C',    30, 1.0),
 (2, N'B',    80, 1.2),
 (3, N'A',   150, 1.5),
 (4, N'S',   240, 2.0),
 (5, N'SS',  350, 2.5),
 (6, N'SSS', 480, 3.0);

INSERT INTO dbo.Styles (StyleID, StyleCode, StyleName, HotKey, Description) VALUES
 (1, 'trickster',   N'Trickster',   'Z', N'Рывок с кратковременной неуязвимостью'),
 (2, 'swordmaster', N'Swordmaster', 'X', N'Ближний бой мечом'),
 (3, 'gunslinger',  N'Gunslinger',  'C', N'Переключаемое огнестрельное оружие (1-4)'),
 (4, 'royalguard',  N'Royalguard',  'V', N'Блок и парирование атак');

INSERT INTO dbo.Weapons (WeaponID, StyleID, WeaponName, Cooldown, Damage, Spread, BulletCount, BulletSpeed, HotKey) VALUES
 (1, 3, N'Пистолет',  0.18, 1.00, 0.05, 1,  9, '1'),
 (2, 3, N'Дробовик',  0.65, 1.00, 0.45, 5,  8, '2'),
 (3, 3, N'Ракетница', 1.10, 6.00, 0.02, 1,  7, '3'),
 (4, 3, N'Лазер',     0.05, 0.10, 0.00, 1, 15, '4');

INSERT INTO dbo.BonusTypes (BonusTypeID, BonusCode, BonusName, DurationSec) VALUES
 (1, 'shield', N'Щит',     5.0),
 (2, 'magnet', N'Магнит',  5.0),
 (3, 'x2',     N'Очки x2', 5.0);

INSERT INTO dbo.Bosses (BossID, BossName, BaseHP, HPStep, ScoreTrigger, IntroQuote) VALUES
 (1, N'Vergil', 30, 15, 50, N'You are not worthy as my opponent');

INSERT INTO dbo.Upgrades (UpgradeID, UpgradeCode, UpgradeName, Description, Icon, EffectUnit) VALUES
 (1, 'extra_life', N'Броня корпуса',       N'Дополнительные жизни в начале забега',     N'❤', N' ед.'),
 (2, 'engine',     N'Форсаж двигателя',    N'Максимальная скорость корабля выше',       N'🚀', N'%'),
 (3, 'fire_rate',  N'Скорострельность',    N'Меньше перезарядка всех пушек',            N'🔫', N'%'),
 (4, 'damage',     N'Усиленные снаряды',   N'Больше урона пуль, ракет и лазера',        N'💥', N'%'),
 (5, 'bonus_time', N'Стабилизатор бонусов', N'Щит, магнит и x2 действуют дольше',       N'⏱', N' с');

-- EffectValue: жизни — штуки; скорость/скорострельность/урон — проценты; бонусы — секунды
INSERT INTO dbo.UpgradeLevels (UpgradeID, LevelNo, Price, EffectValue) VALUES
 (1, 1, 150, 1),  (1, 2, 400, 2),
 (2, 1,  80, 10), (2, 2, 200, 20), (2, 3, 400, 30),
 (3, 1, 100, 10), (3, 2, 250, 20), (3, 3, 500, 30),
 (4, 1, 120, 25), (4, 2, 300, 50), (4, 3, 600, 75),
 (5, 1,  60, 1),  (5, 2, 150, 2),  (5, 3, 300, 3);
GO

/* =====================================================================
   5. ПРЕДСТАВЛЕНИЯ
   ===================================================================== */

-- Таблица рекордов (топ-10) — заменяет spaceSweeper.scores из localStorage
CREATE VIEW dbo.vw_Top10 AS
SELECT TOP (10)
       p.Nickname,
       gs.Score,
       r.RankName                    AS MaxRank,
       CAST(gs.StartedAt AS DATE)    AS PlayDate
FROM dbo.GameSessions gs
JOIN dbo.Players p ON p.PlayerID = gs.PlayerID
JOIN dbo.Ranks   r ON r.RankID   = gs.MaxRankID
WHERE gs.EndedAt IS NOT NULL
ORDER BY gs.Score DESC, gs.StartedAt;
GO

-- Сводная статистика игрока (вычисляемые значения не хранятся — 3НФ)
CREATE VIEW dbo.vw_PlayerStats AS
SELECT p.PlayerID,
       p.Nickname,
       COUNT(gs.SessionID)                            AS GamesPlayed,
       ISNULL(MAX(gs.Score), 0)                       AS HighScore,
       ISNULL(SUM(gs.Score), 0)                       AS TotalScore,
       ISNULL(SUM(DATEDIFF(SECOND, gs.StartedAt, gs.EndedAt)), 0) AS TotalPlaySec,
       (SELECT COUNT(*) FROM dbo.BossFights bf
          JOIN dbo.GameSessions g2 ON g2.SessionID = bf.SessionID
         WHERE g2.PlayerID = p.PlayerID AND bf.IsDefeated = 1) AS BossesDefeated
FROM dbo.Players p
LEFT JOIN dbo.GameSessions gs ON gs.PlayerID = p.PlayerID AND gs.EndedAt IS NOT NULL
GROUP BY p.PlayerID, p.Nickname;
GO

-- Баланс кредитов: заработано (сумма очков) − потрачено (сумма цен покупок)
CREATE VIEW dbo.vw_PlayerBalance AS
SELECT p.PlayerID,
       p.Nickname,
       ISNULL(e.Earned, 0)                         AS Earned,
       ISNULL(s.Spent, 0)                          AS Spent,
       ISNULL(e.Earned, 0) - ISNULL(s.Spent, 0)    AS Balance
FROM dbo.Players p
OUTER APPLY (SELECT SUM(gs.Score) AS Earned
               FROM dbo.GameSessions gs
              WHERE gs.PlayerID = p.PlayerID AND gs.EndedAt IS NOT NULL) e
OUTER APPLY (SELECT SUM(ul.Price) AS Spent
               FROM dbo.Purchases pu
               JOIN dbo.UpgradeLevels ul ON ul.UpgradeID = pu.UpgradeID AND ul.LevelNo = pu.LevelNo
              WHERE pu.PlayerID = p.PlayerID) s;
GO

-- Текущие уровни улучшений игроков
CREATE VIEW dbo.vw_PlayerUpgrades AS
SELECT pu.PlayerID,
       u.UpgradeID,
       u.UpgradeCode,
       MAX(pu.LevelNo) AS CurrentLevel
FROM dbo.Purchases pu
JOIN dbo.Upgrades u ON u.UpgradeID = pu.UpgradeID
GROUP BY pu.PlayerID, u.UpgradeID, u.UpgradeCode;
GO

/* =====================================================================
   6. ХРАНИМЫЕ ПРОЦЕДУРЫ (API для сервера приложений)
   ===================================================================== */

CREATE PROCEDURE dbo.sp_RegisterPlayer
    @Nickname NVARCHAR(30),
    @Email    NVARCHAR(100) = NULL,
    @Password NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @id INT;

    BEGIN TRY
        BEGIN TRAN;
            INSERT INTO dbo.Players (Nickname, Email, PasswordHash)
            VALUES (@Nickname, @Email, HASHBYTES('SHA2_256', @Password));

            SET @id = SCOPE_IDENTITY();
            INSERT INTO dbo.PlayerSettings (PlayerID) VALUES (@id);
        COMMIT;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH

    SELECT @id AS PlayerID;
END
GO

CREATE PROCEDURE dbo.sp_StartSession
    @PlayerID INT,
    @Platform VARCHAR(10) = 'desktop'
AS
BEGIN
    SET NOCOUNT ON;
    INSERT INTO dbo.GameSessions (PlayerID, Platform) VALUES (@PlayerID, @Platform);
    SELECT CAST(SCOPE_IDENTITY() AS INT) AS SessionID;
END
GO

CREATE PROCEDURE dbo.sp_FinishSession
    @SessionID INT,
    @Score     INT,
    @MaxRankID TINYINT
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE dbo.GameSessions
       SET EndedAt = SYSDATETIME(), Score = @Score, MaxRankID = @MaxRankID
     WHERE SessionID = @SessionID AND EndedAt IS NULL;
END
GO

CREATE PROCEDURE dbo.sp_SaveSettings
    @PlayerID    INT,
    @MusicVolume DECIMAL(3,2),
    @SfxVolume   DECIMAL(3,2),
    @Theme       VARCHAR(5)
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE dbo.PlayerSettings
       SET MusicVolume = @MusicVolume, SfxVolume = @SfxVolume, Theme = @Theme
     WHERE PlayerID = @PlayerID;
END
GO

-- Вход: возвращает PlayerID и ник, если пароль верный (иначе пустой результат)
CREATE PROCEDURE dbo.sp_LoginPlayer
    @Nickname NVARCHAR(30),
    @Password NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT PlayerID, Nickname
      FROM dbo.Players
     WHERE Nickname = @Nickname
       AND PasswordHash = HASHBYTES('SHA2_256', @Password);
END
GO

-- Сохранение результата забега одной операцией (используется сервером игры)
CREATE PROCEDURE dbo.sp_SaveGameResult
    @PlayerID    INT,
    @Score       INT,
    @MaxRankID   TINYINT,
    @DurationSec INT,
    @Platform    VARCHAR(10) = 'desktop'
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @now DATETIME2(0) = SYSDATETIME();
    INSERT INTO dbo.GameSessions (PlayerID, StartedAt, EndedAt, Score, MaxRankID, Platform)
    VALUES (@PlayerID, DATEADD(SECOND, -@DurationSec, @now), @now, @Score, @MaxRankID, @Platform);
    SELECT CAST(SCOPE_IDENTITY() AS INT) AS SessionID;
END
GO

-- Витрина магазина для игрока: все улучшения, текущий уровень, цена следующего
CREATE PROCEDURE dbo.sp_GetShop
    @PlayerID INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT Balance FROM dbo.vw_PlayerBalance WHERE PlayerID = @PlayerID;

    SELECT u.UpgradeID,
           u.UpgradeCode,
           u.UpgradeName,
           u.Description,
           u.Icon,
           u.EffectUnit,
           ISNULL(pu.CurrentLevel, 0)                                    AS CurrentLevel,
           (SELECT MAX(LevelNo) FROM dbo.UpgradeLevels WHERE UpgradeID = u.UpgradeID) AS MaxLevel,
           ISNULL(cur.EffectValue, 0)                                    AS CurrentEffect,
           nxt.Price                                                     AS NextPrice,
           nxt.EffectValue                                               AS NextEffect
    FROM dbo.Upgrades u
    LEFT JOIN dbo.vw_PlayerUpgrades pu
           ON pu.UpgradeID = u.UpgradeID AND pu.PlayerID = @PlayerID
    LEFT JOIN dbo.UpgradeLevels cur
           ON cur.UpgradeID = u.UpgradeID AND cur.LevelNo = ISNULL(pu.CurrentLevel, 0)
    LEFT JOIN dbo.UpgradeLevels nxt
           ON nxt.UpgradeID = u.UpgradeID AND nxt.LevelNo = ISNULL(pu.CurrentLevel, 0) + 1
    ORDER BY u.UpgradeID;
END
GO

-- Покупка следующего уровня улучшения (в транзакции, с проверкой баланса)
CREATE PROCEDURE dbo.sp_BuyUpgrade
    @PlayerID    INT,
    @UpgradeCode VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRAN;
        -- Блокируем строку игрока, чтобы две одновременные покупки не ушли в минус
        IF NOT EXISTS (SELECT 1 FROM dbo.Players WITH (UPDLOCK, HOLDLOCK) WHERE PlayerID = @PlayerID)
            THROW 50001, N'Игрок не найден', 1;

        DECLARE @UpgradeID TINYINT = (SELECT UpgradeID FROM dbo.Upgrades WHERE UpgradeCode = @UpgradeCode);
        IF @UpgradeID IS NULL
            THROW 50002, N'Улучшение не найдено', 1;

        DECLARE @NextLevel TINYINT = 1 + ISNULL(
            (SELECT MAX(LevelNo) FROM dbo.Purchases WHERE PlayerID = @PlayerID AND UpgradeID = @UpgradeID), 0);

        DECLARE @Price INT = (SELECT Price FROM dbo.UpgradeLevels WHERE UpgradeID = @UpgradeID AND LevelNo = @NextLevel);
        IF @Price IS NULL
            THROW 50003, N'Достигнут максимальный уровень', 1;

        DECLARE @Balance INT = (SELECT Balance FROM dbo.vw_PlayerBalance WHERE PlayerID = @PlayerID);
        IF @Balance < @Price
            THROW 50004, N'Недостаточно кредитов', 1;

        INSERT INTO dbo.Purchases (PlayerID, UpgradeID, LevelNo) VALUES (@PlayerID, @UpgradeID, @NextLevel);
    COMMIT;

    SELECT @NextLevel AS NewLevel, @Balance - @Price AS Balance;
END
GO

/* =====================================================================
   7. ТЕСТОВЫЕ ДАННЫЕ
   ===================================================================== */

EXEC dbo.sp_RegisterPlayer N'Dante',  N'dante@devilmaycry.com', N'rebellion';
EXEC dbo.sp_RegisterPlayer N'Nero',   N'nero@fortuna.com',      N'redqueen';
EXEC dbo.sp_RegisterPlayer N'Lady',   NULL,                      N'kalina_ann';

UPDATE dbo.PlayerSettings SET Theme = 'light', MusicVolume = 0.30 WHERE PlayerID = 3;

SET IDENTITY_INSERT dbo.GameSessions ON;
INSERT INTO dbo.GameSessions (SessionID, PlayerID, StartedAt, EndedAt, Score, MaxRankID, Platform) VALUES
 (1, 1, '2026-12-01 18:00', '2026-12-01 18:07', 184, 6, 'desktop'),
 (2, 1, '2026-12-02 19:10', '2026-12-02 19:13',  63, 3, 'desktop'),
 (3, 2, '2026-12-03 12:00', '2026-12-03 12:05', 121, 4, 'touch'),
 (4, 3, '2026-12-04 21:30', '2026-12-04 21:32',  37, 1, 'desktop');
SET IDENTITY_INSERT dbo.GameSessions OFF;

INSERT INTO dbo.SessionStyles (SessionID, StyleID, TimeUsedSec, SwitchCount) VALUES
 (1, 3, 250, 6), (1, 1, 120, 5), (1, 2, 50, 2),
 (2, 3, 180, 1),
 (3, 3, 200, 3), (3, 4, 100, 2),
 (4, 3, 120, 0);

INSERT INTO dbo.SessionWeapons (SessionID, WeaponID, ShotsFired, Kills) VALUES
 (1, 1, 540, 70), (1, 2, 80, 35), (1, 3, 25, 30), (1, 4, 300, 20),
 (2, 1, 400, 50),
 (3, 1, 300, 60), (3, 3, 30, 40),
 (4, 1, 250, 37);

INSERT INTO dbo.SessionBonuses (SessionID, BonusTypeID, PickedCount) VALUES
 (1, 1, 4), (1, 2, 3), (1, 3, 5),
 (2, 3, 1),
 (3, 1, 2), (3, 2, 2),
 (4, 1, 1);

INSERT INTO dbo.BossFights (SessionID, BossID, FightNumber, IsDefeated, DurationSec, PhaseReached, Parries, PerfectParries) VALUES
 (1, 1, 1, 1, 48, 3, 9, 4),
 (1, 1, 2, 0, 35, 2, 4, 1),
 (2, 1, 1, 0, 40, 2, 2, 0),
 (3, 1, 1, 1, 61, 3, 6, 2);

-- Dante уже купил форсаж ур.1 (80) и стабилизатор ур.1 (60): баланс 247 − 140 = 107
INSERT INTO dbo.Purchases (PlayerID, UpgradeID, LevelNo, PurchasedAt) VALUES
 (1, 2, 1, '2026-12-02 19:20'),
 (1, 5, 1, '2026-12-02 19:21');
GO

/* Проверка */
SELECT * FROM dbo.vw_Top10;
SELECT * FROM dbo.vw_PlayerStats;
SELECT * FROM dbo.vw_PlayerBalance;
GO
