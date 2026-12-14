/* =====================================================================
   SPACE SWEEPER — обновление уже созданной базы SpaceSweeperDB
   Применять к БД, созданной старой версией SpaceSweeperDB.sql.
   Данные игроков, сессий и покупок не удаляются.

   Что делает скрипт:
     1. Заменяет обычный UNIQUE для Players.Email на фильтрованный индекс,
        чтобы несколько игроков могли не указывать email.
     2. Пересоздаёт sp_RegisterPlayer с транзакцией и обработкой ошибок.

   Запуск в SSMS: открыть файл -> F5.
   ===================================================================== */

USE SpaceSweeperDB;
GO

/* 1. Email может быть NULL у многих игроков.
      Обычный UNIQUE-constraint в SQL Server допускает только один NULL. */
IF EXISTS (
    SELECT 1
      FROM sys.key_constraints
     WHERE parent_object_id = OBJECT_ID(N'dbo.Players')
       AND name = N'UQ_Players_Email'
)
BEGIN
    ALTER TABLE dbo.Players DROP CONSTRAINT UQ_Players_Email;
END
GO

IF NOT EXISTS (
    SELECT 1
      FROM sys.indexes
     WHERE object_id = OBJECT_ID(N'dbo.Players')
       AND name = N'UX_Players_Email'
)
BEGIN
    CREATE UNIQUE INDEX UX_Players_Email
        ON dbo.Players(Email)
        WHERE Email IS NOT NULL;
END
GO

/* 2. Регистрация игрока и его настроек одной транзакцией. */
CREATE OR ALTER PROCEDURE dbo.sp_RegisterPlayer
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
